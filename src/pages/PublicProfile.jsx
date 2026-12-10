import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle, Users, Radio, Video, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import VideoLibrary from '../components/vod/VideoLibrary';
import FollowButton from '../components/shared/FollowButton';
import PresenceDot from '../components/shared/PresenceDot';
import ShareButtons from '../components/shared/ShareButtons';
import SubscriberTierView from '../components/subscriptions/SubscriberTierView';
import TierBadge from '../components/subscriptions/TierBadge';
import StripeSubscribeButton from '../components/monetization/StripeSubscribeButton';
import TierSubscribeCard from '../components/subscriptions/TierSubscribeCard';
import OnlinePresenceDot from '../components/shared/OnlinePresence';
import DiscussionFeed from '../components/community/DiscussionFeed';
import SubscriptionCard from '../components/monetization/SubscriptionCard';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import CreatorProfileSetup from '../components/profile/CreatorProfileSetup';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function PublicProfile() {
  var [showCreatorSetup, setShowCreatorSetup] = useState(false);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var urlParams = new URLSearchParams(window.location.search);
  var userId = urlParams.get('id');

  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var { data: profile, isLoading } = useQuery({
    queryKey: ['public-profile', userId],
    queryFn: function() {
      return fetch(API_BASE + '/profile/' + encodeURIComponent(userId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!userId,
  });

  var { data: rooms = [] } = useQuery({
    queryKey: ['public-rooms', userId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!userId,
  });

  var { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (currentUser && currentUser.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(currentUser && currentUser.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <div className="w-10 h-10 rounded-full animate-spin" style={{ border: `3px solid ${GOLD}`, borderTopColor: 'transparent' }} />
    </div>
  );

  if (!profile) return (
    <div className="min-h-screen flex items-center justify-center text-center px-4" style={{ background: BG }}>
      <div>
        <Users className="w-12 h-12 mx-auto mb-3" style={{ color: 'rgba(255,255,255,0.15)' }} />
        <p className="text-lg font-black" style={{ color: 'rgba(255,255,255,0.5)', ...T }}>Profile not found</p>
        <p className="text-sm mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>This user hasn't set up a profile yet.</p>
        <Link to="/">
          <button className="mt-4 px-5 py-2 rounded-xl font-black uppercase text-xs" style={{ background: CRIMSON, color: GOLD, border: `1px solid rgba(212,175,55,0.3)`, ...T }}>
            Go Home
          </button>
        </Link>
      </div>
    </div>
  );

  var liveRoom = rooms.find(function(r) { return r.status === 'live'; });

  return (
    <div className="min-h-screen" style={{ background: BG }}>
      {/* Banner */}
      <div className="relative h-48 overflow-hidden" style={{ background: `linear-gradient(135deg, ${CRIMSON}44 0%, #080B18 60%, #080B18 100%)` }}>
        {profile.banner_url && (
          <img src={profile.banner_url} className="w-full h-full object-cover absolute inset-0" alt="banner" />
        )}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, transparent 40%, rgba(8,11,24,0.9) 100%)' }} />
        {/* Gold shimmer border */}
        <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${GOLD}44, transparent)` }} />
      </div>

      <div className="max-w-4xl mx-auto px-4 pb-16" style={{ marginTop: -60 }}>
        {/* Profile header */}
        <div className="flex flex-col sm:flex-row items-start gap-4 mb-6">
          {/* OCT Avatar */}
          <div className="relative shrink-0" style={{ width: 96, height: 96 }}>
            <div className="absolute inset-0" style={{ clipPath: OCT, background: GOLD }} />
            <div className="absolute inset-[3px] flex items-center justify-center" style={{ clipPath: OCT, background: `linear-gradient(145deg, ${CRIMSON}99, #080B18)` }}>
              {profile.avatar_url
                ? <img src={profile.avatar_url} className="w-full h-full object-cover" alt={profile.display_name} style={{ clipPath: OCT }} />
                : <span className="text-3xl font-black" style={{ color: GOLD, ...T }}>{profile.display_name && profile.display_name.charAt(0)}</span>
              }
            </div>
          </div>

          <div className="flex-1 pt-2 sm:pt-10">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black flex items-center gap-2" style={{ color: '#fff', ...T }}>
                {profile.display_name}
                <PresenceDot userId={userId} size="md" />
                <OnlinePresenceDot isOnline={true} size="sm" />
              </h1>
              {profile.is_verified && <CheckCircle className="w-5 h-5" style={{ color: '#D4AF37' }} />}
              {profile.category && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase" style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, ...T }}>
                  {profile.category}
                </span>
              )}
              {liveRoom && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase animate-pulse" style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.4)', color: '#C0392B', ...T }}>
                  🔴 LIVE
                </span>
              )}
            </div>
            {profile.bio && <p className="text-sm mt-1 max-w-lg" style={{ color: 'rgba(255,255,255,0.5)' }}>{profile.bio}</p>}
            <div className="flex gap-4 mt-2 text-sm">
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>
                <strong style={{ color: GOLD }}>{profile.subscriber_count || 0}</strong> subscribers
              </span>
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>
                <strong style={{ color: GOLD }}>{profile.follower_count || 0}</strong> followers
              </span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="sm:pt-10 flex gap-2 flex-wrap">
            {liveRoom && (
              <Link to={createPageUrl('RoomLobby') + `?id=${liveRoom.id}`}>
                <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs" style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.4)', color: '#C0392B', ...T }}>
                  <Radio className="w-3.5 h-3.5" /> Watch Live
                </button>
              </Link>
            )}
            <FollowButton targetUserId={userId} targetUserName={profile.display_name} />
            <ShareButtons url={window.location.href} title={`Check out ${profile.display_name} on SeeWhy LIVE`} />
            <Link to={createPageUrl('CreatorChannel') + `?id=${userId}`}>
              <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs" style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, ...T }}>
                <ExternalLink className="w-3.5 h-3.5" /> Full Channel
              </button>
            </Link>
          </div>
        </div>

        {/* Subscription Tiers */}
        {userId && (
          <div className="mb-6">
            <SubscriberTierView creatorId={userId} userId={(currentUser && currentUser.id)} />
            <div className="mt-3 flex items-center gap-3 flex-wrap">
              <TierBadge tier={null} size="sm" showName />
              {(currentUser && currentUser.id) && userId !== currentUser.id && (
                <StripeSubscribeButton creatorId={userId} creatorName={(profile && profile.display_name) || ''} currentUserId={currentUser.id} />
              )}
            </div>
            {(currentUser && currentUser.id) && userId !== currentUser.id && (
              <div className="mt-3">
                <TierSubscribeCard tier={null} currentSub={null} userId={currentUser.id} creatorId={userId} isHighlighted={false} />
              </div>
            )}
          </div>
        )}

        {/* Recent Rooms */}
        {rooms.length > 0 && (
          <div className="rounded-2xl mb-6 p-4" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <p className="text-xs font-black uppercase mb-3 flex items-center gap-2" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
              <Video className="w-4 h-4" /> Recent Streams
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {rooms.slice(0, 6).map(function(r) { return (
                <Link key={r.id} to={createPageUrl('RoomLobby') + '?id=' + r.id}>
                  <div className="rounded-xl p-3 transition-all" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
                    onMouseEnter={function(e) { e.currentTarget.style.borderColor = 'rgba(212,175,55,0.2)'; }}
                    onMouseLeave={function(e) { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)'; }}>
                    <p className="text-xs font-black truncate" style={{ color: '#fff', ...T }}>{r.title}</p>
                    <p className="text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>{r.viewer_count || 0} viewers</p>
                  </div>
                </Link>
              ); })}
            </div>
          </div>
        )}

        {/* VOD Library */}
        <VideoLibrary creatorId={userId} />

        {/* Subscription option */}
        {userId && (currentUser && currentUser.id) && userId !== currentUser.id && (
          <div className="mt-6">
            <SubscriptionCard
              tier={null}
              price={4.99}
              benefits={[]}
              communityId={userCommunityId}
              creatorId={userId}
              isSubscribed={false}
            />
          </div>
        )}

        {/* Community discussion */}
        {userId && (
          <div className="mt-6">
            <DiscussionFeed communityId={userId} />
          </div>
        )}

        <div className="mt-6 flex flex-col gap-4">
          <OnlineUsersGrid compact maxVisible={8} />
          <ContentRecommendations />
          <CollaborationMatcher />
          <ShareToSocial content={{ url: window.location.href, title: 'Check out this creator on SeeWhy LIVE!' }} />
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="profile" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <CreatorProfileSetup user={user} isOpen={showCreatorSetup} onClose={function() { setShowCreatorSetup(false); }} />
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