import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, Users, DollarSign, Radio, Zap, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import StreamAnalyticsDashboard from '../components/live/StreamAnalyticsDashboard';
import AutomatedHighlightReels from '../components/streaming/AutomatedHighlightReels';
import AutomatedClipGenerator from '../components/streaming/AutomatedClipGenerator';
import PerformanceDashboard from '../components/streaming/PerformanceDashboard';
import BroadcastAnalyticsDashboard from '../components/streaming/BroadcastAnalyticsDashboard';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import VirtualGoodsStore from '../components/monetization/VirtualGoodsStore';
import PayPerViewManager from '../components/monetization/PayPerViewManager';
import StreamerGoalsWidget from '../components/monetization/StreamerGoalsWidget';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';

import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import AIHighlightGenerator from '../components/content/AIHighlightGenerator';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var TOOLTIP_STYLE = {
  contentStyle: { background: 'rgba(8,11,24,0.97)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 8, color: '#fff', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12 },
  cursor: { fill: 'rgba(212,175,55,0.06)' },
};
var TICK = { fill: 'rgba(255,255,255,0.35)', fontSize: 10 };
var GRID = { stroke: 'rgba(255,255,255,0.06)' };

var TABS = ['revenue', 'engagement', 'performance', 'retention', 'insights'];

export default function AdvancedAnalyticsPage() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var [activeTab, setActiveTab] = useState('revenue');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);


  var { data: metrics = [] } = useQuery({
    queryKey: ['performanceMetrics'],
    queryFn: function() {
      return fetch(API_BASE + '/analytics/performance', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
  });

  var { data: rooms = [] } = useQuery({
    queryKey: ['allRooms'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
  });

  var { data: transactions = [] } = useQuery({
    queryKey: ['allTransactions'],
    queryFn: function() {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return d && d.recentEarnings ? d.recentEarnings : []; });
    },
  });

  var totalRevenue = transactions.reduce(function(sum, t) { return sum + (t.creator_payout || 0) + (t.platform_cut || 0); }, 0);
  var activeRooms = rooms.filter(function(r) { return r.status === 'live'; }).length;
  var totalViewers = rooms.reduce(function(sum, r) { return sum + (r.viewer_count || 0); }, 0);

  var engagementData = metrics.filter(function(m) { return m.metric_type === 'user_engagement'; }).slice(0, 30).reverse()
    .map(function(m) { return ({ date: new Date(m.timestamp).toLocaleDateString(), value: m.value }); });

  var revenueData = transactions.reduce(function(acc, t) {
    var date = new Date(t.created_date).toLocaleDateString();
    acc[date] = (acc[date] || 0) + (t.creator_payout || 0) + (t.platform_cut || 0);
    return acc;
  }, {});
  var revenueChartData = Object.entries(revenueData).slice(-14).map(function([date, amount]) { return ({ date, amount }); });

  var roomPerformance = rooms.filter(function(r) { return r.viewer_count > 0; }).slice(0, 10)
    .map(function(r) { return ({ title: r.title.substring(0, 20), viewers: r.viewer_count }); });

  var tabLabels = { revenue: 'Revenue Trends', engagement: 'Engagement', performance: 'Room Performance', retention: 'Viewer Retention', insights: 'AI Insights' };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <TrendingUp className="w-5 h-5" style={{ color: GOLD }} />
        <h1 className="text-xl font-black text-white" style={T}>Advanced Analytics</h1>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-6 space-y-5">
        {/* KPI cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Revenue', value: `$${totalRevenue.toFixed(2)}`, icon: DollarSign, color: '#6DBF7E' },
            { label: 'Live Rooms', value: activeRooms, icon: Radio, color: '#C0392B' },
            { label: 'Total Viewers', value: totalViewers, icon: Users, color: '#4A8A7A' },
            { label: 'Avg. Engagement', value: `${metrics.length > 0 ? (metrics.reduce(function(a, m) { return a + m.value; }, 0) / metrics.length).toFixed(1) : 0}%`, icon: Zap, color: GOLD },
          ].map(function({ label, value, icon: Icon, color }) { return (
            <div key={label} className="rounded-2xl p-4"
              style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
              <div className="flex items-center gap-2 mb-2">
                <Icon className="w-4 h-4" style={{ color }} />
                <span className="text-[10px] font-black uppercase" style={{ ...T, color: 'rgba(255,255,255,0.35)' }}>{label}</span>
              </div>
              <p className="text-2xl font-black" style={{ fontFamily: 'Orbitron, monospace', color }}>{value}</p>
            </div>
          ); })}
        </div>

        {/* Tabs */}
        <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(t) { return (
            <button key={t} onClick={function() { return setActiveTab(t); }}
              className="px-4 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all"
              style={{ ...T, color: activeTab === t ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === t ? GOLD : 'transparent', background: 'transparent' }}>
              {tabLabels[t]}
            </button>
          ); })}
        </div>

        {/* Revenue */}
        {activeTab === 'revenue' && (
          <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <p className="font-black text-sm text-white mb-1" style={T}>Revenue Over Time</p>
            <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Last 14 days</p>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={revenueChartData}>
                <CartesianGrid strokeDasharray="3 3" {...GRID} />
                <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} />
                <YAxis tick={TICK} axisLine={false} tickLine={false} />
                <Tooltip {...TOOLTIP_STYLE} />
                <Line type="monotone" dataKey="amount" stroke={GOLD} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Engagement */}
        {activeTab === 'engagement' && (
          <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <p className="font-black text-sm text-white mb-1" style={T}>User Engagement Trend</p>
            <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Daily engagement metrics</p>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={engagementData}>
                <CartesianGrid strokeDasharray="3 3" {...GRID} />
                <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} />
                <YAxis tick={TICK} axisLine={false} tickLine={false} />
                <Tooltip {...TOOLTIP_STYLE} />
                <Line type="monotone" dataKey="value" stroke="#4A8A7A" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Performance */}
        {activeTab === 'performance' && (
          <div className="space-y-4">
            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
              <p className="font-black text-sm text-white mb-1" style={T}>Top Performing Rooms</p>
              <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>By viewer count</p>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={roomPerformance}>
                  <CartesianGrid strokeDasharray="3 3" {...GRID} />
                  <XAxis dataKey="title" tick={TICK} axisLine={false} tickLine={false} />
                  <YAxis tick={TICK} axisLine={false} tickLine={false} />
                  <Tooltip {...TOOLTIP_STYLE} />
                  <Bar dataKey="viewers" fill={CRIMSON} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {rooms.find(function(r) { return r.status === 'live'; }) && (
              <StreamAnalyticsDashboard roomId={rooms.find(function(r) { return r.status === 'live'; }).id} />
            )}
            <PerformanceDashboard
              roomId={(rooms.find(function(r) { return r.status === 'live'; }) && rooms.find(function(r) { return r.status === 'live'; }).id) || null}
              sessionId={(rooms.find(function(r) { return r.status === 'live'; }) && rooms.find(function(r) { return r.status === 'live'; }).id) || null}
            />
            {rooms.find(function(r) { return r.status === 'live'; }) && (
              <>
                <AutomatedClipGenerator
                  streamSession={{ id: rooms.find(function(r) { return r.status === 'live'; }).id }}
                  isLive
                />
                <AutomatedHighlightReels
                  streamSession={{ id: rooms.find(function(r) { return r.status === 'live'; }).id }}
                />
              </>
            )}
          </div>
        )}

        {/* Retention Curve */}
        {activeTab === 'retention' && (
          <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <p className="font-black text-sm text-white mb-1" style={T}>Viewer Retention</p>
            <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Average watch time over stream duration</p>
            <SwanAIRecommendations roomId={(rooms.find(function(r) { return r.status === 'live'; }) && rooms.find(function(r) { return r.status === 'live'; }).id) || null} />
          </div>
        )}

        {/* Insights */}
        {activeTab === 'insights' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
              <div className="flex items-center gap-2 mb-4">
                <Target className="w-4 h-4" style={{ color: GOLD }} />
                <p className="font-black text-sm text-white" style={T}>Growth Opportunities</p>
              </div>
              <div className="space-y-3">
                {[
                  { title: 'Optimize Stream Times', desc: 'Peak viewership at 7–9 PM', color: '#4A8A7A' },
                  { title: 'Increase Monetization', desc: '15% conversion rate on tips', color: '#6DBF7E' },
                  { title: 'Community Engagement', desc: 'Chat activity up 23%', color: '#D4AF37' },
                ].map(function({ title, desc, color }) { return (
                  <div key={title} className="p-3 rounded-xl"
                    style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid rgba(255,255,255,0.06)` }}>
                    <p className="font-black text-xs" style={{ color, ...T }}>{title}</p>
                    <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{desc}</p>
                  </div>
                ); })}
              </div>
            </div>

            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
              <p className="font-black text-sm text-white mb-4" style={T}>Platform Health</p>
              <div className="space-y-4">
                {[
                  { label: 'System Performance', value: 95, text: 'Excellent', color: '#6DBF7E' },
                  { label: 'User Satisfaction', value: 88, text: 'High', color: '#4A8A7A' },
                  { label: 'Content Quality', value: 82, text: 'Good', color: '#D4AF37' },
                ].map(function({ label, value, text, color }) { return (
                  <div key={label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span style={{ color: 'rgba(255,255,255,0.5)', ...T }}>{label}</span>
                      <span className="font-black" style={{ color, ...T }}>{text}</span>
                    </div>
                    <div className="rounded-full h-1.5 overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                      <div className="h-full rounded-full" style={{ width: `${value}%`, background: color }} />
                    </div>
                  </div>
                ); })}
              </div>
            </div>
          </div>
        )}

        <div style={{ padding: '0 16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <BroadcastAnalyticsDashboard streamSession={rooms.find(function(r) { return r.status === 'live'; }) || null} isLive={activeRooms > 0} />
          <StreamHealthDashboard isLive={activeRooms > 0} />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '16px 0 24px' }}>
          {[
            { label: '📊 Analytics',          href: 'Analytics'       },
            { label: '📡 Stream Analytics',   href: 'StreamAnalytics' },
            { label: '📤 Export Data',        href: 'DataExport'      },
            { label: '💰 Monetization',       href: 'Monetization'    },
          ].map(function(item) { return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, cursor: 'pointer' }}>{item.label}</span>
            </Link>
          ); })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
          <StreamerGoalsWidget userId={(user && user.id)} />
          <PayPerViewManager userId={(user && user.id)} />
          <VirtualGoodsStore creatorId={(user && user.id)} userId={(user && user.id)} />
          <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <OnlineUsersGrid compact maxVisible={10} />
            <ContentRecommendations />
            <CollaborationMatcher />
            <ShareToSocial url={window.location.href} title="SeeWhy LIVE" />
          </div>
        </div>
      </div>

      {/* Creator Studios */}
      <div style={{ margin: '0 16px 20px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="analytics" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <AIHighlightGenerator recording={null} />
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={null} currentUser={user} />
      <HostAlertCenter />
      <ViewerCount count={0} peakViewers={0} />
      <BackgroundCustomizer />
    </div>
  );
}