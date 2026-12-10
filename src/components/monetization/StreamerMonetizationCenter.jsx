import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Zap, Heart, Gift, Users, TrendingUp, DollarSign } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { fetchPaidSubscribers } from '@/lib/stripeTip';

var GOLD = '#FFB800';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var RevenueCard = ({ icon: IconComponent, label, amount, growth, color }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 16 }}
  >
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
      <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', fontWeight: 600, margin: 0, ...T }}>{label}</p>
      <div style={{ padding: 8, borderRadius: 8, background: `${color}20` }}>
        <IconComponent className="w-4 h-4" style={{ color }} />
      </div>
    </div>
    <p style={{ fontSize: 22, fontWeight: 900, color: '#fff', margin: '0 0 4px', ...T }}>${amount.toLocaleString()}</p>
    <p style={{ fontSize: 11, color: '#00FF88', fontWeight: 600, margin: 0, ...T }}>↑ {growth}% this month</p>
  </motion.div>
);

var TABS = ['subscriptions', 'supporters', 'analytics'];
var TAB_LABELS = { subscriptions: 'Subs', supporters: 'Top Fans', analytics: 'Analytics' };

var StreamerMonetizationCenter = ({ userId }) => {
  var [selectedPeriod, setSelectedPeriod] = useState('month');
  var [activeTab, setActiveTab] = useState('subscriptions');
  var [analytics, setAnalytics] = useState(null);
  var [subscriptionTiers, setSubscriptionTiers] = useState([]);

  useEffect(function() {
    fetch('/api/creator/analytics?period=' + selectedPeriod, { credentials: 'include' })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(data) { if (data) setAnalytics(data); })
      .catch(function() {});
  }, [userId, selectedPeriod]);

  useEffect(function() {
    if (!userId) return;
    var tiersPromise = base44.entities.SubscriptionTier.filter({ creator_id: userId, is_active: true }, 'sort_order', 20);
    var subsPromise = fetchPaidSubscribers(userId);   // paying (Stripe) subscribers only
    Promise.all([tiersPromise, subsPromise])
      .then(function(results) {
        var tiers = results[0] || [];
        var subs = results[1] || [];
        var mapped = tiers.map(function(tier) {
          var tierSubs = subs.filter(function(s) { return s.tier_id ? s.tier_id === tier.id : s.tier === String(tier.name || '').toLowerCase(); });
          var priceDollars = tier.price_cents ? Math.floor(tier.price_cents / 100) : (tier.price || 0);
          var monthlyRevenue = Math.floor(tierSubs.reduce(function(sum, s) { return sum + (s.price_usd || priceDollars); }, 0) * 0.90);
          return { name: tier.name, price: priceDollars, members: tierSubs.length, revenue: monthlyRevenue };
        });
        setSubscriptionTiers(mapped);
      })
      .catch(function() {});
  }, [userId]);

  var totalEarningsCents = (analytics && analytics.totalEarningsCents) || 0;
  var byType = (analytics && analytics.byType) || {};
  var rawTopSupporters = (analytics && analytics.topSupporters) || [];

  var revenueBreakdown = [
    { label: 'Tips', amount: Math.floor((byType.tip || 0) / 100), growth: 0, color: '#FFB800' },
    { label: 'Subscriptions', amount: Math.floor((byType.subscription || 0) / 100), growth: 0, color: '#00FF88' },
    { label: 'Pay-per-view', amount: Math.floor((byType.paywall || 0) / 100), growth: 0, color: '#5B7FA6' },
    { label: 'Gifts', amount: Math.floor((byType.gift || 0) / 100), growth: 0, color: '#C9A84C' },
  ].filter(function(item) { return item.amount > 0; });

  var topSupporters = rawTopSupporters;

  var totalRevenue = Math.floor(totalEarningsCents / 100);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      style={{ background: 'rgba(26,10,46,0.5)', border: '1px solid rgba(255,184,0,0.15)', borderRadius: 8, padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {/* Header */}
      <div>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, ...T }}>
          <DollarSign className="w-5 h-5" style={{ color: GOLD }} />
          Monetization Center
        </h2>
        <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', margin: 0, ...T }}>Manage your streaming revenue & supporter relationships</p>
      </div>

      {/* Total Revenue Banner */}
      <div style={{ background: 'linear-gradient(to right, rgba(255,184,0,0.2), rgba(255,184,0,0.2))', border: '1px solid rgba(255,184,0,0.3)', borderRadius: 8, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', fontWeight: 600, margin: '0 0 4px', ...T }}>Total This Month</p>
            <p style={{ fontSize: 28, fontWeight: 900, color: '#fff', margin: 0, ...T }}>${totalRevenue.toLocaleString()}</p>
          </div>
          <TrendingUp className="w-8 h-8" style={{ color: '#00FF88' }} />
        </div>
      </div>

      {/* Revenue Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {revenueBreakdown.map((item, idx) => (
          <RevenueCard
            key={idx}
            icon={item.label === 'Tips' ? Zap : item.label === 'Subscriptions' ? Users : item.label === 'Virtual Goods' ? Gift : Heart}
            label={item.label}
            amount={item.amount}
            growth={item.growth}
            color={item.color}
          />
        ))}
      </div>

      {/* Tabs */}
      <div style={{ width: '100%' }}>
        {/* Tab List */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 2, gap: 2 }}>
          {TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                fontSize: 11, padding: '6px 4px', borderRadius: 6, border: 'none', cursor: 'pointer', ...T,
                background: activeTab === tab ? 'rgba(255,255,255,0.15)' : 'transparent',
                color: activeTab === tab ? '#fff' : 'rgba(255,255,255,0.6)',
                fontWeight: activeTab === tab ? 700 : 400,
              }}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {activeTab === 'subscriptions' && subscriptionTiers.map((tier, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 12 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <p style={{ fontSize: 10, fontWeight: 700, color: '#fff', margin: 0, ...T }}>{tier.name} Tier</p>
                  <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', margin: 0, ...T }}>${tier.price}/month</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: '#fff', margin: 0, ...T }}>{tier.members}</p>
                  <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', margin: 0, ...T }}>members</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'rgba(255,255,255,0.6)', ...T }}>Monthly Revenue:</span>
                <span style={{ fontWeight: 700, color: GOLD, ...T }}>${tier.revenue}</span>
              </div>
            </motion.div>
          ))}

          {activeTab === 'supporters' && topSupporters.map((supporter, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05 }}
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(to bottom right, #FF1564, #FF8C00)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#fff', ...T }}>#{idx + 1}</span>
                </div>
                <div>
                  <p style={{ fontSize: 10, fontWeight: 700, color: '#fff', margin: 0, ...T }}>{supporter.name}</p>
                  <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', margin: 0, ...T }}>{supporter.subs} active subs</p>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: GOLD, margin: 0, ...T }}>${supporter.tips}</p>
                <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', margin: 0, ...T }}>tips</p>
              </div>
            </motion.div>
          ))}

          {activeTab === 'analytics' && (
            <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 12 }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#fff', margin: '0 0 12px', ...T }}>Key Metrics</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { label: 'Conversion Rate:', value: '—' },
                  { label: 'Avg. Tip Value:', value: '—' },
                  { label: 'Churn Rate:', value: '—' },
                  { label: 'Lifetime Value:', value: '—' },
                ].map(({ label, value }) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: 'rgba(255,255,255,0.6)', ...T }}>{label}</span>
                    <span style={{ fontWeight: 700, color: '#fff', ...T }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Payout Info */}
      <div style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.2)', borderRadius: 8, padding: 12 }}>
        <p style={{ fontSize: 10, color: '#FFB800', fontWeight: 600, margin: '0 0 4px', ...T }}>Next Payout</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, color: '#FFB800', ...T }}>No pending payout</span>
          <span style={{ fontSize: 11, background: 'rgba(255,184,0,0.2)', color: '#FFB800', padding: '4px 8px', borderRadius: 4, ...T }}>—</span>
        </div>
      </div>
    </motion.div>
  );
};

export default StreamerMonetizationCenter;