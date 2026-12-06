import React, { useState } from 'react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Radio, Users, CheckCircle, Share2, Bell, Play, Clock,
  Twitter, Instagram, Youtube, ExternalLink, Calendar, Crown
} from 'lucide-react';
import SubscriberTierView from '../components/subscriptions/SubscriberTierView';
import TierSubscribeCard from '../components/subscriptions/TierSubscribeCard';
import TierBadge from '../components/subscriptions/TierBadge';
import StripeSubscribeButton from '../components/monetization/StripeSubscribeButton';
import VideoLibrary from '../components/vod/VideoLibrary';
import RewardShop from '../components/loyalty/RewardShop';
import FollowButton from '../components/shared/FollowButton';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { isSafeUrl } from '@/lib/security';
import ShareModal from '../components/live/ShareModal';
import PaywallGate from '../components/live/PaywallGate';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}
var BG = '#0d0618';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var TABS = ['live', 'videos', 'schedule', 'memberships', 'about'];

export default function CreatorChannel() {
  var [activeTab, setActiveTab] = useState('live');
  var urlParams = new URLSearchParams(window.location.search);
  var userId = urlParams.get('id');
  var qc = useQueryClient();

  var { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (currentUser && currentUser.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(currentUser && currentUser.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var roomId = activeRoomId;

  var { data: profile, isLoading } = useQuery({
    queryKey: ['creator-profile', userId],
    queryFn: function() {
      return fetch(API_BASE + '/profile/' + encodeURIComponent(userId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!userId,
  });

  var { data: rooms = [] } = useQuery({
    queryKey: ['creator-rooms', userId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!userId,
  });

  var { data: recordings = [] } = useQuery({
    queryKey: ['creator-recordings', userId],
    queryFn: function() {
      return fetch(API_BASE + '/vod/public?limit=20', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.vods ? d.vods : []); });
    },
    enabled: !!userId,
  });

  var liveRoom = rooms.find(function(r) { return r.status === 'live'; });
  var pastRooms = rooms.filter(function(r) { return r.status === 'ended'; });
  var scheduledRooms = rooms.filter(function(r) { return r.status === 'scheduled'; });
  var socialIcons = { twitter: Twitter, instagram: Instagram, youtube: Youtube };

  var notifyMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ creator_id: userId }),
      }).then(function(r) { return r.ok ? r.json() : { id: null }; });
    },
    onError: function() { return toast.error('Failed to set reminder. Please try again.'); },
    onSuccess: function() {
      toast.success('Reminder set!');
    },
  });

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <div className="w-12 h-12 rounded-full animate-spin" style={{ border: `3px solid ${GOLD}`, borderTopColor: 'transparent' }} />
    </div>
  );

  var displayName = (profile && profile.display_name) || 'Creator';
  var bio = (profile && profile.bio) || 'Welcome to my channel!';
  var category = (profile && profile.category) || 'other';
  var bannerUrl = (profile && profile.banner_url) || null;

  return (
    <div className="min-h-screen text-white" style={{ background: BG }}>
      {/* Hero Banner */}
      <div className="relative h-56 md:h-72 overflow-hidden" style={{ background: `linear-gradient(135deg, ${CRIMSON}44 0%, #080B18 100%)` }}>
        {bannerUrl && <img src={bannerUrl} alt="banner" className="w-full h-full object-cover absolute inset-0" />}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, transparent 40%, rgba(8,11,24,0.95) 100%)' }} />
        {liveRoom && (
          <div className="absolute top-4 right-4">
            <span className="px-3 py-1.5 rounded-full text-xs font-black animate-pulse flex items-center gap-1.5"
              style={{ background: 'rgba(192,57,43,0.85)', color: '#fff', ...T }}>
              <div className="w-2 h-2 rounded-full bg-white" /> LIVE NOW
            </span>
          </div>
        )}
      </div>

      {/* Profile Header */}
      <div className="max-w-5xl mx-auto px-4 md:px-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-end gap-4 -mt-16 mb-6 relative z-10">
          {/* OCT avatar */}
          <div className="relative shrink-0" style={{ width: 112, height: 112 }}>
            <div className="absolute inset-0" style={{ clipPath: OCT, background: GOLD }} />
            <div className="absolute inset-[3px] flex items-center justify-center overflow-hidden"
              style={{ clipPath: OCT, background: `linear-gradient(145deg, ${CRIMSON}99, #080B18)` }}>
              {(profile && profile.avatar_url)
                ? <img src={profile.avatar_url} className="w-full h-full object-cover" alt={displayName} />
                : <span className="text-3xl font-black" style={{ color: GOLD, ...T }}>{displayName.charAt(0)}</span>
              }
            </div>
          </div>

          <div className="flex-1 min-w-0 pb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-white" style={T}>{displayName}</h1>
              {(profile && profile.is_verified) && <CheckCircle className="w-5 h-5" style={{ color: '#4A8A7A' }} />}
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase capitalize"
                style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, ...T }}>
                {category}
              </span>
            </div>
            <div className="flex items-center gap-4 mt-1 text-sm" style={{ color: 'rgba(255,255,255,0.45)' }}>
              <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {((profile && profile.subscriber_count) || 0).toLocaleString()} subscribers</span>
              <span>{((profile && profile.follower_count) || 0).toLocaleString()} followers</span>
              <span>{Math.round((profile && profile.total_hours_streamed) || 0)}h streamed</span>
            </div>
          </div>

          <div className="flex items-center gap-2 pb-2">
            {liveRoom ? (
              <Link to={createPageUrl('LiveRoom') + `?id=${liveRoom.id}`}>
                <button className="flex items-center gap-2 px-4 py-2 rounded-xl font-black uppercase text-xs"
                  style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.4)', color: '#C0392B', cursor: 'pointer', ...T }}>
                  <Radio className="w-4 h-4" /> Watch Now
                </button>
              </Link>
            ) : (
              <button onClick={function() { return notifyMutation.mutate(); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl font-black uppercase text-xs"
                style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, cursor: 'pointer', ...T }}>
                <Bell className="w-4 h-4" /> Notify Me
              </button>
            )}
            <FollowButton targetUserId={userId} targetUserName={displayName} size="sm" />
            <button className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bio + Socials */}
        <div className="mb-5 flex flex-col sm:flex-row gap-4 items-start">
          <p className="text-sm flex-1 max-w-2xl" style={{ color: 'rgba(255,255,255,0.6)' }}>{bio}</p>
          <div className="flex items-center gap-2 shrink-0">
            {(profile && profile.social_links) && Object.entries(profile.social_links).map(function([platform, url]) {
              var Icon = socialIcons[platform];
              var safeHref = isSafeUrl(url) ? url : undefined;
              return safeHref ? (
                <a key={platform} href={safeHref} target="_blank" rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-all"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
                  {Icon ? <Icon className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                </a>
              ) : null;
            })}
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex border-b mb-6" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(tab) { return (
            <button key={tab} onClick={function() { return setActiveTab(tab); }}
              className="flex-1 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all capitalize flex items-center justify-center gap-1"
              style={{ ...T, color: activeTab === tab ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === tab ? GOLD : 'transparent', background: activeTab === tab ? 'rgba(212,175,55,0.05)' : 'transparent' }}>
              {tab === 'memberships' && <Crown className="w-3 h-3" />}{tab}
            </button>
          ); })}
        </div>

        {/* Live */}
        {activeTab === 'live' && (
          <div className="pb-16">
            {liveRoom ? (
              <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.15)' }}>
                <div className="relative h-48 flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${CRIMSON}44, #080B18)` }}>
                  <div className="text-center">
                    <div className="flex items-center gap-2 justify-center mb-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-[#C0392B] animate-pulse" />
                      <span className="font-black text-sm uppercase" style={{ color: '#C0392B', ...T }}>LIVE NOW</span>
                    </div>
                    <h3 className="text-xl font-black text-white" style={T}>{liveRoom.title}</h3>
                    <p className="text-sm mt-1" style={{ color: 'rgba(255,255,255,0.45)' }}>{liveRoom.viewer_count || 0} viewers watching</p>
                  </div>
                </div>
                <div className="p-4">
                  <Link to={createPageUrl('LiveRoom') + `?id=${liveRoom.id}`}>
                    <button className="w-full py-3 rounded-xl font-black uppercase text-sm flex items-center justify-center gap-2"
                      style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.4)', color: '#C0392B', cursor: 'pointer', ...T }}>
                      <Play className="w-4 h-4" /> Join Stream
                    </button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.25)' }}>
                <Radio className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Not currently live</p>
                {scheduledRooms.length > 0 && (
                  <p className="text-sm mt-2">Next stream: <strong style={{ color: GOLD }}>{scheduledRooms[0] && scheduledRooms[0].title}</strong></p>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'videos' && <div className="pb-16"><VideoLibrary creatorId={userId} /></div>}

        {/* Schedule */}
        {activeTab === 'schedule' && (
          <div className="pb-16 space-y-3">
            {((profile && profile.stream_schedule) || []).map(function(item, i) { return (
              <div key={i} className="flex items-center gap-4 p-4 rounded-2xl" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
                <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.2)' }}>
                  <Calendar className="w-5 h-5" style={{ color: GOLD }} />
                </div>
                <div className="flex-1">
                  <p className="font-black text-sm text-white" style={T}>{item.title || 'Weekly Stream'}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{item.day} · {item.time}</p>
                </div>
                <button onClick={function() { return notifyMutation.mutate(); }} className="px-3 py-1.5 rounded-xl font-black uppercase text-[10px] flex items-center gap-1"
                  style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, cursor: 'pointer', ...T }}>
                  <Bell className="w-3 h-3" /> Remind
                </button>
              </div>
            ); })}
            {scheduledRooms.map(function(r) { return (
              <div key={r.id} className="flex items-center gap-4 p-4 rounded-2xl" style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
                <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(74,138,122,0.1)', border: '1px solid rgba(74,138,122,0.2)' }}>
                  <Clock className="w-5 h-5" style={{ color: '#4A8A7A' }} />
                </div>
                <div className="flex-1">
                  <p className="font-black text-sm text-white" style={T}>{r.title}</p>
                  <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{r.scheduled_start ? new Date(r.scheduled_start).toLocaleString() : 'Scheduled'}</p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black uppercase" style={{ background: 'rgba(74,138,122,0.1)', border: '1px solid rgba(74,138,122,0.2)', color: '#4A8A7A', ...T }}>Upcoming</span>
              </div>
            ); })}
            {!((profile && profile.stream_schedule && profile.stream_schedule.length)) && !scheduledRooms.length && (
              <p className="text-center py-12" style={{ color: 'rgba(255,255,255,0.25)' }}>No upcoming streams scheduled</p>
            )}
          </div>
        )}

        {/* Memberships */}
        {activeTab === 'memberships' && (
          <div className="pb-16 space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <Crown className="w-5 h-5" style={{ color: GOLD }} />
              <h3 className="text-lg font-black text-white" style={T}>Support {displayName}</h3>
            </div>
            <div className="rounded-2xl p-4" style={{ background: 'rgba(8,11,24,0.5)' }}>
              <SubscriberTierView creatorId={userId} userId={(currentUser && currentUser.id)} />
            </div>
            <TierSubscribeCard
              tier={null}
              currentSub={null}
              userId={(currentUser && currentUser.id)}
              creatorId={userId}
              isHighlighted={false}
            />
            {(currentUser && currentUser.id) && (
              <StripeSubscribeButton creatorId={userId} creatorName={displayName} currentUserId={currentUser.id} />
            )}
            <TierBadge tier="bronze" size="sm" showName />
            {(currentUser && currentUser.id) && (
              <RewardShop creatorId={userId} roomId={activeRoomId} currentUser={currentUser} />
            )}
          </div>
        )}

        {/* About */}
        {activeTab === 'about' && (
          <div className="pb-16 space-y-4">
            <div className="rounded-2xl p-6 space-y-4" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.12)' }}>
              <div>
                <p className="text-xs font-black uppercase mb-2" style={{ color: GOLD, ...T }}>About</p>
                <p className="text-sm" style={{ color: 'rgba(255,255,255,0.65)' }}>{bio}</p>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <div>
                  <p className="text-[10px] uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.3)' }}>Category</p>
                  <p className="text-sm font-black capitalize text-white mt-1" style={T}>{category}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.3)' }}>Total Hours</p>
                  <p className="text-sm font-black text-white mt-1" style={{ fontFamily: 'Orbitron, monospace' }}>{Math.round((profile && profile.total_hours_streamed) || 0)}h</p>
                </div>
              </div>
            </div>

            {/* Studios */}
            <div className="rounded-2xl p-4" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(123,45,139,0.25)' }}>
              <p className="text-[10px] font-black uppercase mb-3" style={{ color: 'rgba(176,102,204,0.7)', ...T }}>🎬 Content Studios</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                {[
                  { emoji: '🎬', label: 'Micro Drama', color: '#7B2D8B', page: 'EpisodeCreatorStudio' },
                  { emoji: '🎵', label: 'AI Music', color: '#C9A84C', page: 'AIMusic' },
                  { emoji: '🎙', label: 'Podcast', color: '#00A8E8', page: 'PodcastStudio' },
                ].map(function(s) {
                  return (
                    <Link key={s.page} to={createPageUrl(s.page)} style={{ textDecoration: 'none' }}>
                      <div style={{ borderRadius: 10, padding: '10px 8px', background: s.color + '0f', border: '1px solid ' + s.color + '28', textAlign: 'center', cursor: 'pointer' }}>
                        <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                        <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: '#fff' }}>{s.label}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div style={{ padding: '0 16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <PaywallGate isHost={true} streamTitle="" onUnlock={function() {}} isUnlocked={true} />
          <ShareModal isOpen={false} onClose={function() {}} url={window.location.href} title="Creator Channel" />
          <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <OnlineUsersGrid compact maxVisible={10} />

            <ContentRecommendations />
            <CollaborationMatcher />
            <ShareToSocial content={{ url: window.location.href, title: 'SeeWhy LIVE' }} />
          </div>
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="channel" viewerCount={0} />
      <MilestoneAlerts userId={(currentUser && currentUser.id)} roomId={null} />
      {(currentUser && currentUser.id) && <AlertConfig creatorId={currentUser.id} />}
      {(currentUser && currentUser.id) && <ShopDashboard creatorId={currentUser.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={currentUser || null} />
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