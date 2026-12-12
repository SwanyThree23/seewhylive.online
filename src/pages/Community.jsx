import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, MessageSquare, Plus, CheckCircle, Radio, Shield, Globe, UserCheck, UserPlus } from 'lucide-react';;;
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { toast } from 'sonner';
import DiscussionFeed from '@/components/community/DiscussionFeed';
import SpotlightSection from '@/components/community/SpotlightSection';
import SpotlightBanner from '../components/community/SpotlightBanner';
import ReferralProgram from '@/components/community/ReferralProgram';
import CreatePollModal from '../components/community/CreatePollModal';
import PollCard from '../components/community/PollCard';

import { base44 } from '@/api/base44Client';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CreatorBridge from '../components/social/CreatorBridge';
import OnlinePresence from '../components/shared/OnlinePresence';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import UnifiedChat from '../components/live/UnifiedChat';
import InteractivePollingSystem from '../components/live/InteractivePollingSystem';
import ShareModal from '../components/live/ShareModal';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ShareToSocial from '../components/social/ShareToSocial';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}
var G = '#FFB800';
var BG = '#03030A';
var CRIMSON = '#FF1564';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function CommunityPage() {
  var qc = useQueryClient();
  var communityIdParam = new URLSearchParams(window.location.search).get('id');

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });

  var { data: community, isLoading } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      if (communityIdParam) {
        return fetch(API_BASE + '/streams/' + encodeURIComponent(communityIdParam), { headers: { 'Authorization': 'Bearer ' + getToken() } })
          .then(function(r) { return r.ok ? r.json() : null; });
      }
      if (!(user && user.id)) return Promise.resolve(null);
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) { return Array.isArray(d) ? (d[0] || null) : (d && d.streams ? (d.streams[0] || null) : d); });
    },
    enabled: !!communityIdParam || !!(user && user.id),
  });

  var { data: membership } = useQuery({
    queryKey: ['my-membership', (community && community.id), (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/follows/my', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) { return Array.isArray(d) ? (d[0] || null) : d; });
    },
    enabled: !!(community && community.id) && !!(user && user.id),
  });

  var { data: memberCount = 0 } = useQuery({
    queryKey: ['community-member-count-page', (community && community.id)],
    queryFn: function() {
      return fetch(API_BASE + '/follows/followers', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d.length : 0; });
    },
    enabled: !!(community && community.id),
  });

  var { data: liveRooms = [] } = useQuery({
    queryKey: ['community-live-rooms', (community && community.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!(community && community.id),
    refetchInterval: 20000,
  });

  var joinMut = useMutation({
    mutationFn: function() {
      var creatorId = community && community.creator_id;
      if (!creatorId) return Promise.reject(new Error('No community creator'));
      return fetch(API_BASE + '/follows/' + creatorId, { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed to join')); });
    },
    // Optimistic: flip to "member" and bump the count before the server confirms
    onMutate: async function() {
      var membershipKey = ['my-membership', (community && community.id), (user && user.id)];
      var countKey = ['community-member-count-page', (community && community.id)];
      await qc.cancelQueries({ queryKey: membershipKey });
      await qc.cancelQueries({ queryKey: countKey });
      var prevMembership = qc.getQueryData(membershipKey);
      var prevCount = qc.getQueryData(countKey);
      qc.setQueryData(membershipKey, { id: '__optimistic__', community_id: (community && community.id), user_id: (user && user.id), role: 'member' });
      qc.setQueryData(countKey, function(n) { return (typeof n === 'number' ? n + 1 : 1); });
      return { prevMembership, prevCount, membershipKey, countKey };
    },
    onError: function(_err, _vars, ctx) {
      if ((ctx && ctx.prevMembership) !== undefined) qc.setQueryData(ctx.membershipKey, ctx.prevMembership);
      if ((ctx && ctx.prevCount) !== undefined) qc.setQueryData(ctx.countKey, ctx.prevCount);
      toast.error('Action failed.');
    },
    onSuccess: function() {
      toast.success('Joined ' + community.name + '!');
      qc.invalidateQueries({ queryKey: ['my-membership'] });
      qc.invalidateQueries({ queryKey: ['community-member-count-page'] });
      fetch(API_BASE + '/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ message: 'Joined ' + community.name }),
      }).catch(function() {});
    },
  });

  var leaveMut = useMutation({
    mutationFn: function() {
      var creatorId = community && community.creator_id;
      if (!creatorId) return Promise.reject(new Error('No community creator'));
      return fetch(API_BASE + '/follows/' + creatorId, { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed to leave')); });
    },
    onSuccess: function() { toast.success('Left community'); qc.invalidateQueries({ queryKey: ['my-membership'] }); qc.invalidateQueries({ queryKey: ['community-member-count-page'] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  var isMember = !!membership;
  var isAdmin = (membership && membership.role) === 'admin' || (membership && membership.role) === 'owner';
  var isOwner = (membership && membership.role) === 'owner' || (community && community.creator_id) === (user && user.id);

  var [showCreatePoll, setShowCreatePoll] = useState(false);
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var [activeTab, setActiveTab] = useState('feed');

  var TABS = [
    { id: 'feed',      label: 'Feed',      icon: MessageSquare },
    { id: 'spotlight', label: 'Spotlight', icon: Globe         },
    { id: 'rooms',     label: 'Live',      icon: Radio         },
  ];

  var { data: polls = [] } = useQuery({
    queryKey: ['community-polls', (community && community.id)],
    queryFn: function() { return base44.entities.Poll.filter({ community_id: community.id }); },
    enabled: !!(community && community.id),
    refetchInterval: 30000,
  });

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <div className="w-10 h-10 rounded-full animate-spin" style={{ border: '3px solid ' + G, borderTopColor: 'transparent' }} />
    </div>
  );

  if (!community) return (
    <div className="min-h-screen flex flex-col items-center justify-center text-center px-4" style={{ background: BG }}>
      <Users className="w-16 h-16 mb-4" style={{ color: 'rgba(255,255,255,0.08)' }} />
      <h2 className="text-2xl font-black text-white mb-2" style={T}>No Community Yet</h2>
      <p className="text-sm mb-6" style={{ color: 'rgba(255,255,255,0.4)' }}>
        {communityIdParam ? 'Community not found.' : "You haven't joined or created a community."}
      </p>
      <Link to={createPageUrl('CreateCommunity')}>
        <button className="flex items-center gap-2 px-6 py-3 rounded-xl font-black uppercase text-sm"
          style={{ background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + G + ')', color: '#000', border: 'none', cursor: 'pointer', fontFamily: T.fontFamily }}>
          <Plus className="w-4 h-4" /> Create Community
        </button>
      </Link>
    </div>
  );

  return (
    <div className="min-h-screen" style={{ background: BG }}>
      {/* Banner */}
      <div className="relative overflow-hidden" style={{ height: 160 }}>
        {community.banner_url
          ? <img src={community.banner_url} className="w-full h-full object-cover absolute inset-0" alt="" />
          : <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg, ' + CRIMSON + '44 0%, #03030A 60%)' }} />
        }
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, transparent 40%, rgba(7,7,15,0.95) 100%)' }} />
      </div>

      {/* Community identity */}
      <div className="max-w-7xl mx-auto px-4 md:px-6" style={{ marginTop: -48 }}>
        <div className="flex flex-col sm:flex-row items-start gap-4 mb-4">
          {/* Avatar */}
          <div className="w-20 h-20 rounded-2xl shrink-0 flex items-center justify-center font-black text-3xl"
            style={{ background: community.avatar_url ? undefined : 'linear-gradient(135deg, ' + CRIMSON + ', ' + G + ')', backgroundImage: community.avatar_url ? 'url(' + community.avatar_url + ')' : undefined, backgroundSize: 'cover', backgroundPosition: 'center', border: '3px solid rgba(255,184,0,0.3)', boxShadow: '0 4px 20px rgba(0,0,0,0.5)', color: '#fff', fontFamily: T.fontFamily }}>
            {!community.avatar_url && (community.name && community.name.charAt(0) || '?')}
          </div>

          <div className="flex-1 sm:pt-10 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-white" style={T}>{community.name}</h1>
              {community.is_verified && <CheckCircle className="w-5 h-5" style={{ color: G }} />}
              {community.category && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase"
                  style={{ fontFamily: T.fontFamily, background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.25)', color: G }}>
                  {community.category}
                </span>
              )}
              {liveRooms.length > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase animate-pulse"
                  style={{ fontFamily: T.fontFamily, background: 'rgba(255,32,64,0.15)', border: '1px solid rgba(255,32,64,0.4)', color: '#FF2040' }}>
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" /> LIVE
                </span>
              )}
            </div>
            {community.description && <p className="text-sm mt-1 max-w-xl" style={{ color: 'rgba(255,255,255,0.5)' }}>{community.description}</p>}
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <span className="text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>
                <strong style={{ color: G }}>{memberCount}</strong> members
              </span>
              {community.tags && community.tags.slice(0, 3).map(function(tag) { return (
                <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', fontFamily: T.fontFamily }}>{tag}</span>
              ); })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="sm:pt-10 flex gap-2 flex-wrap">
            {user && !isMember && (
              <button onClick={function() { joinMut.mutate(); }} disabled={joinMut.isPending}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black uppercase text-xs"
                style={{ fontFamily: T.fontFamily, background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + G + ')', color: '#000', border: 'none', cursor: 'pointer' }}>
                <UserPlus className="w-3.5 h-3.5" /> Join
              </button>
            )}
            {isMember && !isOwner && (
              <button onClick={function() { leaveMut.mutate(); }} disabled={leaveMut.isPending}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black uppercase text-xs"
                style={{ fontFamily: T.fontFamily, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
                <UserCheck className="w-3.5 h-3.5" /> Joined
              </button>
            )}
            {isMember && (
              <button onClick={function() { setShowCreatePoll(true); }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs"
                style={{ fontFamily: T.fontFamily, background: 'rgba(255,184,0,0.08)', border: '1px solid rgba(255,184,0,0.2)', color: G, cursor: 'pointer' }}>
                <Plus className="w-3.5 h-3.5" /> Poll
              </button>
            )}
            {(isAdmin || isOwner) && (
              <Link to={createPageUrl('CommunityAdmin') + '?id=' + community.id}>
                <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs"
                  style={{ fontFamily: T.fontFamily, background: 'rgba(255,184,0,0.08)', border: '1px solid rgba(255,184,0,0.2)', color: G, cursor: 'pointer' }}>
                  <Shield className="w-3.5 h-3.5" /> Admin
                </button>
              </Link>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b mb-6 overflow-x-auto scrollbar-hide" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(tab) {
            var Icon = tab.icon;
            var active = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={function() { setActiveTab(tab.id); }}
                className="flex items-center gap-1.5 px-4 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all shrink-0"
                style={{ fontFamily: T.fontFamily, color: active ? G : 'rgba(255,255,255,0.35)', borderBottomColor: active ? G : 'transparent', background: 'transparent' }}>
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.id === 'rooms' && liveRooms.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-black" style={{ background: 'rgba(255,32,64,0.2)', color: '#FF2040' }}>{liveRooms.length}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {activeTab === 'feed' && (
            <motion.div key="feed" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-16">
              <div className="md:col-span-2">
                <DiscussionFeed communityId={community.id} />
              </div>
              <div className="space-y-4">
                <ReferralProgram communityId={community.id} />
              </div>
            </motion.div>
          )}

          {activeTab === 'spotlight' && (
            <motion.div key="spotlight" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pb-16 space-y-6">
              <SpotlightBanner communityId={community.id} isAdmin={isAdmin || isOwner} />
              <SpotlightSection communityId={community.id} />
              <ReferralProgram communityId={community.id} />

              {/* Community Polls */}
              <div className="rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,184,0,0.12)' }}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-black uppercase" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
                    📊 Community Polls
                  </h3>
                  {(isAdmin || isOwner) && (
                    <button
                      onClick={function() { setShowCreatePoll(true); }}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-all"
                      style={{ background: 'rgba(255,184,0,0.12)', color: G, border: '1px solid rgba(255,184,0,0.25)' }}>
                      <Plus className="w-3 h-3" /> New Poll
                    </button>
                  )}
                </div>
                {polls.length === 0 ? (
                  <p className="text-xs text-center py-4" style={{ color: 'rgba(255,255,255,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    No active polls yet
                  </p>
                ) : (
                  <div className="space-y-3">
                    {polls.map(function(poll) { return (
                      <PollCard key={poll.id} poll={poll} />
                    ); })}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'rooms' && (
            <motion.div key="rooms" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pb-16">
              {liveRooms.length === 0 ? (
                <div className="text-center py-16">
                  <Radio className="w-14 h-14 mx-auto mb-3" style={{ color: 'rgba(255,255,255,0.08)' }} />
                  <p className="font-black text-sm uppercase" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: T.fontFamily }}>No live streams right now</p>
                  <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.15)' }}>Check back soon</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {liveRooms.map(function(room) { return (
                    <Link key={room.id} to={createPageUrl('RoomLobby') + '?id=' + room.id}>
                      <div className="p-4 rounded-2xl transition-all"
                        style={{ background: 'rgba(7,7,15,0.9)', border: '1px solid rgba(255,32,64,0.3)' }}
                        onMouseEnter={function(e) { e.currentTarget.style.borderColor = 'rgba(255,32,64,0.6)'; }}
                        onMouseLeave={function(e) { e.currentTarget.style.borderColor = 'rgba(255,32,64,0.3)'; }}>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                          <span className="text-[10px] font-black uppercase" style={{ color: '#FF2040', fontFamily: T.fontFamily }}>Live</span>
                        </div>
                        <p className="font-black text-sm text-white truncate" style={T}>{room.title}</p>
                        <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.35)' }}>
                          {room.viewer_count || 0} watching
                        </p>
                      </div>
                    </Link>
                  ); })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {(community && community.id) && (
        <CreatePollModal isOpen={showCreatePoll} onClose={function() { setShowCreatePoll(false); }} communityId={community.id} />
      )}

      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {(community && community.id) && <InteractivePollingSystem communityId={community.id} userId={(user && user.id)} isHost={isOwner} />}
        {(community && community.id) && <UnifiedChat roomId={community.id} currentUser={user} isHost={isOwner} />}
        <ShareModal isOpen={false} onClose={function() {}} url={window.location.href} title={(community && community.name) || 'Community'} />
        <OnlineUsersGrid compact maxVisible={10} />
        <ContentRecommendations />
        <CollaborationMatcher currentUserId={(user && user.id)} />
        <ShareToSocial content={{ url: window.location.href, title: (community && community.name) ? 'Join "' + community.name + '" community on SeeWhy LIVE!' : 'Join our community on SeeWhy LIVE!' }} />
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
      <SwanAIRecommendations roomId={null} currentLayout="community" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SpotlightBanner communityId={(community && community.id) || null} isAdmin={isAdmin} />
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
      <OnlinePresence userId={(user && user.id) || null} />

      <CreatePollModal
        isOpen={showCreatePoll}
        onClose={function() { setShowCreatePoll(false); }}
        communityId={(community && community.id)}
      />
    </div>
  );
}