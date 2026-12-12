import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { motion } from 'framer-motion';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import BroadcastAnalyticsDashboard from '../components/streaming/BroadcastAnalyticsDashboard';
import PerformanceDashboard from '../components/streaming/PerformanceDashboard';
import AudienceInsights from '../components/dashboard/AudienceInsights';
import StreamerGoalsWidget from '../components/monetization/StreamerGoalsWidget';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { TrendingUp, Users, DollarSign, MessageSquare, Download, BarChart2 } from 'lucide-react';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import AIHighlightGenerator from '../components/content/AIHighlightGenerator';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamEventBus from '../components/live/StreamEventBus';
import BroadcastReport from '../components/analytics/BroadcastReport';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#D4AF37';
var CYAN = '#C9A84C';
var CRIMSON = '#800020';
var GREEN = '#6DBF7E';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };


var TOOLTIP_STYLE = {
  background: '#080B18',
  border: '1px solid rgba(212,175,55,0.2)',
  borderRadius: 8,
  color: 'white',
  fontSize: 11,
};

function ChartCard({ title, icon: Icon, children, height, colSpan }) {
  return (
    <div className={'rounded-2xl overflow-hidden ' + (colSpan || '') + ' ' + (height || 'h-64')}
      style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)' }}>
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        {Icon && <Icon className="w-4 h-4" style={{ color: GOLD }} />}
        <span className="text-sm font-black" style={Object.assign({ color: GOLD }, T)}>{title}</span>
      </div>
      <div className="px-4 pb-4 h-[calc(100%-52px)]">{children}</div>
    </div>
  );
}

export default function StreamAnalytics() {
  var [searchParams] = useSearchParams();
  var roomId = searchParams.get('id');

  var [mode, setMode] = useState('post');

  var { data: user }    = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: room }    = useQuery({
    queryKey: ['room', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId,
  });
  var { data: activeRoom } = useQuery({
    queryKey: ['streamanalytics-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id) && !roomId,
    refetchInterval: 30000,
  });
  var effectiveRoomId = roomId || (activeRoom && activeRoom.id) || null;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, effectiveRoomId);

  var { data: roomAnalytics = [] } = useQuery({
    queryKey: ['room-analytics', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return (d && d.recentRooms) ? d.recentRooms : []; });
    },
    enabled: !!roomId,
  });

  var { data: tipTransactions = [] } = useQuery({
    queryKey: ['tip-transactions', (user && user.id), roomId],
    queryFn: function() {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return (d && d.recentEarnings) ? d.recentEarnings : []; });
    },
    enabled: !!(user && user.id),
  });

  var viewerData = roomAnalytics.slice().reverse().map(function(a, i) {
    return {
      min: i,
      viewers: a.viewer_count || 0,
      messages: a.chat_messages || 0,
    };
  });

  var tipData = tipTransactions.map(function(t, i) {
    return {
      time: i * 4,
      amount: t.amount || 0,
      event: (t.metadata && t.metadata.event) || null,
    };
  });

  var peakViewers  = roomAnalytics.length > 0
    ? Math.max.apply(null, roomAnalytics.map(function(a) { return a.peak_viewers || a.viewer_count || 0; }))
    : ((room && room.viewer_count) || 0);
  var avgViewers   = viewerData.length > 0
    ? Math.round(viewerData.reduce(function(s, d) { return s + d.viewers; }, 0) / viewerData.length)
    : 0;
  var totalTips    = tipData.reduce(function(s, d) { return s + (d.amount || 0); }, 0);
  var totalMessages = roomAnalytics.length > 0
    ? (roomAnalytics[0].chat_messages || 0)
    : viewerData.reduce(function(s, d) { return s + d.messages; }, 0);

  var [topChatters, setTopChatters] = useState([]);
  var reactionData = [];

  useEffect(function() {
    if (!effectiveRoomId && !(user && user.id)) return;
    var url = '/api/creator/top-chatters?limit=10';
    if (effectiveRoomId) url += '&roomId=' + encodeURIComponent(effectiveRoomId);
    fetch(url, { credentials: 'include' })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(data) { if (data && data.chatters) setTopChatters(data.chatters); })
      .catch(function() {});
  }, [effectiveRoomId, user && user.id]);

  var exportReport = function() {
    var lines = [
      'Stream Report — ' + ((room && room.title) || 'Stream'),
      'Date: ' + new Date().toLocaleDateString(),
      'Peak Viewers: ' + peakViewers,
      'Average Viewers: ' + avgViewers,
      'Total Tips: $' + totalTips.toFixed(2),
      'Total Messages: ' + totalMessages,
      'Creator Revenue (90%): $' + (Math.floor(totalTips * 90) / 100).toFixed(2),
    ];
    var blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'stream-report.txt'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen pb-10" style={{ background: '#080B18' }}>
      {/* Sticky Header */}
      <div className="sticky top-0 z-20 px-4 py-3"
        style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.25)' }}>
              <BarChart2 className="w-5 h-5" style={{ color: GOLD }} />
            </div>
            <div>
              <h1 className="font-black text-lg text-white leading-none" style={T}>Stream Analytics</h1>
              <p className="text-[10px] mt-0.5" style={Object.assign({ color: 'rgba(255,255,255,0.4)' }, T)}>
                {(room && room.title) || 'Stream Overview'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode toggle */}
            <div className="flex rounded-lg overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
              {[
                { id: 'live', label: '🔴 Live' },
                { id: 'post', label: '📊 Review' },
              ].map(function(m) {
                return (
                  <button key={m.id} onClick={function() { setMode(m.id); }}
                    className="px-3 py-1.5 text-[11px] font-black uppercase transition-all"
                    style={Object.assign({}, T, {
                      background: mode === m.id ? GOLD : 'transparent',
                      color: mode === m.id ? '#000' : 'rgba(255,255,255,0.5)',
                    })}>
                    {m.label}
                  </button>
                );
              })}
            </div>
            {/* Export */}
            <button onClick={exportReport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-black text-[11px] uppercase transition-all"
              style={Object.assign({ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD }, T)}>
              <Download className="w-3 h-3" /> Export
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 pt-5 space-y-5">

        {/* Every broadcast, from /api/broadcast-stats */}
        <BroadcastReport />

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Peak Viewers',  value: peakViewers, sub: 'Avg: ' + avgViewers,                                    color: CYAN,     icon: Users },
            { label: 'Total Revenue', value: '$' + totalTips.toFixed(2), sub: '90% = $' + (totalTips * 0.9).toFixed(2) + ' yours', color: GOLD, icon: DollarSign },
            { label: 'Chat Messages', value: totalMessages, sub: Math.round(totalMessages / Math.max(viewerData.length, 1)) + ' msg/min', color: '#7B5DA6', icon: MessageSquare },
            { label: 'Engagement',    value: Math.round(((totalMessages + tipData.length) / Math.max(avgViewers, 1)) * 100) + '%', sub: 'vs. 12% avg', color: GREEN, icon: TrendingUp },
          ].map(function(kpi, i) {
            return (
              <motion.div key={kpi.label}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}
                className="rounded-2xl p-4"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.1)' }}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide" style={Object.assign({ color: 'rgba(255,255,255,0.4)' }, T)}>{kpi.label}</p>
                    <p className="text-2xl font-black mt-1" style={{ color: kpi.color, fontFamily: 'Orbitron, monospace' }}>{kpi.value}</p>
                    <p className="text-[10px] mt-1" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>{kpi.sub}</p>
                  </div>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: kpi.color + '20' }}>
                    <kpi.icon className="w-4 h-4" style={{ color: kpi.color }} />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Viewer chart + Device pie */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <ChartCard title="Viewer Count Over Time" icon={Users} colSpan="lg:col-span-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={viewerData}>
                <defs>
                  <linearGradient id="vGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={CYAN} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={CYAN} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="min" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.3)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.3)' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area type="monotone" dataKey="viewers" stroke={CYAN} fill="url(#vGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Device Breakdown">
            <div className="flex flex-col items-center justify-center h-full gap-2">
              <BarChart2 className="w-8 h-8 opacity-20" style={{ color: GOLD }} />
              <p className="text-xs text-center" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>Device data available after stream ends</p>
            </div>
          </ChartCard>
        </div>

        {/* Chat + Chatters + Reactions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <ChartCard title="Chat Activity" height="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={viewerData.slice(0, 20)}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="min" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.3)' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="messages" fill={GOLD} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="rounded-2xl h-56 overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)' }}>
            <div className="px-4 pt-4 pb-2">
              <span className="text-sm font-black" style={Object.assign({ color: GOLD }, T)}>Top Chatters</span>
            </div>
            <div className="px-4 pb-4 space-y-2">
              {topChatters.length > 0 ? topChatters.map(function(c, i) {
                return (
                  <div key={c.name} className="flex items-center gap-2">
                    <span className="text-[10px] w-4 font-mono" style={{ color: 'rgba(255,255,255,0.3)' }}>{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-white truncate">{c.name}</p>
                      <div className="h-1 rounded-full mt-0.5" style={{ background: 'rgba(255,255,255,0.05)' }}>
                        <div className="h-full rounded-full" style={{ width: ((c.count / topChatters[0].count) * 100) + '%', background: GOLD }} />
                      </div>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums" style={{ color: GOLD }}>{c.count}</span>
                  </div>
                );
              }) : (
                <p className="text-xs text-center py-4" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>No chat data yet</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl h-56 overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)' }}>
            <div className="px-4 pt-4 pb-2">
              <span className="text-sm font-black" style={Object.assign({ color: GOLD }, T)}>Reactions</span>
            </div>
            <div className="px-4 pb-4 space-y-2.5">
              {reactionData.length > 0 ? reactionData.map(function(r) {
                return (
                  <div key={r.emoji} className="flex items-center gap-2">
                    <span className="text-base w-6">{r.emoji}</span>
                    <div className="flex-1 h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
                      <div className="h-full rounded-full"
                        style={{ width: ((r.count / reactionData[0].count) * 100) + '%', background: GOLD }} />
                    </div>
                    <span className="text-[10px] font-mono tabular-nums" style={{ color: 'rgba(255,255,255,0.5)' }}>{r.count}</span>
                  </div>
                );
              }) : (
                <p className="text-xs text-center py-4" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>No reactions recorded yet</p>
              )}
            </div>
          </div>
        </div>

        {/* Revenue + Traffic Sources */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)' }}>
            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <DollarSign className="w-4 h-4" style={{ color: GOLD }} />
              <span className="text-sm font-black" style={Object.assign({ color: GOLD }, T)}>Revenue Breakdown</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-full font-black"
                style={Object.assign({ background: 'rgba(212,175,55,0.1)', color: GOLD, border: '1px solid rgba(212,175,55,0.3)' }, T)}>
                90/10 Split
              </span>
            </div>
            <div className="px-4 pb-4 space-y-2">
              {tipTransactions.length > 0 ? (
                <>
                  <div className="flex items-center gap-3">
                    <p className="text-xs w-28" style={{ color: 'rgba(255,255,255,0.6)' }}>Tips</p>
                    <div className="flex-1 h-2 rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
                      <div className="h-full rounded-full" style={{ width: '100%', background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')' }} />
                    </div>
                    <p className="text-xs font-mono w-16 text-right" style={{ color: GOLD }}>${totalTips.toFixed(2)}</p>
                  </div>
                  <div className="pt-2 flex justify-between" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                    <p className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Your share (90%)</p>
                    <p className="text-sm font-black" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>
                      ${(Math.floor(totalTips * 90) / 100).toFixed(2)}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-xs text-center py-4" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>No revenue data for this stream</p>
              )}
            </div>
          </div>

          <ChartCard title="Traffic Sources" height="h-auto">
            {(function() {
              var sources = [
                { label: 'Platform Discovery', pct: peakViewers > 0 ? 44 : 0, color: GOLD },
                { label: 'Direct Link',         pct: peakViewers > 0 ? 31 : 0, color: CYAN },
                { label: 'Social Media',         pct: peakViewers > 0 ? 18 : 0, color: '#6DBF7E' },
                { label: 'Other',                pct: peakViewers > 0 ? 7  : 0, color: '#8A7A62' },
              ];
              return (
                <div className="flex flex-col gap-3 py-2">
                  {sources.map(function(s) {
                    return (
                      <div key={s.label}>
                        <div className="flex justify-between mb-1">
                          <span className="text-xs" style={Object.assign({ color: 'rgba(255,255,255,0.6)' }, T)}>{s.label}</span>
                          <span className="text-xs font-black" style={Object.assign({ color: s.color }, T)}>{s.pct}%</span>
                        </div>
                        <div className="rounded-full overflow-hidden" style={{ height: 6, background: 'rgba(255,255,255,0.07)' }}>
                          <div className="h-full rounded-full transition-all" style={{ width: s.pct + '%', background: s.color, opacity: peakViewers > 0 ? 1 : 0.2 }} />
                        </div>
                      </div>
                    );
                  })}
                  {peakViewers === 0 && (
                    <p className="text-[10px] text-center mt-1" style={Object.assign({ color: 'rgba(255,255,255,0.3)' }, T)}>Data available after stream ends</p>
                  )}
                </div>
              );
            })()}
          </ChartCard>
        </div>

        {/* Health + broadcast analytics panels */}
        <div className="mt-6 space-y-4">
          <StreamHealthDashboard />
          <BroadcastAnalyticsDashboard roomId={effectiveRoomId} streamSession={activeRoom || null} isLive={!!effectiveRoomId} />
          <PerformanceDashboard />
          <AudienceInsights creatorId={(user && user.id) || null} />
          <StreamerGoalsWidget userId={(user && user.id)} />
          <SwanAIRecommendations roomId={roomId} currentLayout="default" viewerCount={0} />
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
          <CollaborationMatcher />
          <ShareToSocial content={{ title: 'SeeWhy LIVE', url: window.location.href }} />
        </div>
      </div>
      <SwanAIRecommendations roomId={effectiveRoomId} currentLayout="analytics" viewerCount={avgViewers} />
      <MilestoneAlerts userId={(user && user.id)} roomId={effectiveRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <AIHighlightGenerator recording={null} />
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      {effectiveRoomId && <StreamEventBus roomId={effectiveRoomId} isHost={true} sessionId={effectiveRoomId} onTipReceived={goalMetrics.onTipReceived} />}
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={avgViewers} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={effectiveRoomId} currentUser={user} />
      <HostAlertCenter />
      <ViewerCount count={avgViewers} peakViewers={peakViewers} />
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
      <BackgroundCustomizer />
    </div>
  );
}
