import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '../utils';
import RevenueDashboard from '../components/monetization/RevenueDashboard';
import StreamAnalyticsDashboard from '../components/streaming/StreamAnalyticsDashboard';
import ShareToSocial from '../components/social/ShareToSocial';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import AudienceInsights from '../components/dashboard/AudienceInsights';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import EarningsBreakdown from '../components/dashboard/EarningsBreakdown';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import TopTippers from '../components/monetization/TopTippers';
import AIHighlightGenerator from '../components/content/AIHighlightGenerator';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import {

  TrendingUp, Users, DollarSign, Radio, Eye, Activity,
  MessageSquare, Star, Crown, Zap
} from 'lucide-react';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var COLORS = [GOLD, CRIMSON, '#D4AF37', '#C9A84C', '#6DBF7E'];

var CHART_THEME = {
  cartesian: { stroke: 'rgba(255,255,255,0.06)' },
  tick: { fill: 'rgba(255,255,255,0.35)', fontSize: 10 },
  tooltip: { contentStyle: { background: 'rgba(8,11,24,0.97)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 8, color: '#fff', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12 }, cursor: { fill: 'rgba(212,175,55,0.06)' } },
};

function StatCard({ label, value, icon: Icon, color, sub }) {
  return (
    <div style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)', borderRadius: 14, padding: '14px 16px' }}>
      <p className="text-[10px] uppercase tracking-widest mb-1" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>{label}</p>
      <div className="flex items-center gap-2">
        <Icon className="w-5 h-5" style={{ color }} />
        <span className="text-2xl font-black" style={{ color: '#fff', fontFamily: 'Orbitron, monospace' }}>{value}</span>
      </div>
      {sub && <p className="text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>{sub}</p>}
    </div>
  );
}

function DarkCard({ title, desc, children }) {
  return (
    <div style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)', borderRadius: 16, padding: 20 }}>
      {(title || desc) && (
        <div className="mb-4">
          {title && <p className="font-black text-sm text-white" style={T}>{title}</p>}
          {desc && <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>{desc}</p>}
        </div>
      )}
      {children}
    </div>
  );
}

var TABS = ['revenue', 'rooms', 'engagement', 'platform'];

export default function AnalyticsPage() {
  var [activeTab, setActiveTab] = useState('revenue');
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var [searchParams] = useSearchParams();
  var roomId = searchParams.get('room_id');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, roomId);

  var { data: rooms = [] } = useQuery({
    queryKey: ['analyticsRooms', (user && user.id)],
    queryFn: function() { return Promise.resolve([]); },
    enabled: !!user,
  });
  var { data: transactions = [] } = useQuery({
    queryKey: ['analyticsTransactions', (user && user.id)],
    queryFn: function() { return Promise.resolve([]); },
    enabled: !!user,
  });
  var { data: subscriptions = [] } = useQuery({
    queryKey: ['analyticsSubscriptions', (user && user.id)],
    queryFn: function() { return Promise.resolve([]); },
    enabled: !!user,
  });
  var { data: messages = [] } = useQuery({
    queryKey: ['analyticsMessages'],
    queryFn: function() { return Promise.resolve([]); },
  });
  var { data: allUsers = [] } = useQuery({
    queryKey: ['analyticsAllUsers'],
    queryFn: function() { return Promise.resolve([]); },
    enabled: (user && user.role) === 'admin',
  });

  var totalViews = rooms.reduce(function(s, r) { return s + (r.viewer_count || 0); }, 0);
  var totalRevenue = transactions.reduce(function(s, t) { return s + (t.creator_payout || 0) + (t.platform_cut || 0); }, 0);
  var avgViewers = rooms.length > 0 ? (totalViews / rooms.length).toFixed(0) : 0;
  var activeSubscriptions = subscriptions.filter(function(s) { return s.status === 'active'; }).length;
  var liveRooms = rooms.filter(function(r) { return r.status === 'live'; }).length;

  var statusGroups = rooms.reduce(function(acc, r) { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
  var statusPieData = Object.entries(statusGroups).map(function([name, value]) { return ({ name, value }); });

  var revenueByMonth = transactions.reduce(function(acc, t) {
    var month = new Date(t.created_date).toLocaleString('default', { month: 'short', year: '2-digit' });
    acc[month] = (acc[month] || 0) + (t.creator_payout || 0) + (t.platform_cut || 0);
    return acc;
  }, {});
  var revenueChartData = Object.entries(revenueByMonth).slice(-6).map(function([month, revenue]) { return ({ month, revenue }); });

  var categoryGroups = rooms.reduce(function(acc, r) {
    var cat = (r.tags && r.tags[0]) || 'other';
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});
  var categoryData = Object.entries(categoryGroups).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 6).map(function([name, count]) { return ({ name, count }); });

  var topRooms = [...rooms].sort(function(a, b) { return (b.viewer_count || 0); } - (a.viewer_count || 0)).slice(0, 8).map(function(r) { return ({ name: r.title.slice(0, 20), viewers: r.viewer_count || 0 }); });

  var userGrowth = allUsers.reduce(function(acc, u) {
    var month = new Date(u.created_date).toLocaleString('default', { month: 'short', year: '2-digit' });
    acc[month] = (acc[month] || 0) + 1;
    return acc;
  }, {});
  var userGrowthData = Object.entries(userGrowth).slice(-6).map(function([month, count]) { return ({ month, count }); });

  var isAdmin = (user && user.role) === 'admin';
  var visibleTabs = isAdmin ? TABS : TABS.filter(function(t) { return t !== 'platform'; });

  var emptyState = function(msg) { return (
    <div className="h-48 flex items-center justify-center text-sm" style={{ color: 'rgba(255,255,255,0.25)', ...T }}>{msg}</div>
  ); };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Sticky header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 flex-wrap"
        style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <Activity className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Analytics Dashboard</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Platform performance and creator insights</p>
          </div>
        </div>
        {isAdmin && (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase" style={{ background: 'rgba(212,175,55,0.15)', border: '1px solid rgba(212,175,55,0.3)', color: '#7B5DA6', ...T }}>
            Admin View
          </span>
        )}
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-6 space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard label="Total Views" value={totalViews} icon={Eye} color="#4fc3f7" />
          <StatCard label="Avg Viewers" value={avgViewers} icon={Users} color="#7B5DA6" />
          <StatCard label="Revenue" value={`$${totalRevenue.toFixed(0)}`} icon={DollarSign} color="#6DBF7E" />
          <StatCard label="Rooms" value={rooms.length} icon={Radio} color={GOLD} />
          <StatCard label="Live Now" value={liveRooms} icon={Zap} color="#C0392B" sub="currently live" />
          <StatCard label="Subscribers" value={activeSubscriptions} icon={Star} color={GOLD} sub="active" />
        </div>

        {/* Tab bar */}
        <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {visibleTabs.map(function(tab) { return (
            <button key={tab} onClick={function() { return setActiveTab(tab); }}
              className="flex-1 py-2.5 text-[11px] font-black uppercase border-b-2 transition-all capitalize"
              style={{ ...T, color: activeTab === tab ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === tab ? GOLD : 'transparent', background: activeTab === tab ? 'rgba(212,175,55,0.05)' : 'transparent' }}>
              {tab}
            </button>
          ); })}
        </div>

        {/* REVENUE */}
        {activeTab === 'revenue' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <DarkCard title="Revenue Over Time" desc="Monthly earnings from tips & subscriptions">
                {revenueChartData.length === 0 ? emptyState('No revenue data yet') : (
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={revenueChartData}>
                      <CartesianGrid strokeDasharray="3 3" {...CHART_THEME.cartesian} />
                      <XAxis dataKey="month" tick={CHART_THEME.tick} />
                      <YAxis tick={CHART_THEME.tick} tickFormatter={function(v) { return `$${v}`; }} />
                      <Tooltip {...CHART_THEME.tooltip} formatter={function(v) { return [`$${v.toFixed(2)}`, 'Revenue']; }} />
                      <Line type="monotone" dataKey="revenue" stroke={GOLD} strokeWidth={2} dot={{ r: 4, fill: GOLD }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </DarkCard>

              <DarkCard title="Recent Transactions" desc={`Latest ${Math.min(transactions.length, 8)} payments received`}>
                {transactions.length === 0 ? emptyState('No transactions yet') : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {transactions.slice(0, 12).map(function(t) { return (
                      <div key={t.id} className="flex items-center justify-between py-2 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                        <div>
                          <p className="text-xs font-black text-white" style={T}>{t.sender_name || 'Anonymous'}</p>
                          <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{new Date(t.created_date).toLocaleDateString()}</p>
                        </div>
                        <span className="text-sm font-black" style={{ color: '#6DBF7E', fontFamily: 'Orbitron, monospace' }}>+${(t.amount || 0).toFixed(2)}</span>
                      </div>
                    ); })}
                  </div>
                )}
              </DarkCard>
            </div>

            <DarkCard title="Subscription Summary">
              <div className="grid grid-cols-3 gap-4 text-center">
                {[
                  { status: 'active', color: '#6DBF7E', bg: 'rgba(109,191,126,0.06)' },
                  { status: 'cancelled', color: '#C0392B', bg: 'rgba(192,57,43,0.06)' },
                  { status: 'expired', color: 'rgba(255,255,255,0.35)', bg: 'rgba(255,255,255,0.03)' },
                ].map(function({ status, color, bg }) {
                  var count = subscriptions.filter(function(s) { return s.status === status; }).length;
                  var revenue = subscriptions.filter(function(s) { return s.status === status; }).reduce(function(s, sub) { return s + (sub.price || 0); }, 0);
                  return (
                    <div key={status} className="rounded-xl p-4" style={{ background: bg, border: `1px solid ${color}22` }}>
                      <p className="text-2xl font-black" style={{ color, fontFamily: 'Orbitron, monospace' }}>{count}</p>
                      <p className="text-xs font-black uppercase mt-1 capitalize" style={{ color, ...T }}>{status}</p>
                      <p className="text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>${revenue.toFixed(0)}/mo</p>
                    </div>
                  );
                })}
              </div>
            </DarkCard>
          </div>
        )}

        {/* ROOMS */}
        {activeTab === 'rooms' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <DarkCard title="Top Rooms by Viewers">
                {topRooms.length === 0 ? emptyState('No rooms yet') : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={topRooms} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} {...CHART_THEME.cartesian} />
                      <XAxis type="number" tick={CHART_THEME.tick} />
                      <YAxis dataKey="name" type="category" tick={CHART_THEME.tick} width={100} />
                      <Tooltip {...CHART_THEME.tooltip} />
                      <Bar dataKey="viewers" fill={GOLD} radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </DarkCard>

              <DarkCard title="Room Status Breakdown">
                {statusPieData.length === 0 ? emptyState('No data') : (
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={statusPieData} dataKey="value" nameKey="name" outerRadius={80}
                        label={function({ name, percent }) { return `${name} ${(percent * 100).toFixed(0)}%`; }}
                        labelLine={false} style={{ fontSize: 10, fill: 'rgba(255,255,255,0.5)' }}>
                        {statusPieData.map(function(_, i) { return <Cell key={i} fill={COLORS[i % COLORS.length]} />; })}
                      </Pie>
                      <Tooltip {...CHART_THEME.tooltip} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </DarkCard>
            </div>

            <DarkCard title="All Rooms">
              {rooms.length === 0 ? emptyState('No rooms yet') : (
                <div className="space-y-2">
                  {rooms.slice(0, 15).map(function(room) { return (
                    <div key={room.id} className="flex items-center justify-between p-3 rounded-xl"
                      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                      <div>
                        <p className="font-black text-sm text-white" style={T}>{room.title}</p>
                        <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{new Date(room.created_date).toLocaleDateString()}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-black" style={{ color: 'rgba(255,255,255,0.6)', fontFamily: 'Orbitron, monospace' }}>{room.viewer_count || 0}</span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase" style={{ ...T,
                          background: room.status === 'live' ? 'rgba(192,57,43,0.15)' : room.status === 'ended' ? 'rgba(255,255,255,0.06)' : 'rgba(74,138,122,0.1)',
                          border: `1px solid ${room.status === 'live' ? 'rgba(192,57,43,0.4)' : room.status === 'ended' ? 'rgba(255,255,255,0.1)' : 'rgba(74,138,122,0.3)'}`,
                          color: room.status === 'live' ? '#C0392B' : room.status === 'ended' ? 'rgba(255,255,255,0.4)' : '#4A8A7A',
                        }}>{room.status}</span>
                      </div>
                    </div>
                  ); })}
                </div>
              )}
            </DarkCard>
          </div>
        )}

        {/* ENGAGEMENT */}
        {activeTab === 'engagement' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <DarkCard title="Chat Activity" desc={`Recent ${messages.length} messages across all rooms`}>
              <div className="space-y-2">
                {[
                  { label: 'Total Messages', value: messages.length },
                  { label: 'Unique Chatters', value: new Set(messages.map(function(m) { return m.user_id; })).size },
                  { label: 'Avg Message Length', value: `${messages.length > 0 ? Math.round(messages.reduce(function(s, m) { return s + (m.content && m.content.length || 0); }, 0) / messages.length) : 0} chars` },
                ].map(function({ label, value }) { return (
                  <div key={label} className="flex items-center justify-between p-3 rounded-xl"
                    style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <span className="text-sm" style={{ color: 'rgba(255,255,255,0.5)', ...T }}>{label}</span>
                    <span className="font-black text-sm" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>{value}</span>
                  </div>
                ); })}
              </div>
            </DarkCard>

            <DarkCard title="Category Performance" desc="Rooms by category">
              {categoryData.length === 0 ? emptyState('No data yet') : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={categoryData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} {...CHART_THEME.cartesian} />
                    <XAxis dataKey="name" tick={CHART_THEME.tick} />
                    <YAxis tick={CHART_THEME.tick} />
                    <Tooltip {...CHART_THEME.tooltip} />
                    <Bar dataKey="count" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </DarkCard>
          </div>
        )}

        {/* PLATFORM — admin only */}
        {activeTab === 'platform' && isAdmin && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <DarkCard title="User Growth" desc="New registrations per month">
              {userGrowthData.length === 0 ? emptyState('No data') : (
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={userGrowthData}>
                    <CartesianGrid strokeDasharray="3 3" {...CHART_THEME.cartesian} />
                    <XAxis dataKey="month" tick={CHART_THEME.tick} />
                    <YAxis tick={CHART_THEME.tick} />
                    <Tooltip {...CHART_THEME.tooltip} />
                    <Line type="monotone" dataKey="count" stroke="#6DBF7E" strokeWidth={2} dot={{ r: 4, fill: '#6DBF7E' }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </DarkCard>

            <DarkCard title="Platform Totals">
              <div className="space-y-2">
                {[
                  { label: 'Total Users', value: allUsers.length, icon: Users },
                  { label: 'Admin Users', value: allUsers.filter(function(u) { return u.role === 'admin'; }).length, icon: Crown },
                  { label: 'Total Rooms', value: rooms.length, icon: Radio },
                  { label: 'Total Messages', value: messages.length, icon: MessageSquare },
                  { label: 'Total Transactions', value: transactions.length, icon: DollarSign },
                  { label: 'Platform Revenue', value: `$${totalRevenue.toFixed(2)}`, icon: TrendingUp },
                ].map(function({ label, value, icon: Icon }) { return (
                  <div key={label} className="flex items-center justify-between p-3 rounded-xl"
                    style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <div className="flex items-center gap-2 text-sm" style={{ color: 'rgba(255,255,255,0.5)', ...T }}>
                      <Icon className="w-4 h-4" style={{ color: 'rgba(212,175,55,0.5)' }} />
                      {label}
                    </div>
                    <span className="font-black text-sm" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>{value}</span>
                  </div>
                ); })}
              </div>
            </DarkCard>
          </div>
        )}

        {/* Revenue + Stream dashboards */}
        <div className="mt-4 space-y-4">
          <RevenueDashboard userId={(user && user.id) || null} />
          <StreamAnalyticsDashboard />
        </div>

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <LeaderboardPanel roomId={(rooms[0] && rooms[0].id) || null} />
          <ShareToSocial content={{ title: 'SeeWhy LIVE Analytics', url: window.location.href }} />
          <AudienceInsights creatorId={(user && user.id) || null} />
          <StreamerMonetizationCenter userId={(user && user.id)} />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16, paddingBottom: 24 }}>
          {[
            { label: '📈 Advanced Analytics', href: 'AdvancedAnalytics'    },
            { label: '📊 Stream Analytics',  href: 'StreamAnalytics'       },
            { label: '💰 Monetization',      href: 'Monetization'          },
            { label: '🎬 Micro Drama',       href: 'EpisodeCreatorStudio'  },
            { label: '🎵 AI Music',          href: 'AIMusic'               },
            { label: '📤 Export Data',       href: 'DataExport'            },
          ].map(function(item) { return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span className="font-black uppercase text-[10px] px-3 py-1.5 rounded-xl" style={{ background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: '#D4AF37', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em', display: 'block', cursor: 'pointer' }}>{item.label}</span>
            </Link>
          ); })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
          <OnlineUsersGrid compact maxVisible={8} />
          <CollaborationMatcher />
          <ContentRecommendations />
          <EarningsBreakdown creatorId={(user && user.id) || null} />
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="analytics" viewerCount={totalViews} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <AIHighlightGenerator recording={null} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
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
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={subscriptions.length} currentViewers={totalViews} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={null} currentUser={user} />
      <HostAlertCenter />
      <ViewerCount count={totalViews} peakViewers={totalViews} />
      <BackgroundCustomizer />
      <TopTippers roomId={null} />
    </div>
  );
}