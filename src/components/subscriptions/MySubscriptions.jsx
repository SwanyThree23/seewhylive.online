import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Calendar } from 'lucide-react';
import LoadingSpinner from '@/components/shared/LoadingSpinner';
import EmptyState from '@/components/shared/EmptyState';
import { syncViewerSubscriptions } from '@/lib/stripeTip';

var statusColors = {
  active:    { background: 'rgba(0,255,136,0.15)',  color: '#00FF88',           border: '1px solid rgba(0,255,136,0.3)' },
  cancelled: { background: 'rgba(255,32,64,0.15)',  color: '#FF2040',           border: '1px solid rgba(255,32,64,0.3)' },
  expired:   { background: 'rgba(107,114,128,0.15)',color: '#9ca3af',           border: '1px solid rgba(107,114,128,0.3)' },
  paused:    { background: 'rgba(255,184,0,0.15)',  color: '#FFB800',           border: '1px solid rgba(255,184,0,0.3)' },
  past_due:  { background: 'rgba(255,138,101,0.15)', color: '#FF8A65',          border: '1px solid rgba(255,138,101,0.35)' },
};

var STATUS_LABEL = { past_due: 'card failed', pending: 'confirming' };

function paidLine(sub) {
  var d = sub.expires_at ? new Date(sub.expires_at).toLocaleDateString() : '';
  if (sub.status === 'past_due') return 'Renewal failed. Stripe will retry your card';
  if (sub.status === 'cancelled' || sub.status === 'expired') return d ? 'Ended ' + d : 'Ended';
  if (sub.cancel_at_period_end) return d ? 'Cancelled, access until ' + d : 'Cancelled';
  return d ? 'Renews ' + d : 'Active';
}

// Card subscriptions paid through Stripe. Their status comes from Stripe, and
// cancelling or changing the card happens in Stripe's customer portal.
function PaidSubscriptions({ subs }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="paid-subs">
      {subs.map((sub) => (
        <div key={sub.id} style={{ background: 'rgba(3,3,10,0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontFamily: 'Barlow Condensed, sans-serif' }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <span style={{ fontWeight: 700, color: '#fff', fontSize: 15, textTransform: 'capitalize' }}>{sub.tier || 'Member'} · card</span>
              <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, ...(statusColors[sub.status] || statusColors.paused) }}>
                {STATUS_LABEL[sub.status] || sub.status}
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Calendar style={{ width: 14, height: 14 }} />
              {paidLine(sub)}{' · '}${sub.price_usd}/mo
            </div>
          </div>
          {sub.manageUrl && (sub.status === 'active' || sub.status === 'past_due') && (
            <a href={sub.manageUrl} target="_blank" rel="noopener noreferrer" data-testid="paid-sub-manage"
              style={{ fontSize: 12, padding: '6px 10px', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, color: 'rgba(255,255,255,0.75)', textDecoration: 'none' }}>
              {sub.status === 'past_due' ? 'Update card' : 'Manage or cancel'}
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

export default function MySubscriptions({ userId }) {
  // Card subscriptions paid through Stripe, with their live status. Older
  // subscriptions that were never paid are switched off and not listed.
  var { data: paid = [], isLoading } = useQuery({
    queryKey: ['myPaidSubs', userId],
    queryFn: () => base44.entities.ViewerSubscription.filter({ viewer_id: userId }, '-created_date', 50)
      .then((rows) => syncViewerSubscriptions((rows || []).filter((r) => !!r.stripe_subscription_id))),
    enabled: !!userId,
  });

  if (isLoading) return <LoadingSpinner size="default" />;

  if (paid.length === 0) return (
    <EmptyState
      title="No subscriptions yet"
      description="You haven't subscribed to any creator yet. Support a creator to unlock exclusive perks."
    />
  );

  return <PaidSubscriptions subs={paid} />;
}
