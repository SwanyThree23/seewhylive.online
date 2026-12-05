import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import {
  Radio, Heart, Bell, Clock, Scissors,
  Play, TrendingUp, Star, Users, CheckCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import ContentRecommendations from '../components/social/ContentRecommendations';
import ViewerLoyaltyCard from '../components/loyalty/ViewerLoyaltyCard';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import PartyAnalyticsDashboard from '../components/watchparty/PartyAnalyticsDashboard';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import QuickPollLauncher from '../components/live/QuickPollLauncher';
import LivePollWidget from '../components/live/LivePollWidget';
import MobileStreamControls from '../components/live/MobileStreamControls';
import SubscriptionGate from '../components/live/SubscriptionGate';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import RoomReactionOverlay from '../components/live/RoomReactionOverlay';
import CreatorBridge from '../components/social/CreatorBridge';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var TABS = [
  { id: 'following', label: 'Following' },
  { id: 'episodes', label: 'Episodes' },
  { id: 'activity', label: 'Activity' },
  { id: 'notifications', label: 'Alerts' },
];

function DarkTile({ children, style = {} }) {
  return (
    <div style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)', borderRadius: 16, ...style }}>
      {children}
    </div>
  );
}

function StatTile({ label, value, icon: Icon, color }) {
  return (
    <DarkTile style={{ padding: 16 }}>
      <p className="text-[10px] uppercase tracking-widest mb-1" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>{label}</p>
      <p className="text-2xl font-black" style={{ color, fontFamily: 'Orbitron, monospace' }}>{value}</p>
      {Icon && <Icon className="w-3.5 h-3.5 mt-1" style={{ color: 'rgba(255,255,255,0.2)' }} />}
    </DarkTile>
  );
}

export default function ViewerDashboard() {
  var qc = useQueryClient();
  var [activeTab, setActiveTab] = useState('following');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [notifFilter, setNotifFilter] = useState('all');
  var [reactEmoji, setReactEmoji] = useState(null);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;

  var { data: liveRooms = [] } = useQuery({
    queryKey: ['all-live-rooms'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { streams: [] }; })
        .then(function(d) { return (d && d.streams) || []; });
    },
    refetchInterval: 15000,
  });

  var { data: scheduledRooms = [] } = useQuery({
    queryKey: ['upcoming-rooms'],
    queryFn: function() {
      return fetch(API_BASE + '/schedule/public')
        .then(function(r) { return r.ok ? r.json() : { events: [] }; })
        .then(function(d) { return (d && d.events) || []; });
    },
  });

  var { data: notifications = [] } = useQuery({
    queryKey: ['notifications', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/notifications', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return (d && d.notifications) ? d.notifications : (Array.isArray(d) ? d : []); });
    },
    enabled: !!user,
  });

  var { data: mySubscriptions = [] } = useQuery({
    queryKey: ['my-subs', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/follows/my', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    enabled: !!user,
    refetchInterval: 30000,
  });

  var { data: myClips = [] } = useQuery({
    queryKey: ['my-clips', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/vod/mine', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled: !!user,
  });

  var { data: recentVODs = [] } = useQuery({
    queryKey: ['recent-vods'],
    queryFn: function() {
      return fetch(API_BASE + '/vod/public')
        .then(function(r) { return r.ok ? r.json() : []; });
    },
  });

  useEffect(function() {
    var unsub = function() {};
    return unsub;
  }, [qc]);

  useEffect(function() {
    if (!user) return;
    var unsub = function() {};
    return unsub;
  }, [user, qc]);

  var markAllRead = useMutation({
    mutationFn: function() { return fetch(API_BASE + '/notifications/read-all', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : {}; }); },
    onError: function() { return toast.error('Failed to mark notifications as read.'); },
    onSuccess: function() { return qc.invalidateQueries({ queryKey: ['notifications'] }); },
  });

  var unreadCount = notifications.filter(function(n) { return !n.is_read; }).length;
  var filteredNotifs = notifFilter === 'all' ? notifications : notifications.filter(function(n) {
    if (notifFilter === 'live') return n.type === 'room_invite';
    if (notifFilter === 'tips') return n.type === 'tip';
    if (notifFilter === 'system') return n.type === 'announcement' || n.type === 'moderation';
    return true;
  });

  var getCountdown = function(dateStr) {
    var diff = new Date(dateStr) - new Date();
    if (diff <= 0) return 'Starting now';
    var h = Math.floor(diff / 3600000);
    var m = Math.floor((diff % 3600000) / 60000);
    return h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;
  };

  var initials = function(title) { return (title && title.charAt(0) && title.charAt(0).toUpperCase()) || '?'; };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Sticky header */}
      <div className="sticky top-0 z-20 px-4 py-3 flex items-center justify-between flex-wrap gap-2"
        style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div>
          <h1 className="text-xl font-black text-white" style={T}>Your Feed</h1>
          <p className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Welcome back, {(user && user.full_name) || 'Viewer'}</p>
        </div>
        {unreadCount > 0 && (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black" style={{ background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, ...T }}>
            {unreadCount} new
          </span>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)', background: 'rgba(8,11,24,0.8)' }}>
        {TABS.map(function(tab) {
          var label = tab.id === 'notifications' && unreadCount > 0 ? `${tab.label} (${unreadCount})` : tab.label;
          var active = activeTab === tab.id;
          return (
            <button key={tab.id} onClick={function() { return setActiveTab(tab.id); }}
              className="flex-1 py-2.5 text-[11px] font-black uppercase border-b-2 transition-all"
              style={{ ...T, color: active ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: active ? GOLD : 'transparent', background: active ? 'rgba(212,175,55,0.05)' : 'transparent' }}>
              {label}
            </button>
          );
        })}
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* FOLLOWING FEED */}
        {activeTab === 'following' && (
          <>
            {/* Live Now */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-[#C0392B] animate-pulse" />
                <h2 className="font-black text-white text-sm" style={T}>Live Now</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black" style={{ background: 'rgba(128,0,32,0.15)', border: '1px solid rgba(128,0,32,0.4)', color: '#D4854A', ...T }}>{liveRooms.length}</span>
              </div>
              {liveRooms.length === 0 ? (
                <p className="text-sm py-4" style={{ color: 'rgba(255,255,255,0.25)' }}>No one is live right now</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {liveRooms.slice(0, 6).map(function(room, i) { return (
                    <motion.div key={room.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                      <DarkTile style={{ padding: 16 }}>
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            <div className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-sm" style={{ background: `linear-gradient(135deg, ${CRIMSON}, ${GOLD})`, color: '#fff', ...T }}>
                              {initials(room.title)}
                            </div>
                            <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 bg-[#C0392B]" style={{ borderColor: BG }} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-black text-white text-sm truncate" style={T}>{room.title}</p>
                            <div className="flex items-center gap-1.5 mt-0.5" style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10 }}>
                              <Users className="w-3 h-3" />{room.viewer_count || 0} watching
                            </div>
                          </div>
                        </div>
                        <Link to={createPageUrl('LiveRoom') + `?id=${room.id}`} className="block mt-3">
                          <button className="w-full py-2 rounded-xl font-black uppercase text-xs flex items-center justify-center gap-1.5"
                            style={{ background: 'rgba(128,0,32,0.2)', border: '1px solid rgba(128,0,32,0.5)', color: '#D4854A', ...T }}>
                            <Radio className="w-3.5 h-3.5" /> Join Now
                          </button>
                        </Link>
                      </DarkTile>
                    </motion.div>
                  ); })}
                </div>
              )}
            </div>

            {/* Upcoming */}
            <div className="space-y-3">
              <h2 className="font-black text-white text-sm flex items-center gap-2" style={T}>
                <Clock className="w-4 h-4" style={{ color: '#4A8A7A' }} /> Upcoming Streams
              </h2>
              {scheduledRooms.slice(0, 4).map(function(room) { return (
                <div key={room.id} className="flex items-center gap-3 p-3 rounded-xl transition-all"
                  style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'rgba(74,138,122,0.1)' }}>
                    <Clock className="w-5 h-5" style={{ color: '#4A8A7A' }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-black text-white truncate" style={T}>{room.title}</p>
                    <p className="text-xs" style={{ color: '#4A8A7A' }}>{getCountdown(room.scheduled_start)}</p>
                  </div>
                  <span className="text-[11px] font-black px-2 py-0.5 rounded-full shrink-0" style={{ background: 'rgba(74,138,122,0.1)', border: '1px solid rgba(74,138,122,0.2)', color: '#4A8A7A', ...T }}>Upcoming</span>
                </div>
              ); })}
            </div>

            {/* Recent VODs */}
            <div className="space-y-3">
              <h2 className="font-black text-white text-sm" style={T}>Recent Videos</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {recentVODs.slice(0, 6).map(function(vod, i) { return (
                  <motion.div key={vod.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.05 }} className="group cursor-pointer">
                    <div className="relative rounded-xl overflow-hidden aspect-video mb-2" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Play className="w-8 h-8 transition-all" style={{ color: 'rgba(255,255,255,0.25)' }} />
                      </div>
                      {vod.duration_seconds && (
                        <span className="absolute bottom-1.5 right-1.5 text-[11px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(0,0,0,0.8)', color: '#fff' }}>
                          {Math.floor(vod.duration_seconds / 60)}m
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-black line-clamp-1" style={{ color: 'rgba(255,255,255,0.8)', ...T }}>{vod.title}</p>
                    <p className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>{vod.views || 0} views</p>
                  </motion.div>
                ); })}
              </div>
            </div>
          </>
        )}

        {/* MY ACTIVITY */}
        {activeTab === 'activity' && (
          <>
            {(user && user.id) && (
              <ViewerLoyaltyCard userId={user.id} />
            )}
            <LeaderboardPanel roomId={activeRoomId} />
            <StreamGoals roomId={activeRoomId} isHost={false} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatTile label="Subscriptions" value={mySubscriptions.length} icon={Star} color="#7B5DA6" />
              <StatTile label="Clips" value={myClips.length} icon={Scissors} color="#7B5DA6" />
              <StatTile label="Notifications" value={notifications.length} icon={Bell} color={GOLD} />
              <StatTile label="Live Now" value={liveRooms.length} icon={Heart} color="#D4854A" />
            </div>

            {/* Subscriptions */}
            <DarkTile style={{ padding: 16 }}>
              <p className="text-xs font-black uppercase mb-3" style={{ color: GOLD, ...T }}>Active Subscriptions</p>
              {mySubscriptions.length === 0
                ? <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.25)' }}>No active subscriptions</p>
                : mySubscriptions.map(function(s) { return (
                  <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl mb-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ background: 'rgba(212,175,55,0.15)' }}>
                      <Star className="w-4 h-4" style={{ color: '#7B5DA6' }} />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-black text-white" style={T}>{s.tier_name || 'Subscription'}</p>
                      <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>${s.price}/mo · since {s.start_date ? new Date(s.start_date).toLocaleDateString() : new Date(s.created_date).toLocaleDateString()}</p>
                    </div>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: 'rgba(109,191,126,0.1)', border: '1px solid rgba(109,191,126,0.2)', color: '#6DBF7E', ...T }}>Active</span>
                  </div>
                ); })
              }
            </DarkTile>

            {/* My Clips */}
            <DarkTile style={{ padding: 16 }}>
              <p className="text-xs font-black uppercase mb-3" style={{ color: '#7B5DA6', ...T }}>My Clips</p>
              {myClips.length === 0
                ? <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.25)' }}>No clips yet — create one during a stream!</p>
                : myClips.map(function(c) { return (
                  <div key={c.id} className="flex items-center gap-3 p-3 rounded-xl mb-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <div className="w-10 h-8 rounded-lg flex items-center justify-center shrink-0 text-sm" style={{ background: 'rgba(123,93,166,0.1)' }}>✂️</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate" style={T}>{c.title}</p>
                      <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>{c.duration_seconds}s · {c.view_count || 0} views</p>
                    </div>
                  </div>
                ); })
              }
            </DarkTile>
          </>
        )}

        {/* DISCOVER */}
        {activeTab === 'discover' && (
          <div className="space-y-3">
            <ContentRecommendations />
            <h2 className="font-black text-white text-sm flex items-center gap-2" style={T}>
              <TrendingUp className="w-4 h-4" style={{ color: GOLD }} /> Trending Streams
            </h2>
            {liveRooms.slice(0, 8).map(function(room, i) { return (
              <motion.div key={room.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                <Link to={createPageUrl('LiveRoom') + `?id=${room.id}`}>
                  <div className="flex items-center gap-3 p-3 rounded-xl transition-all"
                    style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(255,255,255,0.05)' }}
                    onMouseEnter={function(e) { return e.currentTarget.style.borderColor = 'rgba(212,175,55,0.2)'; }}
                    onMouseLeave={function(e) { return e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'; }}>
                    <span className="font-mono text-sm w-5 text-center" style={{ color: 'rgba(212,175,55,0.4)' }}>{i + 1}</span>
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-black text-sm" style={{ background: `linear-gradient(135deg, ${CRIMSON}, ${GOLD})`, color: '#fff', ...T }}>
                      {initials(room.title)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-white truncate" style={T}>{room.title}</p>
                      <div className="flex items-center gap-2 text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
                        <div className="w-1.5 h-1.5 rounded-full bg-[#C0392B] animate-pulse" />
                        <Users className="w-3 h-3" />{room.viewer_count || 0}
                        {room.type && <span>· {room.type}</span>}
                      </div>
                    </div>
                    <button className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-black" style={{ background: 'rgba(128,0,32,0.3)', border: '1px solid rgba(128,0,32,0.5)', color: '#fff', ...T }}>
                      Watch
                    </button>
                  </div>
                </Link>
              </motion.div>
            ); })}
          </div>
        )}

        {/* EPISODES */}
        {activeTab === 'episodes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-white text-sm flex items-center gap-2" style={T}>🎬 Micro Drama Series</h2>
              <Link to={createPageUrl('EpisodeSeries')} style={{ textDecoration: 'none', fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, color: GOLD, letterSpacing: '0.08em' }}>
                All Series →
              </Link>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 10 }}>
              {[
                { emoji: '👑', title: 'Shadow Reign',  genre: 'Thriller',  color: '#7B2D8B', ep: 4, next: '48h' },
                { emoji: '🌆', title: 'Street Code',   genre: 'Drama',     color: '#1A3A5C', ep: 3, next: '72h' },
                { emoji: '🤖', title: 'Cyber Hearts',  genre: 'Sci-Fi',    color: '#0D3D2B', ep: 2, next: '5d' },
                { emoji: '🎭', title: 'Block Party',   genre: 'Comedy',    color: '#5C1A1A', ep: 5, next: '3d' },
              ].map(function(s) {
                return (
                  <Link key={s.title} to={createPageUrl('EpisodeSeries')} style={{ textDecoration: 'none' }}>
                    <DarkTile style={{ padding: 14, border: '1px solid ' + s.color + '33', cursor: 'pointer' }}>
                      <div style={{ fontSize: 24, textAlign: 'center', marginBottom: 8 }}>{s.emoji}</div>
                      <p className="font-black text-white text-xs text-center truncate" style={T}>{s.title}</p>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: s.color, textAlign: 'center', margin: '2px 0 6px', letterSpacing: '0.07em', textTransform: 'uppercase' }}>{s.genre}</p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                        <span>{s.ep} eps</span>
                        <span style={{ color: GOLD }}>Next: {s.next}</span>
                      </div>
                    </DarkTile>
                  </Link>
                );
              })}
            </div>

            <div style={{ marginTop: 4 }}>
              <h2 className="font-black text-white text-sm flex items-center gap-2 mb-3" style={T}>🎵 AI Music &amp; 🎙 Podcasts</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { emoji: '🎵', label: 'AI Music Studio',  sub: 'Generate and stream AI beats',      page: 'AIMusic',      color: '#C9A84C' },
                  { emoji: '🎙', label: 'Podcast Studio',   sub: 'Live co-host recording & playback', page: 'PodcastStudio', color: '#00A8E8' },
                  { emoji: '🤖', label: 'AI Hub',           sub: 'All creator AI tools in one place', page: 'AIHub',         color: '#00F5FF' },
                ].map(function(item) {
                  return (
                    <Link key={item.page} to={createPageUrl(item.page)} style={{ textDecoration: 'none' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderRadius: 12, background: item.color + '0D', border: '1px solid ' + item.color + '28', cursor: 'pointer' }}>
                        <span style={{ fontSize: 20 }}>{item.emoji}</span>
                        <div style={{ flex: 1 }}>
                          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 13, color: '#F0E8D4', margin: 0 }}>{item.label}</p>
                          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: 0 }}>{item.sub}</p>
                        </div>
                        <span style={{ color: item.color, fontSize: 16 }}>›</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex gap-1.5">
                {['all', 'live', 'tips', 'system'].map(function(f) { return (
                  <button key={f} onClick={function() { return setNotifFilter(f); }}
                    className="text-xs px-3 py-1.5 rounded-lg border capitalize transition-all font-black uppercase"
                    style={{ ...T, border: `1px solid ${notifFilter === f ? GOLD : 'rgba(255,255,255,0.1)'}`, background: notifFilter === f ? 'rgba(212,175,55,0.1)' : 'transparent', color: notifFilter === f ? GOLD : 'rgba(255,255,255,0.35)' }}>
                    {f === 'live' ? '🔴 Live' : f === 'tips' ? '💰 Tips' : f === 'system' ? '⚙️ System' : 'All'}
                  </button>
                ); })}
              </div>
              {unreadCount > 0 && (
                <button onClick={function() { return markAllRead.mutate(); }}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.4)', ...T }}>
                  <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                </button>
              )}
            </div>

            <div className="space-y-2">
              {filteredNotifs.length === 0 ? (
                <div className="text-center py-12" style={{ color: 'rgba(255,255,255,0.25)' }}>
                  <Bell className="w-12 h-12 mx-auto mb-3" style={{ color: 'rgba(255,255,255,0.1)' }} />
                  <p className="font-black uppercase text-sm" style={T}>No notifications</p>
                </div>
              ) : filteredNotifs.map(function(n, i) { return (
                <motion.div key={n.id} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <div className="flex items-start gap-3 p-3 rounded-xl border transition-all"
                    style={{ background: !n.is_read ? 'rgba(212,175,55,0.04)' : 'rgba(8,11,24,0.9)', borderColor: !n.is_read ? 'rgba(212,175,55,0.12)' : 'rgba(255,255,255,0.05)' }}>
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0"
                      style={{ background: n.type === 'tip' ? 'rgba(212,175,55,0.15)' : n.type === 'room_invite' ? 'rgba(192,57,43,0.12)' : 'rgba(255,255,255,0.06)' }}>
                      {n.type === 'tip' ? '💰' : n.type === 'room_invite' ? '🔴' : n.type === 'subscription' ? '⭐' : '🔔'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-white" style={T}>{n.title}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.45)' }}>{n.message}</p>
                      <p className="text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.2)' }}>{new Date(n.created_date).toLocaleString()}</p>
                    </div>
                    {!n.is_read && <div className="w-2 h-2 rounded-full shrink-0 mt-2" style={{ background: GOLD }} />}
                  </div>
                </motion.div>
              ); })}
            </div>
          </div>
        )}

        {/* Analytics + milestone panel */}
        <div style={{ padding: '0 0 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(user && user.id) && <MilestoneAlerts creatorId={user.id} />}
          <PartyAnalyticsDashboard partyId={null} isHost={false} />
          <QuickPollLauncher roomId={activeRoomId} hostId={(user && user.id)} isHost={true} />
          <LivePollWidget roomId={activeRoomId} currentUser={user} isHost={true} />
          <MobileStreamControls micMuted={false} onMicToggle={function() {}} onReact={function(emoji) { return setReactEmoji({ emoji, ts: Date.now() }); }} onQuickTip={function() {}} roomId={activeRoomId} />
          {activeRoomId && user && <RoomReactionOverlay roomId={activeRoomId} currentUser={user} triggerReact={reactEmoji} />}
          {(user && user.id) && <SubscriptionGate creatorId={(user && user.id)} roomId={activeRoomId} />}
        </div>
      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="viewer" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={activeRoomId} currentUser={user} />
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