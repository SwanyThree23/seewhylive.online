import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Check, Star, Zap, Crown } from 'lucide-react';
import { toast } from 'sonner';
import { startStripeTip, syncViewerSubscriptions, isSubscriptionActive } from '@/lib/stripeTip';

var STRIPE_TIER = { basic: 'bronze', premium: 'silver', elite: 'gold', bronze: 'bronze', silver: 'silver', gold: 'gold' };

var tierConfig = {
  basic: {
    icon: Star,
    gradient: 'linear-gradient(135deg, #FF1564, #FF8C00)',
    badgeColor: '#FFB800',
  },
  premium: {
    icon: Zap,
    gradient: 'linear-gradient(135deg, #FF1564, #FF8C00)',
    badgeColor: '#FF8C00',
  },
  elite: {
    icon: Crown,
    gradient: 'linear-gradient(135deg, #d97706, #ea580c)',
    badgeColor: '#FFB800',
  },
};

export default function SubscriptionTiers({ communityId, userId }) {
  var { data: tiers = [] } = useQuery({
    queryKey: ['subscriptionTiers', communityId],
    queryFn: () => base44.entities.SubscriptionTier.filter({ community_id: communityId, is_active: true }),
  });

  var creatorIds = Array.from(new Set(tiers.map((t) => t.creator_id).filter(Boolean)));

  // Paid subscriptions (Stripe, kept in step with renewals and cancellations),
  // plus any older community subscription rows.
  var { data: mySubs = { paid: [], legacy: [] } } = useQuery({
    queryKey: ['userSubscription', userId, communityId, creatorIds.join(',')],
    queryFn: async () => {
      var paid = creatorIds.length
        ? await base44.entities.ViewerSubscription.filter({ viewer_id: userId }, '-created_date', 100)
            .then((rows) => syncViewerSubscriptions((rows || []).filter((r) => creatorIds.indexOf(r.creator_id) !== -1)))
            .then((rows) => rows.filter(isSubscriptionActive))
        : [];
      var legacy = communityId
        ? await base44.entities.Subscription.filter({ user_id: userId, community_id: communityId, status: 'active' }).catch(() => [])
        : [];
      return { paid, legacy: legacy || [] };
    },
    enabled: !!userId && tiers.length > 0,
  });

  function currentFor(tier) {
    var paid = mySubs.paid.find((r) => r.tier_id === tier.id);
    if (paid) return paid;
    return mySubs.legacy.find((r) => r.tier === String(tier.name || '').toLowerCase()) || null;
  }

  // Monthly through Stripe: 90% to the creator. Recorded once Stripe confirms payment.
  var subscribeMutation = useMutation({
    mutationFn: async (tier) => {
      if (!userId) throw new Error('Sign in to subscribe');
      var me = await base44.auth.me().catch(() => null);
      return startStripeTip({
        creatorId: tier.creator_id,
        amountUsd: Number(tier.price),
        kind: 'subscription',
        tier: STRIPE_TIER[String(tier.name || '').toLowerCase()] || STRIPE_TIER[tier.icon] || 'bronze',
        tierId: tier.id,
        label: (tier.name || 'Member') + ' subscription',
        sender: { id: userId, full_name: me && me.full_name },
      });
    },
    onError: (err) => {
      toast.error((err && err.message) || 'Subscription failed');
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, fontFamily: 'Barlow Condensed, sans-serif' }}>
      <div>
        <h2 style={{ fontSize: 24, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Subscription Tiers</h2>
        <p style={{ color: 'rgba(255,255,255,0.5)' }}>Choose a plan that fits your needs</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
        {tiers.map((tier) => {
          var config = tierConfig[tier.name.toLowerCase()] || tierConfig.basic;
          var Icon = config.icon;
          var current = currentFor(tier);
          var isCurrentTier = !!current;
          var isOwnTier = !!userId && tier.creator_id === userId;

          return (
            <div key={tier.id} style={{ border: isCurrentTier ? '2px solid #FFB800' : '1px solid rgba(255,255,255,0.1)', borderRadius: 12, background: 'rgba(3,3,10,0.95)', overflow: 'hidden' }}>
              <div style={{ padding: 20 }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: config.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                  <Icon style={{ width: 24, height: 24, color: '#fff' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 18, fontWeight: 900, color: '#fff' }}>{tier.name}</span>
                  {isCurrentTier && <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,184,0,0.15)', color: '#FFB800', border: '1px solid rgba(255,184,0,0.3)' }}>Current</span>}
                </div>
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 12 }}>{tier.description}</p>
                <div>
                  <span style={{ fontSize: 30, fontWeight: 700, color: '#fff' }}>${tier.price}</span>
                  <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>/month</span>
                </div>
              </div>

              <div style={{ padding: '0 20px 16px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tier.benefits?.map((benefit, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2, flexShrink: 0 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>{benefit}</span>
                    </div>
                  ))}

                  {tier.has_early_access && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>Early access to content</span>
                    </div>
                  )}

                  {tier.is_ad_free && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>Ad-free viewing</span>
                    </div>
                  )}

                  {tier.badge_id && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>Exclusive badge</span>
                    </div>
                  )}

                  {tier.custom_emotes?.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>{tier.custom_emotes.length} custom emotes</span>
                    </div>
                  )}

                  {tier.priority_support && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <Check style={{ width: 16, height: 16, color: '#00FF88', marginTop: 2 }} />
                      <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>Priority support</span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ padding: '0 20px 20px' }}>
                {isCurrentTier && current.manageUrl ? (
                  <a href={current.manageUrl} target="_blank" rel="noopener noreferrer" data-testid="tier-manage" style={{ display: 'block', textAlign: 'center', width: '100%', padding: '10px 0', background: 'rgba(255,255,255,0.1)', borderRadius: 8, color: 'rgba(255,255,255,0.8)', fontSize: 14, textDecoration: 'none', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    {current.status === 'past_due' ? 'Renewal failed: update card' : current.cancel_at_period_end ? 'Cancelled: ends ' + new Date(current.expires_at).toLocaleDateString() : 'Current plan · Manage'}
                  </a>
                ) : isCurrentTier ? (
                  <button disabled style={{ width: '100%', padding: '10px 0', background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, color: 'rgba(255,255,255,0.5)', fontSize: 14, cursor: 'not-allowed', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    Current Plan
                  </button>
                ) : isOwnTier || !tier.creator_id ? (
                  <span data-testid="tier-preview" style={{ display: 'block', textAlign: 'center', padding: '10px 0', fontSize: 12, color: 'rgba(255,255,255,0.5)', borderRadius: 8, border: '1px dashed rgba(255,255,255,0.2)' }}>
                    {isOwnTier ? 'Preview: fans see a Subscribe button here' : 'Subscriptions are not open yet'}
                  </span>
                ) : (
                  <button
                    onClick={() => subscribeMutation.mutate(tier)}
                    disabled={subscribeMutation.isPending}
                    style={{ width: '100%', padding: '10px 0', background: config.gradient, border: 'none', borderRadius: 8, color: '#fff', fontSize: 14, fontWeight: 700, cursor: subscribeMutation.isPending ? 'not-allowed' : 'pointer', opacity: subscribeMutation.isPending ? 0.7 : 1, fontFamily: 'Barlow Condensed, sans-serif' }}
                  >
                    {subscribeMutation.isPending ? 'Opening checkout…' : 'Subscribe'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}