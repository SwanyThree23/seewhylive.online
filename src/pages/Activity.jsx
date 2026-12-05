import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity as ActivityIcon, Radio, Users, Trophy, Gift, Award, Bell,
  DollarSign, Heart, MessageSquare, Star, Zap, Eye, TrendingUp,
  Check, RefreshCw, Scissors, Calendar,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import PresenceDot from '../components/shared/PresenceDot';
import OnlinePresence from '../components/shared/OnlinePresence';
import PointsNotification from '../components/live/PointsNotification';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD    = '#FFB800';
var CRIMSON = '#FF1564';
var GREEN   = '#00FF88';
var AMBER   = '#FF8C00';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };
var BG      = '#03030A';

var TYPE_CONFIG = {
  room_created:        { icon: Radio,          color: CRIMSON,  label: 'Went Live',        emoji: '🔴' },
  room_joined:         { icon: Radio,          color: CRIMSON,  label: 'Joined Stream',    emoji: '📺' },
  room_ended:          { icon: Radio,          color: AMBER,    label: 'Stream Ended',     emoji: '✅' },
  community_joined:    { icon: Users,          color: GOLD,     label: 'Joined Community', emoji: '👥' },
  subscription:        { icon: Star,           color: GOLD,     label: 'New Subscriber',   emoji: '⭐' },
  subscription_ended:  { icon: Star,           color: AMBER,    label: 'Sub Ended',        emoji: '↩️' },
  tip_sent:            { icon: DollarSign,     color: GOLD,     label: 'Tip Sent',         emoji: '💰' },
  tip_received:        { icon: DollarSign,     color: GOLD,     label: 'Tip Received',     emoji: '💎' },
  challenge_completed: { icon: Trophy,         color: GOLD,     label: 'Challenge Done',   emoji: '🏆' },
  badge_earned:        { icon: Award,          color: GREEN,    label: 'Badge Earned',     emoji: '🎖️' },
  clip_created:        { icon: Scissors,       color: AMBER,    label: 'Clip Created',     emoji: '✂️' },
  gift_sent:           { icon: Gift,           color: GOLD,     label: 'Gift Sent',        emoji: '🎁' },
  gift_received:       { icon: Gift,           color: GOLD,     label: 'Gift Received',    emoji: '🎁' },
  follow:              { icon: Heart,          color: CRIMSON,  label: 'New Follower',     emoji: '❤️' },
  message:             { icon: MessageSquare,  color: AMBER,    label: 'Message',          emoji: '💬' },
  raid_sent:           { icon: Zap,            color: GOLD,     label: 'Raid Sent',        emoji: '⚡' },
  raid_received:       { icon: Zap,            color: GOLD,     label: 'Raid Received',    emoji: '⚡' },
  milestone:           { icon: TrendingUp,     color: GREEN,    label: 'Milestone',        emoji: '🎯' },
  stream_scheduled:    { icon: Calendar,       color: GOLD,     label: 'Stream Scheduled', emoji: '📅' },
  ppv_purchase:        { icon: Eye,            color: GOLD,     label: 'PPV Purchase',     emoji: '🎬' },
  episode_watch:       { icon: Eye,            color: '#7B2D8B', label: 'Episode Watched',  emoji: '🎬' },
  series_complete:     { icon: Trophy,         color: '#B066CC', label: 'Series Complete',  emoji: '🏆' },
};

var FILTERS = [
  { id: 'all',     label: 'All' },
  { id: 'streams', label: 'Streams',   types: ['room_created', 'room_joined', 'room_ended'] },
  { id: 'money',   label: 'Earnings',  types: ['tip_sent', 'tip_received', 'gift_sent', 'gift_received', 'subscription', 'ppv_purchase'] },
  { id: 'social',  label: 'Social',    types: ['follow', 'community_joined', 'raid_sent', 'raid_received', 'message'] },
  { id: 'achieve', label: 'Milestones', types: ['challenge_completed', 'badge_earned', 'milestone', 'clip_created', 'series_complete'] },
  { id: 'episodes', label: 'Episodes', types: ['episode_watch', 'series_complete'] },
];

function fmtRelative(dateStr) {
  if (!dateStr) return '';
  var diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60000)   return 'just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
  if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
  return new Date(dateStr).toLocaleDateString();
}

function fmtDate(dateStr) {
  if (!dateStr) return '';
  var d = new Date(dateStr);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function groupByDate(items) {
  var groups = {};
  items.forEach(function(item) {
    var key = fmtDate(item.created_date);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  });
  return groups;
}

export default function ActivityPage() {
  var qc = useQueryClient();
  var [filter, setFilter] = useState('all');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['activity-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var { data: activities = [], isLoading, refetch } = useQuery({
    queryKey: ['activities', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/notifications', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { notifications: [] }; })
        .then(function(d) { return d && d.notifications ? d.notifications : []; });
    },
    enabled: !!(user && user.id),
  });

  var { data: notifications = [] } = useQuery({
    queryKey: ['notifications', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/notifications', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { notifications: [] }; })
        .then(function(d) { return d && d.notifications ? d.notifications : []; });
    },
    enabled: !!(user && user.id),
    refetchInterval: 15000,
  });

  useEffect(function() {
    if (!(user && user.id)) return;
    var unsub = function() {};
    return unsub;
  }, [(user && user.id), qc]);

  var markAllNotifRead = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/notifications/read-all', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { ok: true }; });
    },
    onSuccess: function() { return qc.invalidateQueries(['notifications', (user && user.id)]); },
  });

  var myActivities = activities.filter(function(a) {
    return a.user_id === (user && user.id) || a.creator_id === (user && user.id) || a.recipient_id === (user && user.id);
  });

  var unreadNotifs = notifications.filter(function(n) { return !n.is_read; });

  var filterCfg = FILTERS.find(function(f) { return f.id === filter; });
  var filtered = myActivities.filter(function(a) {
    if (filter !== 'all' && (filterCfg && filterCfg.types) && !filterCfg.types.includes(a.type)) return false;
    return true;
  });

  var grouped = groupByDate(filtered);
  var dateKeys = Object.keys(grouped);

  // Stats summary
  var streamsThisWeek = myActivities.filter(function(a) {
    var isStream = ['room_created', 'room_ended'].includes(a.type);
    var isRecent = Date.now() - new Date(a.created_date).getTime() < 7 * 86400000;
    return isStream && isRecent;
  }).length;

  var tipsThisWeek = myActivities
    .filter(function(a) { return a.type === 'tip_received' && Date.now() - new Date(a.created_date).getTime() < 7 * 86400000; })
    .reduce(function(sum, a) { return sum + (a.amount || 0); }, 0);

  var badgesEarned = myActivities.filter(function(a) { return a.type === 'badge_earned'; }).length;
  var totalFollowers = myActivities.filter(function(a) { return a.type === 'follow'; }).length;
  return (
    <div className="min-h-screen pb-20" style={{ background: BG }}>
      {(user && user.id) && <MilestoneAlerts creatorId={user.id} />}

      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-3"
        style={{ background: 'rgba(7,7,15,0.97)', borderBottom: '1px solid rgba(255,184,0,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <ActivityIcon className="w-5 h-5" style={{ color: GOLD }} />
            <h1 className="font-black text-xl text-white" style={T}>Activity</h1>
            {unreadNotifs.length > 0 && (
              <span className="flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-black"
                style={{ background: CRIMSON, color: '#fff', ...T }}>
                {unreadNotifs.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadNotifs.length > 0 && (
              <button onClick={function() { return markAllNotifRead.mutate(); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase"
                style={{ background: 'rgba(255,184,0,0.08)', border: '1px solid rgba(255,184,0,0.2)', color: GOLD, ...T }}>
                <Check className="w-3 h-3" /> Mark read
              </button>
            )}
            <button onClick={function() { return refetch(); }}
              className="flex items-center justify-center w-8 h-8 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.4)' }}>
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-4 space-y-5">

        {/* Stats row */}
        {(user && user.id) && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-4 gap-2">
            {[
              { label: 'Streams', value: streamsThisWeek, color: CRIMSON, suffix: 'this wk' },
              { label: 'Tips In', value: `$${tipsThisWeek.toFixed(0)}`, color: GOLD, suffix: 'this wk' },
              { label: 'Badges', value: badgesEarned, color: GREEN, suffix: 'total' },
              { label: 'Followers', value: totalFollowers, color: AMBER, suffix: 'total' },
            ].map(function(stat) { return (
              <div key={stat.label} className="rounded-xl px-3 py-2.5 text-center"
                style={{ background: 'rgba(7,7,15,0.9)', border: `1px solid ${stat.color}20` }}>
                <p className="font-black text-lg leading-none" style={{ color: stat.color, fontFamily: 'Syne, monospace' }}>{stat.value}</p>
                <p className="text-[9px] uppercase mt-1" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>{stat.label}</p>
              </div>
            ); })}
          </motion.div>
        )}

        {/* Filter tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
          {FILTERS.map(function(f) { return (
            <button key={f.id} onClick={function() { return setFilter(f.id); }}
              className="shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase border transition-all"
              style={{
                ...T,
                background: filter === f.id ? `rgba(255,184,0,0.12)` : 'transparent',
                border: `1px solid ${filter === f.id ? 'rgba(255,184,0,0.35)' : 'rgba(255,255,255,0.08)'}`,
                color: filter === f.id ? GOLD : 'rgba(255,255,255,0.4)',
              }}>
              {f.label}
            </button>
          ); })}
        </div>

        {/* Unread notifications banner */}
        {unreadNotifs.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
            className="rounded-xl p-3"
            style={{ background: 'rgba(255,21,100,0.12)', border: '1px solid rgba(255,21,100,0.3)' }}>
            <div className="flex items-center gap-3">
              <Bell className="w-4 h-4 shrink-0" style={{ color: CRIMSON }} />
              <div className="flex-1">
                <p className="font-black text-sm text-white" style={T}>
                  {unreadNotifs.length} unread notification{unreadNotifs.length > 1 ? 's' : ''}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {unreadNotifs.slice(0, 3).map(function(n) { return (
                    <span key={n.id} className="text-[10px] px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.2)', color: GOLD, ...T }}>
                      {n.title}
                    </span>
                  ); })}
                  {unreadNotifs.length > 3 && (
                    <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
                      +{unreadNotifs.length - 3} more
                    </span>
                  )}
                </div>
              </div>
              <Link to={createPageUrl('Notifications')}>
                <span className="text-[10px] font-black uppercase px-2 py-1 rounded-lg shrink-0"
                  style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.25)', color: GOLD, ...T }}>
                  View All
                </span>
              </Link>
            </div>
          </motion.div>
        )}

        {/* Activity feed */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <RefreshCw className="w-8 h-8 mb-3 animate-spin" style={{ color: 'rgba(255,255,255,0.15)' }} />
            <p className="text-sm font-black uppercase" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>Loading activity…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <ActivityIcon className="w-14 h-14 mb-3" style={{ color: 'rgba(255,255,255,0.08)' }} />
            <p className="font-black text-sm uppercase mb-1" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>
              {filter === 'all' ? 'No activity yet' : `No ${(filterCfg && filterCfg.label).toLowerCase()} activity`}
            </p>
            {filter === 'all' && (
              <Link to={createPageUrl('GoLive')}>
                <span className="mt-2 text-[10px] font-black uppercase px-4 py-2 rounded-xl cursor-pointer inline-block"
                  style={{ background: 'rgba(255,21,100,0.15)', border: '1px solid rgba(255,21,100,0.35)', color: AMBER, ...T }}>
                  Go Live to get started
                </span>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {dateKeys.map(function(dateKey) { return (
              <div key={dateKey}>
                <div className="flex items-center gap-3 mb-2">
                  <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.06)' }} />
                  <span className="text-[10px] font-black uppercase px-2"
                    style={{ color: 'rgba(255,255,255,0.25)', ...T }}>{dateKey}</span>
                  <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.06)' }} />
                </div>
                <div className="space-y-2">
                  <AnimatePresence mode="popLayout">
                    {grouped[dateKey].map(function(activity, i) {
                      var cfg = TYPE_CONFIG[activity.type] || { icon: ActivityIcon, color: GOLD, label: activity.type, emoji: '📌' };
                      var Icon = cfg.icon;
                      return (
                        <motion.div key={activity.id}
                          initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.02 }}
                          className="flex items-start gap-3 px-3 py-3 rounded-xl"
                          style={{ background: 'rgba(7,7,15,0.85)', border: '1px solid rgba(255,255,255,0.04)' }}>
                          {/* Icon */}
                          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                            style={{ background: `${cfg.color}12`, border: `1px solid ${cfg.color}22` }}>
                            <Icon className="w-4 h-4" style={{ color: cfg.color }} />
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <span className="text-[10px] font-black uppercase mr-2"
                                  style={{ color: cfg.color, ...T }}>{cfg.emoji} {cfg.label}</span>
                                <p className="font-black text-sm text-white leading-snug mt-0.5" style={T}>
                                  {activity.title || activity.description || cfg.label}
                                </p>
                                {activity.description && activity.title && (
                                  <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
                                    {activity.description}
                                  </p>
                                )}
                                {activity.amount != null && activity.amount > 0 && (
                                  <p className="text-[11px] font-black mt-1" style={{ color: GOLD, ...T }}>
                                    💎 ${parseFloat(activity.amount).toFixed(2)}
                                  </p>
                                )}
                              </div>
                              <span className="text-[10px] shrink-0 mt-0.5" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>
                                {fmtRelative(activity.created_date)}
                              </span>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>
            ); })}
          </div>
        )}

        {(user && user.id) && (
          <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <LeaderboardPanel roomId={activeRoomId} />
            <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '16px 0 24px' }}>
          {[
            { label: '🏠 Home',          href: 'Home'                  },
            { label: '📊 Dashboard',     href: 'Dashboard'             },
            { label: '🎬 Micro Drama',   href: 'EpisodeSeries'         },
            { label: '🎵 AI Music',      href: 'AIMusic'               },
            { label: '👤 Profile',       href: 'Profile'               },
            { label: '🔔 Notifications', href: 'Notifications'         },
          ].map(function(item) { return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(255,184,0,0.07)', border: '1px solid rgba(255,184,0,0.2)', color: '#FFB800', cursor: 'pointer' }}>{item.label}</span>
            </Link>
          ); })}
        </div>
      </div>

      <div style={{ padding: '0 16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <OnlineUsersGrid compact maxVisible={12} />
        <OnlinePresence userId={(user && user.id)} showLabel />
        <PresenceDot userId={(user && user.id)} />
        <PointsNotification userId={(user && user.id)} />
        <CollaborationMatcher />
        <ContentRecommendations />
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="default" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={null} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={0} peakViewers={0} />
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