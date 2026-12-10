import React from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle, Star, Crown, Zap } from 'lucide-react';
import { startStripeTip } from '@/lib/stripeTip';
import SplitBar from '@/components/monetization/SplitBar';

var STRIPE_TIER = { basic: 'bronze', premium: 'silver', elite: 'gold' };

var tierConfig = {
  basic: {
    icon: Zap,
    color: '#FFB800',
    gradient: 'linear-gradient(135deg, #FFB800, #FFB800)',
  },
  premium: {
    icon: Star,
    color: '#FF8C00',
    gradient: 'linear-gradient(135deg, #FF8C00, #FF1564)',
  },
  elite: {
    icon: Crown,
    color: '#FFB800',
    gradient: 'linear-gradient(135deg, #FFB800, #d97706)',
  },
};

export default function SubscriptionCard({ tier, price, benefits, communityId, creatorId, isSubscribed }) {
  var config = tierConfig[tier] || tierConfig.basic;
  var Icon = config.icon;

  var { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });

  var isSelf = !!(currentUser && creatorId && currentUser.id === creatorId);
  var canSubscribe = !!creatorId && !isSelf && Number(price) > 0;

  // Monthly through Stripe: 90% to the creator. The subscription is recorded
  // only once Stripe confirms the first payment (see src/lib/stripeTip.js).
  var subscribeMutation = useMutation({
    mutationFn: async () => {
      if (!(currentUser && currentUser.id)) throw new Error('Sign in to subscribe');
      return startStripeTip({
        creatorId: creatorId,
        amountUsd: Number(price),
        kind: 'subscription',
        tier: STRIPE_TIER[tier] || 'bronze',
        label: (tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : 'Member') + ' subscription',
        sender: { id: currentUser.id, full_name: currentUser.full_name },
      });
    },
    onError: (err) => {
      toast.error((err && err.message) || 'Failed to subscribe');
    },
  });

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 12, background: 'rgba(3,3,10,0.95)', border: '1px solid rgba(255,255,255,0.1)', fontFamily: 'Barlow Condensed, sans-serif' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: config.gradient }} />

      <div style={{ padding: '20px 20px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 48, height: 48, borderRadius: 8, background: config.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon style={{ width: 24, height: 24, color: '#fff' }} />
          </div>
          <div>
            <p style={{ fontWeight: 900, fontSize: 18, color: '#fff', textTransform: 'capitalize' }}>{tier} Tier</p>
            <p style={{ fontSize: 24, fontWeight: 700, color: '#fff' }}>
              ${price}<span style={{ fontSize: 14, fontWeight: 400, color: 'rgba(255,255,255,0.4)' }}>/month</span>
            </p>
          </div>
        </div>
      </div>

      <div style={{ padding: '0 20px 16px' }}>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {benefits?.map((benefit, index) => (
            <li key={index} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <CheckCircle style={{ width: 20, height: 20, color: '#00FF88', flexShrink: 0, marginTop: 2 }} />
              <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>{benefit}</span>
            </li>
          ))}
        </ul>
      </div>

      <div style={{ padding: '0 20px 20px' }}>
        {isSubscribed ? (
          <span style={{ display: 'block', textAlign: 'center', padding: '10px 0', fontSize: 10, fontWeight: 900, borderRadius: 99, background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}>
            Active Subscription
          </span>
        ) : !canSubscribe ? (
          <span data-testid="sub-card-preview" style={{ display: 'block', textAlign: 'center', padding: '10px 0', fontSize: 12, color: 'rgba(255,255,255,0.5)', borderRadius: 8, border: '1px dashed rgba(255,255,255,0.2)' }}>
            {isSelf ? 'Preview: fans see a Subscribe button here' : 'Subscriptions are not open yet'}
          </span>
        ) : (
          <>
          <SplitBar amount={Number(price)} trust="Secure card checkout by Stripe · Monthly · Cancel any time" style={{ marginBottom: 10 }} />
          <button
            onClick={() => subscribeMutation.mutate()}
            disabled={subscribeMutation.isPending}
            style={{ width: '100%', padding: '10px 0', background: config.gradient, border: 'none', borderRadius: 8, color: '#fff', fontSize: 14, fontWeight: 700, cursor: subscribeMutation.isPending ? 'not-allowed' : 'pointer', opacity: subscribeMutation.isPending ? 0.7 : 1, fontFamily: 'Barlow Condensed, sans-serif' }}
          >
            {subscribeMutation.isPending ? 'Opening checkout…' : 'Subscribe · $' + price + '/mo'}
          </button>
          </>
        )}
      </div>
    </div>
  );
}