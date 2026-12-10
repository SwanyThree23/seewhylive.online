import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { dropWithdrawn } from '@/lib/stripeTip';
import { TrendingUp, DollarSign, Zap } from 'lucide-react';

var G = '#ffb800';

export default function MonetizationDashboard({ roomId }) {
  var [analytics, setAnalytics] = useState(null);
  var [loading, setLoading] = useState(true);

  useEffect(() => {
    var fetchAnalytics = async () => {
      try {
        // Revenue is what was paid: Transactions (card payments through Stripe,
        // less refunds and disputes). On-stream TipAlerts are only the alerts for
        // those same payments (or free reactions), so adding them counted every
        // card tip twice.
        var transactions = await base44.entities.Transaction.filter({ room_id: roomId }, '-created_date', 200).then(dropWithdrawn).catch(() => []);
        var creatorEarnings = transactions.reduce((s, t) => s + (t.creator_payout || 0), 0);
        var platformCut = transactions.reduce((s, t) => s + (t.platform_cut || 0), 0);
        var gross = creatorEarnings + platformCut;
        setAnalytics({
          total_revenue: gross,
          platform_cut: platformCut,
          creator_earnings: creatorEarnings,
          total_transactions: transactions.length,
          total_paywall_conversions: 0,
          net_creator_payout: creatorEarnings,
        });


      } catch (error) {
      }
      setLoading(false);
    };

    fetchAnalytics();
    var interval = setInterval(fetchAnalytics, 30000);
    return () => clearInterval(interval);
  }, [roomId]);

  if (loading) return <div className="text-xs text-white/50">Loading analytics...</div>;
  if (!analytics) return null;

  var metrics = [
    { label: 'Total Revenue', value: `$${analytics.total_revenue.toFixed(2)}`, icon: DollarSign, color: '#00FF88' },
    { label: 'Platform Cut (10%)', value: `$${analytics.platform_cut.toFixed(2)}`, icon: Zap, color: '#FF8C00' },
    { label: 'Your Earnings', value: `$${analytics.creator_earnings.toFixed(2)}`, icon: TrendingUp, color: G },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-4 rounded-lg space-y-3"
      style={{ background: 'rgba(3,3,10,0.95)', border: `1px solid ${G}30` }}
    >
      <p className="text-xs font-bold" style={{ color: G }}>Monetization Analytics (24h)</p>

      <div className="grid grid-cols-3 gap-2">
        {metrics.map((metric, idx) => {
          var Icon = metric.icon;
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.1 }}
              className="p-2 rounded-lg"
              style={{ background: `${metric.color}15` }}
            >
              <Icon className="w-3 h-3 mb-1" style={{ color: metric.color }} />
              <p className="text-[11px] text-white/50">{metric.label}</p>
              <p className="text-xs font-bold" style={{ color: metric.color }}>{metric.value}</p>
            </motion.div>
          );
        })}
      </div>

      <div className="text-[11px] text-white/40 space-y-1">
        <p>Transactions: <strong style={{ color: G }}>{analytics.total_transactions}</strong></p>
        <p>Paywall conversions: <strong style={{ color: G }}>{analytics.total_paywall_conversions}</strong></p>
        <p>Net payout: <strong style={{ color: '#00FF88' }}>${analytics.net_creator_payout.toFixed(2)}</strong></p>
      </div>
    </motion.div>
  );
}