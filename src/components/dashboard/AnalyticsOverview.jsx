import React from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { dropWithdrawn } from '@/lib/stripeTip';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, Users, Eye, DollarSign } from 'lucide-react';
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  ResponsiveContainer, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';

var G = '#FFB800';
var PANEL = '#0D1022';
var BORDER = 'rgba(255,184,0,0.18)';

export default function AnalyticsOverview({ creatorId, timeRange = '7d' }) {
  var { data: analytics } = useQuery({
    queryKey: ['creatorAnalytics', creatorId, timeRange],
    queryFn: async function() {
      var metrics = await base44.entities.RoomAnalytics.filter(
        { creator_id: creatorId },
        '-timestamp',
        timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 365
      );
      return metrics || [];
    },
    enabled: !!creatorId,
  });

  // Revenue is what fans actually paid through Stripe: one-off card payments
  // (tips, gifts, pay-per-view; less refunds and disputes) and card
  // memberships. On-stream alerts and older unpaid subscription rows are not money.
  var { data: tips = [] } = useQuery({
    queryKey: ['creatorPaidTips', creatorId, timeRange],
    queryFn: function() {
      return base44.entities.Transaction.filter({ recipient_id: creatorId }, '-created_date', 100)
        .then(dropWithdrawn)
        .then(function(rows) { return rows.filter(function(t) { return t.transaction_type !== 'subscription'; }); });
    },
    enabled: !!creatorId,
  });

  var { data: subs = [] } = useQuery({
    queryKey: ['creatorPaidSubs', creatorId, timeRange],
    queryFn: function() {
      return base44.entities.ViewerSubscription.filter({ creator_id: creatorId }, '-created_date', 100)
        .then(function(rows) { return (rows || []).filter(function(r) { return !!r.stripe_subscription_id; }); });
    },
    enabled: !!creatorId,
  });

  var paid = function(t) { return (t.creator_payout || 0) + (t.platform_cut || 0) || t.amount || 0; };

  var stats = {
    totalViewers: (analytics && analytics.reduce(function(sum, a) { return sum + (a.total_viewers || 0); }, 0)) || 0,
    avgViewers: (analytics && analytics.length) ? Math.round(analytics.reduce(function(sum, a) { return sum + (a.viewer_count || 0); }, 0) / analytics.length) : 0,
    totalRevenue: Math.round((tips.reduce(function(s, t) { return s + paid(t); }, 0) + subs.reduce(function(s, sub) { return s + (sub.price_usd || 0); }, 0)) * 100) / 100,
    avgEngagement: (analytics && analytics.length) ? Math.round(analytics.reduce(function(sum, a) { return sum + (a.engagement_rate || 0); }, 0) / analytics.length) : 0,
  };

  var days = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
  var buckets = Array.from({ length: days }, function(_, i) {
    var d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });

  var chartData = buckets.map(function(date) {
    var a = analytics && analytics.find(function(r) { return new Date(r.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) === date; });
    return { date, viewers: (a && a.viewer_count) || 0 };
  });

  var earningsData = buckets.map(function(date) {
    var dayTips = tips.filter(function(t) { return new Date(t.created_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) === date; });
    var daySubs = subs.filter(function(s) { return new Date(s.created_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) === date; });
    var tipTotal = dayTips.reduce(function(s, t) { return s + paid(t); }, 0);
    var subTotal = daySubs.reduce(function(s, sub) { return s + (sub.price_usd || 0); }, 0);
    return { date, tips: +tipTotal.toFixed(2), subs: +subTotal.toFixed(2), total: +(tipTotal + subTotal).toFixed(2) };
  });

  var followerData = buckets.map(function(date, i) {
    var activeSubs = subs.filter(function(s) { return new Date(s.created_date) <= new Date(); }).length;
    var cumulative = Math.round((activeSubs / days) * (i + 1));
    return { date, subscribers: cumulative };
  });

  var StatCard = function({ icon: Icon, label, value, unit, color }) { return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-4 rounded-lg"
      style={{ background: PANEL, border: `1px solid ${BORDER}` }}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon className="w-5 h-5" style={{ color }} />
        <p className="text-xs text-white/60 font-bold uppercase" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>
          {label}
        </p>
      </div>
      <p className="text-2xl font-black" style={{ color }}>
        {typeof value === 'number' ? value.toLocaleString() : '—'}
        <span className="text-xs text-white/40 ml-1">{unit}</span>
      </p>
    </motion.div>
  ); };

  return (
    <div className="space-y-6">
      {/* Key Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={Eye} label="Total Viewers" value={stats.totalViewers} unit="" color={G} />
        <StatCard icon={Users} label="Avg Viewers" value={stats.avgViewers} unit="" color="#FFB800" />
        <StatCard icon={DollarSign} label="Revenue" value={stats.totalRevenue} unit="$" color="#00FF88" />
        <StatCard icon={TrendingUp} label="Engagement" value={stats.avgEngagement} unit="%" color="#FF8C00" />
      </div>

      {/* Viewer Trend */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
        className="p-4 rounded-lg" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
        <h3 className="text-xs font-bold mb-4" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
          👁 Viewer Trend ({timeRange})
        </h3>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,184,0,0.1)" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" />
            <YAxis tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" />
            <Tooltip contentStyle={{ background: '#03030A', border: `1px solid ${BORDER}`, borderRadius: 8 }} formatter={function(v) { return [v.toLocaleString(), 'Viewers']; }} />
            <Line type="monotone" dataKey="viewers" stroke={G} strokeWidth={2} dot={{ fill: G, r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </motion.div>

      {/* Earnings Area Chart */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
        className="p-4 rounded-lg" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
        <h3 className="text-xs font-bold mb-4" style={{ color: '#00FF88', fontFamily: 'Barlow Condensed, sans-serif' }}>
          💰 Earnings Breakdown ({timeRange})
        </h3>
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={earningsData}>
            <defs>
              <linearGradient id="gradTips" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#FFB800" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#FFB800" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradSubs" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00FF88" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#00FF88" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" />
            <YAxis tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" tickFormatter={function(v) { return '$' + v; }} />
            <Tooltip contentStyle={{ background: '#03030A', border: `1px solid ${BORDER}`, borderRadius: 8 }} formatter={function(v, name) { return ['$' + v, name === 'tips' ? 'Tips' : 'Subscriptions']; }} />
            <Area type="monotone" dataKey="tips" stroke={G} fill="url(#gradTips)" strokeWidth={2} />
            <Area type="monotone" dataKey="subs" stroke="#00FF88" fill="url(#gradSubs)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
        <div className="flex gap-4 mt-2">
          {[['Tips', G], ['Subscriptions', '#00FF88']].map(function([label, color]) { return (
            <div key={label} className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full" style={{ background: color }} />
              <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>{label}</span>
            </div>
          ); })}
        </div>
      </motion.div>

      {/* Subscriber Growth Bar Chart */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
        className="p-4 rounded-lg" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
        <h3 className="text-xs font-bold mb-4" style={{ color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif' }}>
          📈 Subscriber Growth ({timeRange})
        </h3>
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={followerData} barSize={timeRange === '7d' ? 24 : 8}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" />
            <YAxis tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} stroke="rgba(255,255,255,0.1)" />
            <Tooltip contentStyle={{ background: '#03030A', border: `1px solid ${BORDER}`, borderRadius: 8 }} formatter={function(v) { return [v, 'Subscribers']; }} />
            <Bar dataKey="subscribers" fill="rgba(255,184,0,0.7)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </motion.div>
    </div>
  );
}
