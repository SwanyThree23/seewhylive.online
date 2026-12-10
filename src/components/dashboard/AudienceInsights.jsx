import React from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { syncViewerSubscriptions, isSubscriptionActive } from '@/lib/stripeTip';

var G = '#FFB800';
var PANEL = '#0D1022';
var BORDER = 'rgba(255,184,0,0.18)';

export default function AudienceInsights({ creatorId }) {
  var { data: followers } = useQuery({
    queryKey: ['creatorFollowers', creatorId],
    queryFn: function() {
      return base44.entities.Follow.filter(
        { following_id: creatorId },
        '-created_date',
        500
      );
    },
    enabled: !!creatorId,
  });

  var { data: subscribers } = useQuery({
    queryKey: ['creatorSubscribers', creatorId],
    queryFn: function() {
      // Bring renewals, cancellations and failed payments in from Stripe first.
      return base44.entities.ViewerSubscription.filter(
        { creator_id: creatorId },
        '-created_date',
        500
      ).then(function(rows) { return syncViewerSubscriptions(rows, { write: true }); });
    },
    enabled: !!creatorId,
  });

  var activeSubs = (subscribers || []).filter(isSubscriptionActive);
  var failing = activeSubs.filter(function(s) { return s.status === 'past_due'; }).length;
  var insights = {
    followers: (followers && followers.length) || 0,
    subscribers: activeSubs.length,
    retention: activeSubs.length && (followers && followers.length) ? Math.round((activeSubs.length / followers.length) * 100) : 0,
    avgEngagement: 0,
  };

  var cards = [
    { label: 'Total Followers', value: insights.followers, icon: '👥', color: '#FFB800' },
    { label: 'Active Subscribers', value: insights.subscribers, icon: '⭐', color: G },
    { label: 'Sub Conversion', value: `${insights.retention}%`, icon: '📈', color: '#00FF88' },
  ];
  if (failing) cards.push({ label: 'Renewals failing (card retrying)', value: failing, icon: '⚠️', color: '#FF8A65' });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg p-4"
      style={{ background: PANEL, border: `1px solid ${BORDER}` }}
    >
      <div className="flex items-center gap-2 mb-4">
        <Users className="w-5 h-5" style={{ color: G }} />
        <h3 className="text-lg font-black" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
          Audience Insights
        </h3>
      </div>

      <div className="space-y-3">
        {cards.map(function(card, idx) { return (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.1 }}
            className="p-3 rounded-lg"
            style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${BORDER}` }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">{card.icon}</span>
                <p className="text-xs text-white/60 font-bold">{card.label}</p>
              </div>
              <p className="text-lg font-black" style={{ color: card.color }}>
                {card.value}
              </p>
            </div>
          </motion.div>
        ); })}
      </div>

      {/* Top Supporters */}
      <div className="mt-4 pt-4 border-t" style={{ borderColor: BORDER }}>
        <p className="text-xs font-bold text-white/60 mb-2">Growth Trend</p>
        <p className="text-sm text-white/80">
          📊 Track growth trends in your Analytics dashboard
        </p>
      </div>
    </motion.div>
  );
}