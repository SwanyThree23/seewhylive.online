import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import EarningsPanel from '@/components/creator/EarningsPanel';
import { BarChart3, Radio, Calendar, Scissors, Send, ArrowRight, DollarSign, Users, Bot, Zap, Mic2, Globe, Lock, Camera } from 'lucide-react';
import AnalyticsOverview from '@/components/dashboard/AnalyticsOverview';
import EarningsBreakdown from '@/components/dashboard/EarningsBreakdown';
import AudienceInsights from '@/components/dashboard/AudienceInsights';
import { Link, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '../utils';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import VODLibrary from '../components/vod/VODLibrary';
import SwanDirectorPanel from '../components/live/SwanDirectorPanel';
import StreamEventBus from '../components/live/StreamEventBus';
import StreamHighlightCapture from '../components/live/StreamHighlightCapture';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ShareToSocial from '../components/social/ShareToSocial';
import AnnouncementPanel from '../components/community/AnnouncementPanel';
import LiveAdTemplates from '../components/dashboard/LiveAdTemplates';
import LiveViewersPanel from '../components/live/LiveViewersPanel';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import StreamGoals from '../components/live/StreamGoals';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import SubscriptionCard from '../components/monetization/SubscriptionCard';
import TierSubscribeCard from '../components/subscriptions/TierSubscribeCard';
import TierEditor from '../components/subscriptions/TierEditor';
import RewardShopEditor from '../components/loyalty/RewardShopEditor';
import QuickActionPanel from '../components/shared/QuickActionPanel';
import OnboardingFlow from '../components/onboarding/OnboardingFlow';
import NewsletterComposer from '@/components/newsletter/NewsletterComposer';
import CreatorRevenueChart from '@/components/dashboard/CreatorRevenueChart';
import TopSupportersList from '@/components/dashboard/TopSupportersList';
import StreamPerformancePanel from '@/components/dashboard/StreamPerformancePanel';
import ClipApprovalPanel from '@/components/clips/ClipApprovalPanel';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var G       = '#FFB800';
var BG      = '#03030A';
var CRIMSON = '#FF1564';
var PINK    = '#FF2040';
var GREEN   = '#00FF88';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };
var FF      = 'Barlow Condensed, sans-serif';

function fmtDuration(seconds) {
  if (!seconds) return '—';
  var m = Math.floor(seconds / 60);
  var h = Math.floor(m / 60);
  if (h > 0) return h + 'h ' + (m % 60) + 'm';
  return m + 'm';
}

export default function CreatorDashboardPage() {
  var [searchParams] = useSearchParams();
  var roomId = searchParams.get('room_id');
  var [timeRange, setTimeRange] = useState('7d');
  var [showQuickAction, setShowQuickAction] = useState(false);
  var [showOnboarding, setShowOnboarding] = useState(false);
  var [showTierEditor, setShowTierEditor] = useState(false);
  var [editingTier, setEditingTier] = useState(null);

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: activeRoom } = useQuery({
    queryKey: ['creatordashboard-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;

  var { data: recentRooms = [] } = useQuery({
    queryKey: ['creatorRooms', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/creator/streams/recent?limit=10', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { streams: [] }; })
        .then(function(d) { return (d && d.streams) || []; });
    },
    enabled: !!(user && user.id),
  });

  var activeCreatorRoom = recentRooms.find(function(r) { return r.status === 'live'; }) || recentRooms[0] || null;
  var activeCreatorRoomId = (activeCreatorRoom && activeCreatorRoom.id) || null;

  var { data: creatorAnalytics } = useQuery({
    queryKey: ['creatorAnalyticsData', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    staleTime: 60000,
  });
  var creatorCommunityId = null;
  var activeSubs = [];
  var recentTips = (creatorAnalytics && creatorAnalytics.recentEarnings) || [];

  var oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  var tipsThisWeek = recentTips
    // creator_earnings rows: created_at (ms), creator_cents, payment_type.
    .filter(function(t) { return t.payment_type === 'tip' && Number(t.created_at) > oneWeekAgo; })
    .reduce(function(sum, t) { return sum + (Number(t.creator_cents) || 0) / 100; }, 0);

  var quickActions = [
    {
      icon: Radio,
      label: 'Go Live',
      href: createPageUrl('GoLive'),
      gradient: 'linear-gradient(135deg, ' + CRIMSON + '40, ' + CRIMSON + '10)',
      border: CRIMSON + '50',
      iconColor: '#FF2040',
    },
    {
      icon: Calendar,
      label: 'Schedule',
      href: createPageUrl('StreamScheduler'),
      gradient: 'linear-gradient(135deg, rgba(255,184,0,0.25), rgba(255,184,0,0.06))',
      border: 'rgba(255,184,0,0.45)',
      iconColor: '#8B5CF6',
    },
    {
      icon: Send,
      label: 'Newsletter',
      href: createPageUrl('Newsletter'),
      gradient: 'linear-gradient(135deg, rgba(0,245,255,0.2), rgba(0,245,255,0.05))',
      border: 'rgba(0,245,255,0.4)',
      iconColor: '#00F5FF',
    },
    {
      icon: Scissors,
      label: 'Clips',
      href: createPageUrl('ClipsLibrary'),
      gradient: 'linear-gradient(135deg, ' + G + '25, ' + G + '06)',
      border: G + '45',
      iconColor: G,
    },
    {
      icon: Bot,
      label: 'Joyce AI',
      href: createPageUrl('JoyceAI'),
      gradient: 'linear-gradient(135deg, rgba(255,184,0,0.2), rgba(255,184,0,0.05))',
      border: 'rgba(255,184,0,0.35)',
      iconColor: G,
    },
    {
      icon: Zap,
      label: 'INS Forge',
      href: createPageUrl('INSForge'),
      gradient: 'linear-gradient(135deg, rgba(255,184,0,0.2), rgba(255,184,0,0.05))',
      border: 'rgba(255,184,0,0.35)',
      iconColor: '#FFB800',
    },
    {
      icon: Mic2,
      label: 'Podcast',
      href: createPageUrl('PodcastStudio'),
      gradient: 'linear-gradient(135deg, rgba(0,245,255,0.15), rgba(0,245,255,0.04))',
      border: 'rgba(0,245,255,0.3)',
      iconColor: '#00F5FF',
    },
    {
      icon: Globe,
      label: 'AI Site',
      href: createPageUrl('WebsiteGenerator'),
      gradient: 'linear-gradient(135deg, rgba(255,184,0,0.18), rgba(255,184,0,0.04))',
      border: 'rgba(255,184,0,0.35)',
      iconColor: '#FFB800',
    },
    {
      icon: Camera,
      label: 'VDO Guests',
      href: createPageUrl('VDONinjaManager'),
      gradient: 'linear-gradient(135deg, rgba(0,245,255,0.18), rgba(0,245,255,0.04))',
      border: 'rgba(0,245,255,0.35)',
      iconColor: '#00F5FF',
    },
    {
      icon: Lock,
      label: 'Vault',
      href: createPageUrl('VaultPro'),
      gradient: 'linear-gradient(135deg, rgba(255,21,100,0.15), rgba(255,21,100,0.04))',
      border: 'rgba(255,21,100,0.3)',
      iconColor: '#FF2040',
    },
    {
      icon: Zap,
      label: 'Micro Drama',
      href: createPageUrl('EpisodeCreatorStudio'),
      gradient: 'linear-gradient(135deg, rgba(123,45,139,0.2), rgba(123,45,139,0.05))',
      border: 'rgba(123,45,139,0.4)',
      iconColor: '#B066CC',
    },
  ];

  return (
    <div className="min-h-screen" style={{ background: BG }}>

      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 border-b"
        style={{ borderColor: 'rgba(255,184,0,0.12)', background: 'rgba(7,7,15,0.97)', backdropFilter: 'blur(12px)' }}>
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-2">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-6 h-6" style={{ color: G }} />
              <h1 className="text-3xl font-black" style={{ color: G, fontFamily: FF }}>
                Creator Dashboard
              </h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {(user && user.id) && (
                <>
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black"
                    style={{ background: G + '12', border: '1px solid ' + G + '30', color: G, fontFamily: FF }}>
                    <Users className="w-3 h-3" />
                    {activeSubs.length} Subscribers
                  </span>
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black"
                    style={{ background: GREEN + '12', border: '1px solid ' + GREEN + '30', color: GREEN, fontFamily: FF }}>
                    <DollarSign className="w-3 h-3" />
                    ${tipsThisWeek.toFixed(0)} Tips
                  </span>
                </>
              )}
              <div className="flex gap-1">
                {['7d', '30d', '365d'].map(function(range) {
                  return (
                    <button
                      key={range}
                      onClick={function() { setTimeRange(range); }}
                      className="px-3 py-1.5 rounded text-xs font-black transition-all"
                      style={{
                        background: timeRange === range ? G + '20' : 'rgba(255,255,255,0.03)',
                        color: timeRange === range ? G : 'rgba(255,255,255,0.5)',
                        border: timeRange === range ? '1px solid ' + G + '40' : '1px solid rgba(255,184,0,0.12)',
                        fontFamily: FF,
                      }}>
                      {range === '7d' ? '7D' : range === '30d' ? '30D' : '1Y'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="text-white/60 text-sm" style={T}>Analytics, earnings, and audience insights</p>
        </motion.div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-8">

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-[10px] uppercase tracking-widest font-black mb-3"
            style={{ color: 'rgba(255,255,255,0.3)', fontFamily: FF }}>Quick Actions</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {quickActions.map(function(item) {
              var Icon = item.icon;
              var label = item.label;
              var href = item.href;
              var gradient = item.gradient;
              var border = item.border;
              var iconColor = item.iconColor;
              return (
                <Link key={href} to={href}>
                  <div className="flex items-center gap-3 px-4 rounded-2xl transition-all hover:brightness-110 cursor-pointer"
                    style={{
                      height: 80,
                      background: gradient,
                      border: '1px solid ' + border,
                      borderLeft: '4px solid ' + border,
                    }}>
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ background: iconColor + '18', border: '1px solid ' + iconColor + '30' }}>
                      <Icon className="w-5 h-5" style={{ color: iconColor }} />
                    </div>
                    <span className="font-black text-sm text-white flex-1" style={T}>{label}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" style={{ color: 'rgba(255,255,255,0.3)' }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </motion.div>

        {/* ── Earnings, payouts, split per stream ── */}
        <EarningsPanel userId={user && user.id} />

        {/* ── Studio Launch Pad ── */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-[10px] uppercase tracking-widest font-black mb-3"
            style={{ color: 'rgba(255,255,255,0.3)', fontFamily: FF }}>Content Studios</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
            {[
              { emoji: '🎵', label: 'AI Music',        sub: 'Generate & stream beats', page: 'AIMusic',          color: '#C9A84C' },
              { emoji: '🎙',  label: 'Podcast Studio',  sub: 'Live co-host recording',  page: 'PodcastStudio',    color: '#00A8E8' },
              { emoji: '🎬', label: 'Micro Drama',     sub: 'Episode creator tools',   page: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            ].map(function(s) {
              return (
                <Link key={s.page} to={createPageUrl(s.page)} style={{ textDecoration: 'none' }}>
                  <div style={{ padding: '12px 10px', borderRadius: 14, background: s.color + '12', border: '1px solid ' + s.color + '30', textAlign: 'center', cursor: 'pointer' }}>
                    <div style={{ fontSize: 22, marginBottom: 6 }}>{s.emoji}</div>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, color: '#F0E8D4', margin: '0 0 3px' }}>{s.label}</p>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.4)', margin: 0, lineHeight: 1.3 }}>{s.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </motion.div>

        {(user && user.id) && (
          <>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <AnalyticsOverview creatorId={user.id} timeRange={timeRange} />
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <p className="text-[10px] uppercase tracking-widest font-black"
                style={{ color: 'rgba(255,255,255,0.3)', fontFamily: FF }}>Revenue & Supporters</p>
              <CreatorRevenueChart creatorId={user.id} timeRange={timeRange} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <TopSupportersList creatorId={user.id} />
                <StreamPerformancePanel creatorId={user.id} />
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <LiveAdTemplates user={user} />
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <LiveViewersPanel roomId={activeCreatorRoomId} user={user} isHost />
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <NewsletterComposer user={user} />
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-6">
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                  <EarningsBreakdown creatorId={user.id} timeRange={timeRange} />
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                  <div className="rounded-2xl overflow-hidden"
                    style={{ background: 'rgba(7,7,15,0.9)', border: '1px solid rgba(255,184,0,0.1)' }}>
                    <div className="px-4 py-3 flex items-center justify-between"
                      style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                      <div className="flex items-center gap-2">
                        <Radio className="w-4 h-4" style={{ color: PINK }} />
                        <p className="font-black text-[11px] uppercase" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: FF }}>
                          Recent Streams
                        </p>
                      </div>
                      <Link to={createPageUrl('GoLive')}>
                        <span className="text-[10px] font-black uppercase px-2 py-1 rounded-lg transition-all"
                          style={{ background: CRIMSON + '18', border: '1px solid ' + CRIMSON + '35', color: '#FF8C00', fontFamily: FF }}>
                          + Go Live
                        </span>
                      </Link>
                    </div>
                    <div className="p-3">
                      {recentRooms.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 gap-2">
                          <Radio className="w-8 h-8" style={{ color: 'rgba(255,255,255,0.1)' }} />
                          <p className="text-xs font-black uppercase" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: FF }}>
                            No streams yet
                          </p>
                          <Link to={createPageUrl('GoLive')}>
                            <span className="text-[10px] font-black uppercase px-3 py-1.5 rounded-xl cursor-pointer"
                              style={{ background: G + '10', border: '1px solid ' + G + '30', color: G, fontFamily: FF }}>
                              Go Live to start
                            </span>
                          </Link>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {recentRooms.map(function(room) {
                            var isLive = room.status === 'live';
                            return (
                              <div key={room.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                                style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                                <div className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: isLive ? PINK : 'rgba(255,255,255,0.2)' }} />
                                <span className="flex-1 font-black text-[12px] text-white truncate" style={T}>
                                  {room.title || 'Untitled Stream'}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-black uppercase shrink-0"
                                  style={{
                                    background: isLive ? PINK + '18' : 'rgba(255,255,255,0.06)',
                                    border: '1px solid ' + (isLive ? PINK + '35' : 'rgba(255,255,255,0.1)'),
                                    color: isLive ? PINK : 'rgba(255,255,255,0.4)',
                                    fontFamily: FF,
                                  }}>
                                  {isLive ? 'LIVE' : room.status || 'ended'}
                                </span>
                                {room.viewer_count != null && (
                                  <span className="text-[10px] shrink-0" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: FF }}>
                                    {room.viewer_count} viewers
                                  </span>
                                )}
                                {room.duration != null && (
                                  <span className="text-[10px] shrink-0" style={{ color: 'rgba(255,255,255,0.3)', fontFamily: FF }}>
                                    {fmtDuration(room.duration)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              </div>

              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                <AudienceInsights creatorId={user.id} timeRange={timeRange} />
              </motion.div>
            </div>
          </>
        )}

        {(user && user.id) && <MilestoneAlerts creatorId={user.id} />}

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <CollaborationMatcher />
        </motion.div>

        {(user && user.id) && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <ClipApprovalPanel creatorId={user.id} />
          </motion.div>
        )}

        {(user && user.id) && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <VODLibrary creatorId={user.id} />
          </motion.div>
        )}

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
            <SwanDirectorPanel roomId={activeCreatorRoomId} hostId={(user && user.id)} onClose={function() {}} />
            <StreamEventBus roomId={activeCreatorRoomId} isHost={true} sessionId={activeCreatorRoomId} onViewerUpdate={function() {}} onTipReceived={function() {}} onMessageReceived={function() {}} />
            <StreamHighlightCapture roomId={activeCreatorRoomId} sessionId={activeCreatorRoomId} creatorId={(user && user.id)} elapsedSeconds={0} isHost={true} />
            <ContentRecommendations />
            <OnlineUsersGrid compact maxVisible={8} />
            <ShareToSocial content={{ title: 'My Stream', url: window.location.href }} />
            <AnnouncementPanel communityId={creatorCommunityId} userId={(user && user.id)} />
          </div>

          <Link to={createPageUrl('ContentCalendar')}>
            <div className="w-full flex items-center justify-between px-6 py-5 rounded-2xl cursor-pointer transition-all hover:brightness-110"
              style={{
                background: G + '08',
                border: '1px solid ' + G + '35',
                borderLeft: '4px solid ' + G,
              }}>
              <div className="flex items-center gap-3">
                <Calendar className="w-5 h-5" style={{ color: G }} />
                <div>
                  <p className="font-black text-base text-white" style={T}>Plan your content</p>
                  <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: FF }}>
                    Schedule streams, set themes, and manage your content calendar
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" style={{ color: G }} />
            </div>
          </Link>
        </motion.div>

      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="creator" viewerCount={(activeRoom && activeRoom.viewer_count) || activeSubs.length} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      {(user && user.id) && <SubscriptionCard tier={'basic'} price={4.99} benefits={[]} communityId={null} creatorId={(user && user.id)} isSubscribed={false} />}
      {(user && user.id) && <TierSubscribeCard tier={null} currentSub={null} userId={user.id} creatorId={(user && user.id)} isHighlighted={false} />}
      <TierEditor open={showTierEditor} onClose={function() { setShowTierEditor(false); setEditingTier(null); }} creatorId={(user && user.id)} existing={editingTier} />
      <RewardShopEditor creatorId={(user && user.id)} />
      <QuickActionPanel isOpen={showQuickAction} onClose={function() { setShowQuickAction(false); }} />
      <OnboardingFlow isOpen={showOnboarding} onClose={function() { setShowOnboarding(false); }} />
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={Math.floor(tipsThisWeek)} currentSubs={activeSubs.length} currentViewers={(activeRoom && activeRoom.viewer_count) || activeSubs.length} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={activeRoomId} currentUser={user} />
      <HostAlertCenter />
      <ViewerCount count={(activeRoom && activeRoom.viewer_count) || activeSubs.length} peakViewers={(activeRoom && activeRoom.peak_viewers) || activeSubs.length} />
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
