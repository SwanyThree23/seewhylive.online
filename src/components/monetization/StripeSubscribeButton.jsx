import React, { useState } from 'react';
import { CreditCard, Crown, Loader2, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { startStripeTip } from '@/lib/stripeTip';

var TIERS = [
  { id: 'bronze', label: 'Bronze', price: 1.00, color: '#cd7f32', description: 'Support your creator' },
  { id: 'silver', label: 'Silver', price: 5.00, color: '#C0C0C0', description: 'Exclusive badge + early access' },
  { id: 'gold',   label: 'Gold',   price: 15.00, color: '#ffb800', description: 'All perks + private room access' },
];

export default function StripeSubscribeButton({ creatorId, creatorName, currentUserId }) {
  var [loading, setLoading] = useState(null);
  var [success, setSuccess] = useState(null);

  var handleSubscribe = async (tier) => {
    if (!currentUserId) {
      toast.error('Please log in to subscribe');
      return;
    }
    setLoading(tier.id);
    try {
      // Monthly card subscription through Stripe; it turns active once Stripe confirms.
      await startStripeTip({
        creatorId: creatorId,
        creatorName: creatorName,
        amountUsd: tier.price,
        kind: 'subscription',
        tier: tier.id,
        label: tier.label + ' subscription',
        sender: { id: currentUserId },
      });
    } catch (err) {
      toast.error((err && err.message) || 'Subscription failed. Please try again.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-3">
      <p style={{ fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'Barlow Condensed, sans-serif' }}>
        Subscribe to {creatorName}
      </p>
      {TIERS.map(tier => (
        <div
          key={tier.id}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: 16, borderRadius: 12,
            border: `2px solid ${success === tier.id ? tier.color : 'transparent'}`,
            background: `${tier.color}10`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Crown style={{ width: 20, height: 20, color: tier.color }} />
            <div>
              <p style={{ fontWeight: 700, color: tier.color, fontFamily: 'Barlow Condensed, sans-serif' }}>{tier.label}</p>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{tier.description}</p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'transparent', color: tier.color, border: `1px solid ${tier.color}` }}>
              ${tier.price}/mo
            </span>
            {success === tier.id ? (
              <button disabled style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', background: '#4A9B5E', border: 'none', borderRadius: 8, color: '#fff', fontSize: 13, cursor: 'not-allowed', fontFamily: 'Barlow Condensed, sans-serif' }}>
                <CheckCircle style={{ width: 16, height: 16 }} /> Active
              </button>
            ) : (
              <button
                disabled={!!loading}
                onClick={() => handleSubscribe(tier)}
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', background: tier.color, border: 'none', borderRadius: 8, color: '#000', fontSize: 13, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1, fontFamily: 'Barlow Condensed, sans-serif' }}
              >
                {loading === tier.id
                  ? <Loader2 style={{ width: 16, height: 16 }} className="animate-spin" />
                  : <><CreditCard style={{ width: 16, height: 16 }} /> Subscribe</>}
              </button>
            )}
          </div>
        </div>
      ))}
      <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', textAlign: 'center' }}>
        Powered by Stripe · Creator receives 90% · Cancel anytime
      </p>
    </div>
  );
}

// After Checkout, completeStripeTipFromUrl() (src/lib/stripeTip.js) records the
// ViewerSubscription once Stripe has it as paid; syncViewerSubscriptions() keeps it
// up to date with renewals, failed payments and cancellations.