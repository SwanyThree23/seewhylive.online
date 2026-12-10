import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Crown, Check, Loader2, AlertTriangle } from 'lucide-react';
import { startStripeTip, syncViewerSubscriptions, isSubscriptionActive } from '@/lib/stripeTip';
var G = '#FFB800';
var TIER_KEYS = { bronze: 1, silver: 1, gold: 1 };

// The Stripe tier a creator's own tier is billed under (bronze, silver or gold).
function tierKey(tier, index) {
  if (tier && TIER_KEYS[tier.icon]) return tier.icon;
  var name = String((tier && tier.name) || '').toLowerCase();
  if (TIER_KEYS[name]) return name;
  return ['bronze', 'silver', 'gold'][Math.min(index, 2)];
}

function day(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
}

export default function SubscriptionGate({
  creatorId,
  roomId
}) {
  var [tiers, setTiers] = useState([]);
  var [userSubscription, setUserSubscription] = useState(null);
  var [user, setUser] = useState(null);
  var [busy, setBusy] = useState(null);
  var [loading, setLoading] = useState(true);
  useEffect(function () {
    var alive = true;
    var fetchTiers = async function () {
      try {
        var tierList = await base44.entities.SubscriptionTier.filter({
          creator_id: creatorId,
          is_active: true
        }, 'sort_order');
        if (alive) setTiers(tierList || []);
        var me = await base44.auth.me().catch(function () { return null; });
        if (alive) setUser(me);
        if (me && me.id) {
          var rows = await base44.entities.ViewerSubscription.filter({
            viewer_id: me.id,
            creator_id: creatorId
          }, '-created_date');
          // Stripe has the real status: renewed, card failing, or cancelled.
          var live = await syncViewerSubscriptions(rows || []);
          if (alive) setUserSubscription(live.filter(isSubscriptionActive)[0] || null);
        }
      } catch (error) {}
      if (alive) setLoading(false);
    };
    fetchTiers();
    return function () { alive = false; };
  }, [creatorId]);

  // Paid monthly through Stripe (90% to the creator). The subscription is
  // recorded only once Stripe confirms the first payment.
  var handleSubscribe = async function (tier, index) {
    if (!(user && user.id)) { toast.error('Sign in to subscribe'); return; }
    setBusy(tier.id);
    try {
      await startStripeTip({
        creatorId: creatorId,
        roomId: roomId || '',
        amountUsd: Number(tier.price),
        kind: 'subscription',
        tier: tierKey(tier, index),
        tierId: tier.id,
        label: (tier.name || 'Member') + ' subscription',
        sender: { id: user.id, full_name: user.full_name },
      });
    } catch (err) {
      toast.error((err && err.message) || 'Subscription could not be started');
    }
    setBusy(null);
  };
  if (loading || tiers.length === 0) return null;
  var sub = userSubscription;
  var manageUrl = sub && sub.manageUrl;
  return <div className="p-3 rounded-lg" style={{
    background: 'rgba(3,3,10,0.95)',
    border: `1px solid ${G}20`
  }}>
      <div className="flex items-center gap-2 mb-3">
        <Crown className="w-4 h-4" style={{
        color: G
      }} />
        <span className="text-xs font-bold uppercase tracking-wider" style={{
        color: G
      }}>Subscribe</span>
      </div>

      {sub && sub.status === 'past_due' && <div data-testid="sub-payment-failed" className="mb-2 p-2 rounded-md flex items-start gap-2 text-[11px]" style={{
      background: 'rgba(255,138,101,0.12)',
      border: '1px solid rgba(255,138,101,0.4)',
      color: '#FFB199'
    }}>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>Your last renewal didn't go through. Stripe will try your card again{manageUrl ? <>, or <a href={manageUrl} target="_blank" rel="noopener noreferrer" className="underline font-bold">update your card</a></> : ''}.</span>
        </div>}
      {sub && sub.status === 'active' && sub.cancel_at_period_end && <p data-testid="sub-ending" className="mb-2 text-[11px] text-white/60">
          Cancelled. Your access lasts until {day(sub.expires_at)}.
        </p>}

      <div className="grid grid-cols-1 gap-2">
        {tiers.map(function (tier, index) {
        var isSubscribed = !!sub && (sub.tier_id ? sub.tier_id === tier.id : sub.tier === tierKey(tier, index));
        return <motion.div key={tier.id} whileHover={{
          scale: 1.02
        }} className="p-2.5 rounded-lg cursor-pointer transition-all" onClick={function () {
          return !isSubscribed && !sub && !busy && handleSubscribe(tier, index);
        }} style={{
          background: isSubscribed ? `${tier.color}30` : 'rgba(255,255,255,0.03)',
          border: isSubscribed ? `2px solid ${tier.color}` : '1px solid rgba(255,255,255,0.1)',
          opacity: sub && !isSubscribed ? 0.6 : 1
        }}>
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-xs font-bold" style={{
                color: tier.color
              }}>
                    {tier.name}
                  </p>
                  <p className="text-[10px] text-white/50">${tier.price}/month</p>
                </div>
                {busy === tier.id ? <Loader2 className="w-4 h-4 animate-spin" style={{
              color: tier.color
            }} /> : isSubscribed && <Check className="w-4 h-4" style={{
              color: tier.color
            }} />}
              </div>
            </motion.div>;
      })}
      </div>
      {sub && manageUrl && <a data-testid="sub-manage" href={manageUrl} target="_blank" rel="noopener noreferrer" className="block mt-2 text-center text-[11px] text-white/50 underline">
          Manage or cancel
        </a>}
    </div>;
}
