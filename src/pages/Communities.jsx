import React, { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, TrendingUp, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import CommunityCard from '../components/communities/CommunityCard';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import SpotlightBanner from '../components/community/SpotlightBanner';
import DiscussionFeed from '../components/community/DiscussionFeed';
import PollCard from '../components/community/PollCard';
import RaidPanelButton from '../components/live/RaidPanel';
import AnnouncementPanel from '../components/community/AnnouncementPanel';
import SpotlightSection from '../components/community/SpotlightSection';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

function usePullToRefresh(onRefresh) {
  var [pullY, setPullY] = useState(0);
  var [refreshing, setRefreshing] = useState(false);
  var startY = useRef(0);
  var THRESHOLD = 65;
  function onTouchStart(e) {
    if (window.scrollY > 0) return;
    startY.current = e.touches[0].clientY;
  }
  function onTouchMove(e) {
    if (window.scrollY > 0) return;
    var dy = e.touches[0].clientY - startY.current;
    if (dy > 0) { e.preventDefault(); setPullY(Math.min(dy * 0.45, THRESHOLD + 20)); }
  }
  async function onTouchEnd() {
    if (pullY >= THRESHOLD && !refreshing) {
      setRefreshing(true); setPullY(THRESHOLD);
      await onRefresh();
      setRefreshing(false);
    }
    setPullY(0);
  }
  return { pullY, refreshing, onTouchStart, onTouchMove, onTouchEnd };
}


var GOLD    = '#FFB800';
var CRIMSON = '#FF1564';
var OCT     = 'polygon(25% 0%,75% 0%,100% 25%,100% 75%,75% 100%,25% 100%,0% 75%,0% 25%)';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var CATEGORIES = ['all','music','gaming','tech','education','business','entertainment','sports','lifestyle'];

export default function CommunitiesPage() {
  var [searchQuery, setSearchQuery]           = useState('');
  var [selectedCategory, setSelectedCategory] = useState('all');
  var [activeTab, setActiveTab]               = useState('discover');
  var queryClient = useQueryClient();
  var { pullY, refreshing, onTouchStart, onTouchMove, onTouchEnd } = usePullToRefresh(
    async function() { await queryClient.invalidateQueries(); }
  );

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });

  var { data: allCommunities = [], isLoading } = useQuery({
    queryKey: ['communities', selectedCategory],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
  });

  var { data: myMemberships = [] } = useQuery({
    queryKey: ['myMemberships'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!user,
  });

  var joinCommunityMutation = useMutation({
    mutationFn: async function(communityId) {
      var existing = myMemberships.find(function(m) { return m.community_id === communityId; });
      if (existing) { toast.info('Already a member'); return; }
      await fetch(API_BASE + '/streams/' + encodeURIComponent(communityId) + '/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ user_id: (user && user.id), display_name: (user && (user.full_name || user.email)) || '', role: 'viewer' }),
      }).then(function(r) { return r.ok ? r.json() : {}; }).catch(function() {});
    },
    onMutate: async function(communityId) {
      await queryClient.cancelQueries({ queryKey: ['myMemberships'] });
      await queryClient.cancelQueries({ queryKey: ['communities', selectedCategory] });
      var prevMemberships = queryClient.getQueryData(['myMemberships']);
      var prevCommunities = queryClient.getQueryData(['communities', selectedCategory]);
      queryClient.setQueryData(['myMemberships'], function(old) {
        if (old === undefined) old = [];
        return old.concat([{ community_id: communityId, user_id: (user && user.id), role: 'member', joined_at: new Date().toISOString() }]);
      });
      queryClient.setQueryData(['communities', selectedCategory], function(old) {
        if (old === undefined) old = [];
        return old.map(function(c) { return c.id === communityId ? { ...c, member_count: (c.member_count || 0) + 1 } : c; });
      });
      return { prevMemberships, prevCommunities };
    },
    onError: function(_err, _communityId, ctx) {
      if ((ctx && ctx.prevMemberships)) queryClient.setQueryData(['myMemberships'], ctx.prevMemberships);
      if ((ctx && ctx.prevCommunities)) queryClient.setQueryData(['communities', selectedCategory], ctx.prevCommunities);
      toast.error('Failed to join community');
    },
    onSuccess: function(_data, communityId) {
      queryClient.invalidateQueries({ queryKey: ['myMemberships'] });
      queryClient.invalidateQueries({ queryKey: ['communities'] });
      toast.success('Joined community!');
      if ((user && user.id)) {
        var community = allCommunities.find(function(c) { return c.id === communityId; });
        fetch(API_BASE + '/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ message: 'Joined community: ' + ((community && community.name) || communityId) }),
        }).catch(function() {});
      }
    },
  });

  var q        = searchQuery.toLowerCase();
  var filtered = allCommunities.filter(function(c) {
    return !q || (c.name && c.name.toLowerCase().includes(q)) || (c.description && c.description.toLowerCase().includes(q));
  });
  var trending = filtered.slice(0, 12);
  var mine     = filtered.filter(function(c) { return myMemberships.some(function(m) { return m.community_id === c.id; }); });

  return (
    <div className="min-h-screen pb-10" style={{ background: '#03030A' }}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>

      {/* Pull-to-refresh indicator */}
      <motion.div style={{ height: pullY, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {pullY > 10 && (
          <motion.div
            animate={refreshing ? { rotate: 360 } : { rotate: pullY * 4 }}
            transition={refreshing ? { repeat: Infinity, duration: 0.6, ease: 'linear' } : {}}
            style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid rgba(255,184,0,0.3)', borderTopColor: '#FFB800' }} />
        )}
      </motion.div>

      {/* ── Sticky header ─────────────────────────────────────── */}
      <div className="sticky top-0 z-20"
        style={{ background: 'rgba(7,7,15,0.97)', borderBottom: '1px solid rgba(255,184,0,0.1)', backdropFilter: 'blur(12px)' }}>

        {/* Row 1 – title + Create button */}
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" style={{ color: GOLD }} />
            <h1 className="font-black text-xl text-white leading-none" style={T}>Communities</h1>
          </div>
          <Link to={createPageUrl('CreateCommunity')}>
            <button
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black uppercase text-[10px] transition-all hover:brightness-110"
              style={{ background: 'rgba(255,184,0,0.12)', border: '1px solid rgba(255,184,0,0.4)', color: GOLD, ...T }}>
              <Plus className="w-3 h-3" />Create
            </button>
          </Link>
        </div>

        {/* Row 2 – search bar */}
        <div className="flex items-center gap-2 mx-4 mb-2 px-3 py-2 rounded-2xl"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,184,0,0.15)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'rgba(255,255,255,0.3)' }} />
          <input
            value={searchQuery}
            onChange={function(e) { return setSearchQuery(e.target.value); }}
            placeholder="Search communities…"
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/25"
            style={{ ...T }}
          />
        </div>

        {/* Row 3 – category pills */}
        <div className="flex gap-2 px-4 pb-3 overflow-x-auto scrollbar-hide">
          {CATEGORIES.map(function(cat) { return (
            <button key={cat} onClick={function() { return setSelectedCategory(cat); }}
              className="px-3 py-1 rounded-full shrink-0 font-black uppercase text-[11px] transition-all capitalize"
              style={{
                background:   selectedCategory === cat ? GOLD : 'rgba(255,255,255,0.06)',
                border:       `1px solid ${selectedCategory === cat ? GOLD : 'rgba(255,255,255,0.1)'}`,
                color:        selectedCategory === cat ? '#000' : 'rgba(255,255,255,0.45)',
                ...T,
              }}>
              {cat}
            </button>
          ); })}
        </div>

        {/* Row 4 – Discover / My Communities tabs */}
        <div className="flex border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {[
            { id: 'discover', label: 'Discover',                              icon: TrendingUp },
            { id: 'mine',     label: `My Communities (${mine.length})`,        icon: Users      },
          ].map(function(tab) { return (
            <button key={tab.id} onClick={function() { return setActiveTab(tab.id); }}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 font-black uppercase text-[10px] transition-all border-b-2"
              style={{
                ...T,
                color:            activeTab === tab.id ? GOLD : 'rgba(255,255,255,0.35)',
                borderBottomColor: activeTab === tab.id ? GOLD : 'transparent',
                background:       activeTab === tab.id ? 'rgba(255,184,0,0.05)' : 'transparent',
              }}>
              <tab.icon className="w-3 h-3" />{tab.label}
            </button>
          ); })}
        </div>
      </div>

      {/* ── Content ───────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 pt-5">

        {/* DISCOVER TAB */}
        {activeTab === 'discover' && (
          <>
            <p className="font-black text-[10px] uppercase mb-4" style={{ color: 'rgba(255,255,255,0.3)', ...T }}>
              Trending Communities
            </p>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[...Array(6)].map(function(_, i) { return (
                  <div key={i} className="h-64 rounded-2xl animate-pulse"
                    style={{ background: 'rgba(255,255,255,0.04)' }} />
                ); })}
              </div>
            ) : trending.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {trending.map(function(community, i) { return (
                  <motion.div key={community.id}
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}>
                    <CommunityCard
                      community={community}
                      isMember={myMemberships.some(function(m) { return m.community_id === community.id; })}
                      onJoin={function(c) { return joinCommunityMutation.mutate(c.id); }}
                    />
                  </motion.div>
                ); })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-24">
                {/* Octagonal placeholder */}
                <div style={{ width: 72, height: 72, clipPath: OCT, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                  <Users className="w-8 h-8" style={{ color: 'rgba(255,255,255,0.2)' }} />
                </div>
                <p className="font-black text-sm uppercase" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>No communities found</p>
              </div>
            )}
          </>
        )}

        {/* MY COMMUNITIES TAB */}
        {activeTab === 'mine' && (
          <>
            <p className="font-black text-[10px] uppercase mb-4" style={{ color: 'rgba(255,255,255,0.3)', ...T }}>
              Your Communities
            </p>

            {mine.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {mine.map(function(community, i) { return (
                  <motion.div key={community.id}
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}>
                    <CommunityCard community={community} isMember={true} />
                  </motion.div>
                ); })}
              </div>
            ) : (
              /* Empty state */
              <div className="flex flex-col items-center justify-center py-24">
                <div style={{
                  width: 80, height: 80, clipPath: OCT,
                  background: 'rgba(255,184,0,0.07)',
                  border: '2px solid rgba(255,184,0,0.15)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20,
                }}>
                  <Users className="w-9 h-9" style={{ color: 'rgba(255,184,0,0.4)' }} />
                </div>
                <p className="font-black text-sm uppercase mb-2" style={{ color: 'rgba(255,255,255,0.45)', ...T }}>
                  You haven't joined any communities yet
                </p>
                <p className="text-xs mb-5" style={{ color: 'rgba(255,255,255,0.25)', ...T }}>
                  Discover communities that match your interests
                </p>
                <button onClick={function() { return setActiveTab('discover'); }}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-black uppercase text-[11px] transition-all hover:brightness-110"
                  style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.35)', color: GOLD, ...T }}>
                  Explore communities →
                </button>
              </div>
            )}
          </>
        )}

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SpotlightBanner communityId={(mine[0] && mine[0].id) || null} isAdmin={false} />
          <DiscussionFeed communityId="discover" />
        </div>

        {/* Community management quick links */}
        {mine.length > 0 && (
          <div className="mt-6 mb-4 flex flex-wrap gap-3">
            <Link to={createPageUrl('CommunityAdmin')} style={{ textDecoration: 'none' }}>
              <button className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black text-[10px] uppercase"
                style={{ background: 'rgba(255,21,100,0.1)', border: '1px solid rgba(255,21,100,0.3)', color: '#FF1564', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>
                ⚙️ Community Admin
              </button>
            </Link>
            <Link to={createPageUrl('CommunityGrowth')} style={{ textDecoration: 'none' }}>
              <button className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black text-[10px] uppercase"
                style={{ background: 'rgba(0,255,136,0.08)', border: '1px solid rgba(0,255,136,0.25)', color: '#00FF88', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>
                📈 Growth Tools
              </button>
            </Link>
            <Link to={createPageUrl('CommunitySettings')} style={{ textDecoration: 'none' }}>
              <button className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black text-[10px] uppercase"
                style={{ background: 'rgba(255,184,0,0.08)', border: '1px solid rgba(255,184,0,0.25)', color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>
                ⚡ Settings
              </button>
            </Link>
          </div>
        )}

        {/* Studio Communities */}
        <div style={{ marginBottom: 12, borderRadius: 14, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(8,11,24,0.95)', padding: '12px 14px' }}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.7)', marginBottom: 10 }}>🎬 Studio Communities</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { emoji: '🎬', label: 'Micro Drama Community', sub: 'Fan votes & episode drops', color: '#7B2D8B', page: 'EpisodeSeries' },
              { emoji: '🎵', label: 'AI Music Fans', sub: 'Live sessions & beat drops', color: '#C9A84C', page: 'AIMusic' },
              { emoji: '🎙', label: 'Podcast Listeners', sub: 'Episodes, clips & live Q&A', color: '#00A8E8', page: 'PodcastStudio' },
            ].map(function(c) {
              return (
                <Link key={c.page} to={createPageUrl(c.page)} style={{ textDecoration: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px', borderRadius: 10, background: c.color + '0a', border: '1px solid ' + c.color + '25', cursor: 'pointer' }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: c.color + '18', border: '1px solid ' + c.color + '30', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>{c.emoji}</div>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>{c.label}</p>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.4)', marginTop: 1 }}>{c.sub}</p>
                    </div>
                    <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, color: c.color }}>Join →</span>
                  </div>
                </Link>
              );
            })}
          </div>
          <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: 'rgba(255,255,255,0.65)' }}>🎥 Start your own series community</p>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, color: '#B066CC' }}>Creator Studio →</span>
            </div>
          </Link>
        </div>

        <div style={{ padding: '0 0 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <OnlineUsersGrid compact maxVisible={12} />
          <PollCard poll={null} />
          <RaidPanelButton room={null} currentUser={user} isHost={false} />
          <AnnouncementPanel communityId={(mine[0] && mine[0].id) || null} userId={(user && user.id)} />
          <SpotlightSection communityId={(mine[0] && mine[0].id) || null} />
          <ContentRecommendations />
          <CollaborationMatcher />
        </div>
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
      </div>
    </div>
  );
}