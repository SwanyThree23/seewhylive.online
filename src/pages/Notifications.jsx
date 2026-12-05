import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, Trash2, Gift, Users, Radio, Trophy, Megaphone, Clapperboard, BellOff } from 'lucide-react';
import { isPushSupported, getPermissionState, isSubscribed, subscribeToPush, unsubscribeFromPush } from '@/utils/pushNotifications.js';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useNavigate, Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import PullToRefresh from '../components/shared/PullToRefresh';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AnnouncementFeed from '../components/community/AnnouncementFeed';
import PointsNotification from '../components/live/PointsNotification';
import SpotlightBanner from '../components/community/SpotlightBanner';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ChallengeLeaderboard from '../components/community/ChallengeLeaderboard';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import CreatorBridge from '../components/social/CreatorBridge';
import HostAlertCenter from '../components/live/HostAlertCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import ViewerCount from '../components/live/ViewerCount';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#FFB800';
var PINK    = '#FF2040';
var T    = { fontFamily: 'Barlow Condensed, sans-serif' };

var TYPE_CONFIG = {
  tip:          { icon: Gift,      color: '#FFB800' },
  subscription: { icon: Users,     color: '#FFB800' },
  room_invite:  { icon: Radio,     color: '#FF2040' },
  creator_live: { icon: Radio,     color: '#FF1A3C' },
  challenge:    { icon: Trophy,    color: '#FFB800' },
  announcement: { icon: Megaphone, color: '#FFB800' },
  referral:     { icon: Gift,      color: '#00FF88' },
  follow:       { icon: Users,     color: '#00FF88' },
};

export default function NotificationsPage() {
  var queryClient = useQueryClient();
  var navigate    = useNavigate();

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var notificationsQuery = useQuery({
    queryKey: ['notifications', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/notifications', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { notifications: [] }; })
        .then(function(d) { return (d && d.notifications) || []; });
    },
    enabled: !!user,
    refetchInterval: 15000,
  });
  var notifications = notificationsQuery.data || [];

  var markReadMutation = useMutation({
    mutationFn: function(id) {
      return fetch(API_BASE + '/notifications/' + id + '/read', {
        method: 'PUT',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed')); });
    },
    onSuccess: function() { queryClient.invalidateQueries({ queryKey: ['notifications'] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  var markAllReadMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/notifications/read-all', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed')); });
    },
    onSuccess: function() {
      toast.success('All marked as read');
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var deleteMutation = useMutation({
    mutationFn: function(id) {
      return fetch(API_BASE + '/notifications/' + id, {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed')); });
    },
    onSuccess: function() { queryClient.invalidateQueries({ queryKey: ['notifications'] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  var unreadCount = notifications.filter(function(n) { return !n.is_read; }).length;

  var pushSupportedState = useState(false);
  var pushSupported = pushSupportedState[0];
  var setPushSupported = pushSupportedState[1];
  var pushSubState = useState(false);
  var pushSubscribed = pushSubState[0];
  var setPushSubscribed = pushSubState[1];
  var pushPermState = useState('default');
  var pushPerm = pushPermState[0];
  var setPushPerm = pushPermState[1];
  var pushLoadingState = useState(false);
  var pushLoading = pushLoadingState[0];
  var setPushLoading = pushLoadingState[1];

  useEffect(function() {
    if (!isPushSupported()) return;
    setPushSupported(true);
    setPushPerm(getPermissionState());
    isSubscribed().then(function(sub) { setPushSubscribed(!!sub); });
  }, []);

  function handleEnablePush() {
    if (pushLoading) return;
    setPushLoading(true);
    subscribeToPush().then(function() {
      setPushSubscribed(true);
      setPushPerm('granted');
      toast.success('Push notifications enabled');
    }).catch(function(err) {
      toast.error(err && err.message ? err.message : 'Could not enable push notifications');
    }).finally(function() {
      setPushLoading(false);
    });
  }

  function handleDisablePush() {
    if (pushLoading) return;
    setPushLoading(true);
    unsubscribeFromPush().then(function() {
      setPushSubscribed(false);
      toast.success('Push notifications disabled');
    }).catch(function() {
      toast.error('Could not disable push notifications');
    }).finally(function() {
      setPushLoading(false);
    });
  }

  var handleNotifClick = function(notif) {
    if (!notif.is_read) markReadMutation.mutate(notif.id);
    if (notif.link) navigate(notif.link);
  };

  return (
    <PullToRefresh onRefresh={async function() { await queryClient.invalidateQueries({ queryKey: ['notifications'] }); }}>
    <div className="min-h-screen pb-8" style={{ background: '#03030A', ...T }}>

      {/* ── sticky header ── */}
      <div className="sticky top-0 z-20 px-4 py-3 flex items-center justify-between"
        style={{ background: 'rgba(7,7,15,0.97)', borderBottom: '1px solid rgba(255,184,0,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5" style={{ color: GOLD }} />
          <h1 className="font-black text-lg text-white leading-none" style={T}>Notifications</h1>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full font-black text-[11px]"
              style={{ background: PINK, color: '#fff', ...T }}>{unreadCount}</span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={function() { markAllReadMutation.mutate(); }}
            disabled={markAllReadMutation.isPending}
            className="font-black text-[10px] uppercase transition-opacity hover:opacity-80"
            style={{ color: GOLD, ...T }}>
            {markAllReadMutation.isPending ? 'Marking…' : 'Mark all read'}
          </button>
        )}
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-4">

        {/* ── push opt-in banner ── */}
        {pushSupported && pushPerm !== 'denied' && (
          <div style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 12, background: pushSubscribed ? 'rgba(0,255,136,0.05)' : 'rgba(255,184,0,0.07)', border: '1px solid ' + (pushSubscribed ? 'rgba(0,255,136,0.2)' : 'rgba(255,184,0,0.2)'), display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: pushSubscribed ? 'rgba(0,255,136,0.12)' : 'rgba(255,184,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {pushSubscribed ? <Bell style={{ width: 16, height: 16, color: '#00FF88' }} /> : <BellOff style={{ width: 16, height: 16, color: GOLD }} />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: pushSubscribed ? '#00FF88' : GOLD, ...T, letterSpacing: '0.05em' }}>{pushSubscribed ? 'Push Notifications On' : 'Enable Push Notifications'}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', ...T }}>{pushSubscribed ? 'You\'ll get alerts when creators go live.' : 'Get notified when your favorite creators go live.'}</div>
            </div>
            <button
              onClick={pushSubscribed ? handleDisablePush : handleEnablePush}
              disabled={pushLoading}
              style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid ' + (pushSubscribed ? 'rgba(0,255,136,0.3)' : 'rgba(255,184,0,0.3)'), background: 'transparent', color: pushSubscribed ? '#00FF88' : GOLD, fontSize: 12, fontWeight: 700, cursor: pushLoading ? 'default' : 'pointer', ...T, letterSpacing: '0.05em', opacity: pushLoading ? 0.5 : 1, whiteSpace: 'nowrap' }}
            >{pushLoading ? '…' : pushSubscribed ? 'Turn Off' : 'Enable'}</button>
          </div>
        )}

        {/* ── empty state ── */}
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mb-2"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <Bell className="w-10 h-10" style={{ color: 'rgba(255,255,255,0.12)' }} />
            </div>
            <p className="font-black text-base uppercase" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
              No notifications yet
            </p>
            <p className="text-sm max-w-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.25)' }}>
              Activity from tips, invites, and challenges will appear here
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map(function(notif) {
              var cfg  = TYPE_CONFIG[notif.type] || { icon: Bell, color: GOLD };
              var Icon = cfg.icon;
              return (
                <div
                  key={notif.id}
                  className="rounded-2xl flex items-start gap-3 p-4 transition-all cursor-pointer hover:brightness-110"
                  style={{
                    background: notif.is_read ? 'rgba(7,7,15,0.6)' : 'rgba(7,7,15,0.95)',
                    border: '1px solid ' + (notif.is_read ? 'rgba(255,255,255,0.06)' : cfg.color+'35'),
                  }}
                  onClick={function() { handleNotifClick(notif); }}
                >
                  {/* ── left: colored icon circle (40px) ── */}
                  <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: cfg.color+'20', border: '1px solid '+cfg.color+'40' }}>
                    <Icon className="w-5 h-5" style={{ color: cfg.color }} />
                  </div>

                  {/* ── center ── */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-black text-sm text-white leading-snug mb-0.5" style={T}>
                      {notif.title}
                    </h3>
                    <p className="text-[12px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.45)' }}>
                      {notif.message}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.25)', ...T }}>
                        {format(new Date(notif.created_date), 'PPp')}
                      </span>
                      {notif.link && (
                        <span
                          className="text-[10px] font-black cursor-pointer hover:underline"
                          style={{ color: GOLD, ...T }}
                          onClick={function(e) { e.stopPropagation(); navigate(notif.link); }}>
                          View →
                        </span>
                      )}
                    </div>
                  </div>

                  {/* ── right: unread dot (PINK, 8px) + delete + mark-read ── */}
                  <div className="flex flex-col items-center gap-2 shrink-0">
                    {!notif.is_read && (
                      <span className="w-2 h-2 rounded-full" style={{ background: PINK }} />
                    )}
                    <button
                      onClick={function(e) { e.stopPropagation(); deleteMutation.mutate(notif.id); }}
                      className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:brightness-125"
                      style={{ background: 'rgba(255,32,64,0.15)', color: 'rgba(255,140,0,0.8)', border: '1px solid rgba(255,32,64,0.3)' }}
                      title="Delete notification">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    {!notif.is_read && (
                      <button
                        onClick={function(e) { e.stopPropagation(); markReadMutation.mutate(notif.id); }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:brightness-125"
                        style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)' }}
                        title="Mark as read">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── New Episodes & Studios ── */}
        <div style={{ marginTop: 16, borderRadius: 14, border: '1px solid rgba(123,45,139,0.25)', background: 'rgba(7,7,15,0.9)', overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px 4px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Clapperboard className="w-4 h-4" style={{ color: '#B066CC' }} />
              <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.8)' }}>New Episodes &amp; Studios</p>
            </div>
            {[
              { emoji: '🎬', title: 'Shadow Reign — Ep 5 Out Now', sub: 'New episode dropped · watch before it trends', color: '#7B2D8B', page: 'EpisodeSeries' },
              { emoji: '🎵', title: 'AI Music Live Tonight', sub: 'Catch the live beat session at 8 PM', color: '#C9A84C', page: 'AIMusic' },
              { emoji: '🎙', title: 'Street Code Podcast Live', sub: 'Live recording session starting soon', color: '#00A8E8', page: 'PodcastStudio' },
            ].map(function(item) {
              return (
                <Link key={item.page + item.title} to={createPageUrl(item.page)} style={{ textDecoration: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer' }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: item.color + '18', border: '1px solid ' + item.color + '30', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>{item.emoji}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#fff', lineHeight: 1.2 }}>{item.title}</p>
                      <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>{item.sub}</p>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: item.color, flexShrink: 0 }}>View →</span>
                  </div>
                </Link>
              );
            })}
            <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 6px' }}>
                <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.5)' }}>🎥 Start your own series</p>
                <span style={{ fontSize: 10, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#B066CC' }}>Creator Studio →</span>
              </div>
            </Link>
          </div>
        </div>

        {(user && user.id) && (
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
            <LeaderboardPanel roomId={activeRoomId} />
            <MilestoneAlerts creatorId={user.id} />
            <AnnouncementFeed communityId={userCommunityId} />
            <PointsNotification userId={user.id} />
            <EngagementBadgesDisplay roomId={activeRoomId} userId={user.id} creatorId={(user && user.id)} />
            <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
          </div>
        )}
      </div>
      <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
        <OnlineUsersGrid compact maxVisible={10} />
        <ContentRecommendations />
        <CollaborationMatcher />
        <ChallengeLeaderboard challengeId={null} />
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
    </PullToRefresh>
  );
}