import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search as SearchIcon, Radio, Users, Trophy, User,
  TrendingUp, Clock, X, Flame, Star,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import RoomCard from '../components/rooms/RoomCard';
import CommunityCard from '../components/communities/CommunityCard';
import FollowButton from '../components/shared/FollowButton';
import ChallengeCard from '../components/community/ChallengeCard';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var AMBER   = '#D4854A';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var TABS = [
  { id: 'live',        label: 'Live',        icon: Radio },
  { id: 'rooms',       label: 'Rooms',       icon: Radio },
  { id: 'creators',    label: 'Creators',    icon: User },
  { id: 'communities', label: 'Communities', icon: Users },
  { id: 'challenges',  label: 'Challenges',  icon: Trophy },
  { id: 'episodes',   label: 'Series',      icon: Trophy },
];

var DRAMA_SERIES = [
  { emoji: '👑', title: 'Shadow Reign',  genre: 'Thriller', color: '#7B2D8B', eps: 4,  keywords: ['shadow', 'reign', 'thriller', 'dynasty', 'power'] },
  { emoji: '🌆', title: 'Street Code',   genre: 'Drama',    color: '#1A3A5C', eps: 3,  keywords: ['street', 'code', 'drama', 'brooklyn', 'loyalty'] },
  { emoji: '🤖', title: 'Cyber Hearts',  genre: 'Sci-Fi',   color: '#0D3D2B', eps: 2,  keywords: ['cyber', 'hearts', 'ai', 'scifi', 'love', 'robot'] },
  { emoji: '🎭', title: 'Block Party',   genre: 'Comedy',   color: '#5C1A1A', eps: 5,  keywords: ['block', 'party', 'comedy', 'brooklyn', 'reality'] },
];

function useDebounce(value, delay = 300) {
  var [debounced, setDebounced] = useState(value);

  useEffect(function() {
    var t = setTimeout(function() { return setDebounced(value); }, delay);
    return function() { return clearTimeout(t); };
  }, [value, delay]);
  return debounced;
}

function CreatorResult({ creator }) {
  var initials = function(name) { return (name || '?'); }.split(' ').map(function(w) { return w[0]; }).join('').toUpperCase().slice(0, 2);
  return (
    <Link to={createPageUrl('CreatorPublicProfile') + `?id=${creator.id}`}>
      <div className="flex items-center gap-3 p-3 rounded-xl transition-all"
        style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(255,255,255,0.05)' }}
        onMouseEnter={function(e) { return e.currentTarget.style.borderColor = 'rgba(212,175,55,0.2)'; }}
        onMouseLeave={function(e) { return e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'; }}>
        <div className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 font-black text-sm"
          style={{
            background: creator.avatar_url ? undefined : `linear-gradient(135deg, ${CRIMSON}, ${GOLD})`,
            backgroundImage: creator.avatar_url ? `url(${creator.avatar_url})` : undefined,
            backgroundSize: 'cover', backgroundPosition: 'center',
            color: '#fff', ...T,
          }}>
          {!creator.avatar_url && initials(creator.full_name)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="font-black text-sm text-white truncate" style={T}>
              {creator.full_name || creator.username || 'Creator'}
            </p>
            {creator.is_verified && <Star className="w-3 h-3 shrink-0" style={{ color: GOLD }} />}
          </div>
          <div className="flex items-center gap-2 mt-0.5" style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10 }}>
            {creator.follower_count != null && (
              <span style={T}><Users className="w-2.5 h-2.5 inline mr-0.5" />{creator.follower_count}</span>
            )}
            {creator.category && <span style={T}>{creator.category}</span>}
          </div>
        </div>
        {creator.is_live && (
          <span className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black"
            style={{ background: 'rgba(128,0,32,0.2)', border: '1px solid rgba(128,0,32,0.4)', color: AMBER, ...T }}>
            <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" /> LIVE
          </span>
        )}
        <div onClick={function(e) { e.preventDefault(); e.stopPropagation(); }}>
          <FollowButton targetUserId={creator.id} targetUserName={creator.full_name || creator.username || 'Creator'} size="sm" />
        </div>
      </div>
    </Link>
  );
}

function TrendingChip({ label, onClick }) {
  return (
    <button onClick={onClick}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black transition-all"
      style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.6)', ...T }}
      onMouseEnter={function(e) { e.currentTarget.style.borderColor = 'rgba(212,175,55,0.25)'; e.currentTarget.style.color = GOLD; }}
      onMouseLeave={function(e) { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; e.currentTarget.style.color = 'rgba(255,255,255,0.6)'; }}>
      {label}
    </button>
  );
}

var TRENDING_TAGS = ['🎵 Music', '🎮 Gaming', '💬 Talk Show', '🏋️ Fitness', '🎨 Art', '🍳 Cooking', '📱 Tech', '⚽ Sports'];

export default function SearchPage() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var [query, setQuery]     = useState('');
  var [activeTab, setActiveTab] = useState('rooms');
  var [debouncedQuery, setDebouncedQuery] = useState('');
  var [recentSearches, setRecentSearches] = useState(function() { try { return JSON.parse(localStorage.getItem('sw_recent_searches') || '[]'); } catch { return []; } });
  var inputRef = useRef(null);

  useEffect(function() { var t = setTimeout(function() { return setDebouncedQuery(query); }, 300); return function() { return clearTimeout(t); }; }, [query]);

  var { data: searchResults } = useQuery({
    queryKey: ['search-results', debouncedQuery],
    queryFn: function() {
      if (!debouncedQuery.trim()) return Promise.resolve({ results: [] });
      return fetch(API_BASE + '/search?q=' + encodeURIComponent(debouncedQuery) + '&limit=50')
        .then(function(r) { return r.ok ? r.json() : { results: [] }; });
    },
    staleTime: 15000,
  });
  var allResults = (searchResults && searchResults.results) || [];
  var rooms = allResults.filter(function(r) { return r.stream_id || r.status; });
  var communities = allResults.filter(function(r) { return r.name && !r.stream_id && !r.user_id && !r.username; });
  var challenges = [];
  var creators = allResults.filter(function(r) { return r.user_id || r.username; });

  var { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (currentUser && currentUser.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(currentUser && currentUser.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (currentUser && currentUser.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(currentUser && currentUser.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var liveRooms = rooms.filter(function(r) { return r.status === 'live'; });

  var q = debouncedQuery.toLowerCase().trim();

  var filter = function(arr, fields) {
    return arr.filter(function(item) {
      return fields.some(function(f) {
        return item[f] && item[f].toLowerCase().includes(q);
      });
    });
  };

  var filteredLive       = q ? liveRooms.filter(function(r) { return (r.title && r.title.toLowerCase().includes(q)) || (r.description && r.description.toLowerCase().includes(q)); }) : liveRooms;
  var filteredRooms      = q ? filter(rooms, ['title', 'description']) : rooms;
  var filteredCommunities = q ? filter(communities, ['name', 'description']) : communities;
  var filteredChallenges  = q ? filter(challenges, ['title', 'description']) : challenges;
  var filteredCreators    = q ? filter(creators, ['full_name', 'username', 'category', 'bio']) : creators;

  var filteredSeries = q
    ? DRAMA_SERIES.filter(function(s) {
        return s.title.toLowerCase().includes(q) || s.genre.toLowerCase().includes(q) ||
          s.keywords.some(function(k) { return k.includes(q); });
      })
    : DRAMA_SERIES;

  var counts = {
    live: filteredLive.length,
    rooms: filteredRooms.length,
    creators: filteredCreators.length,
    communities: filteredCommunities.length,
    challenges: filteredChallenges.length,
    episodes: filteredSeries.length,
  };

  function saveSearch(term) {
    if (!term.trim()) return;
    var next = [term, ...recentSearches.filter(function(s) { return s !== term; })].slice(0, 8);
    setRecentSearches(next);
    localStorage.setItem('sw_recent_searches', JSON.stringify(next));
  }

  function clearRecent() {
    setRecentSearches([]);
    localStorage.removeItem('sw_recent_searches');
  }

  function handleChipClick(tag) {
    var clean = tag.replace(/^[^\s]+\s/, '');
    setQuery(clean);
    setActiveTab('rooms');
    saveSearch(clean);
  }

  function EmptyState({ icon: Icon, label, sublabel }) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <Icon className="w-14 h-14 mb-3" style={{ color: 'rgba(255,255,255,0.08)' }} />
        <p className="font-black text-sm uppercase mb-1" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>{label}</p>
        {sublabel && <p className="text-xs" style={{ color: 'rgba(255,255,255,0.15)', ...T }}>{sublabel}</p>}
      </div>
    );
  }

  var showSuggestions = !q;

  return (
    <div className="min-h-screen pb-20" style={{ background: '#080B18' }}>
      {/* Sticky search header */}
      <div className="sticky top-0 z-20"
        style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-2 px-4 py-3">
          <SearchIcon className="w-4 h-4 shrink-0" style={{ color: GOLD }} />
          <input
            ref={inputRef}
            value={query}
            onChange={function(e) { return setQuery(e.target.value); }}
            onKeyDown={function(e) { return e.key === 'Enter' && saveSearch(query); }}
            placeholder="Search streams, creators, communities…"
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/25"
            style={T}
          />
          {query && (
            <button onClick={function() { return setQuery(''); }}
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{ background: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Tab pills */}
        <div className="flex gap-1.5 px-4 pb-2.5 overflow-x-auto scrollbar-hide">
          {TABS.map(function(tab) { return (
            <button key={tab.id} onClick={function() { return setActiveTab(tab.id); }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full shrink-0 font-black uppercase text-[10px] border transition-all"
              style={{
                ...T,
                background: activeTab === tab.id ? 'rgba(212,175,55,0.12)' : 'transparent',
                border: `1px solid ${activeTab === tab.id ? 'rgba(212,175,55,0.35)' : 'rgba(255,255,255,0.08)'}`,
                color: activeTab === tab.id ? GOLD : 'rgba(255,255,255,0.4)',
              }}>
              {tab.id === 'live' && <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse mr-0.5" />}
              {tab.label}
              {counts[tab.id] > 0 && (
                <span className="ml-0.5 opacity-60">({counts[tab.id]})</span>
              )}
            </button>
          ); })}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 pt-4">
        {/* Suggestions when no query */}
        <AnimatePresence mode="wait">
          {showSuggestions && (
            <motion.div key="suggestions"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-5 mb-4">
              {/* Trending tags */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-3.5 h-3.5" style={{ color: GOLD }} />
                  <p className="text-[10px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>
                    Trending Categories
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TRENDING_TAGS.map(function(tag) { return (
                    <TrendingChip key={tag} label={tag} onClick={function() { return handleChipClick(tag); }} />
                  ); })}
                </div>
              </div>

              {/* Recent searches */}
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5" style={{ color: 'rgba(255,255,255,0.3)' }} />
                      <p className="text-[10px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>
                        Recent
                      </p>
                    </div>
                    <button onClick={clearRecent}
                      className="text-[10px] font-black uppercase"
                      style={{ color: 'rgba(255,255,255,0.25)', ...T }}>
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map(function(s) { return (
                      <button key={s}
                        onClick={function() { setQuery(s); setActiveTab('rooms'); }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black"
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.5)', ...T }}>
                        <Clock className="w-3 h-3" /> {s}
                      </button>
                    ); })}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Live tab */}
        {activeTab === 'live' && (
          filteredLive.length === 0
            ? <EmptyState icon={Radio} label="No live streams" sublabel="Check back soon" />
            : <div>
                <div className="flex items-center gap-2 mb-3">
                  <Flame className="w-4 h-4" style={{ color: CRIMSON }} />
                  <p className="font-black text-sm text-white" style={T}>{filteredLive.length} live right now</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLive.map(function(room) { return <RoomCard key={room.id} room={room} />; })}
                </div>
              </div>
        )}

        {/* Rooms tab */}
        {activeTab === 'rooms' && (
          filteredRooms.length === 0
            ? <EmptyState icon={Radio} label="No rooms found" sublabel={q ? `No results for "${q}"` : ''} />
            : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredRooms.slice(0, 30).map(function(room) { return <RoomCard key={room.id} room={room} />; })}
              </div>
        )}

        {/* Creators tab */}
        {activeTab === 'creators' && (
          filteredCreators.length === 0
            ? <EmptyState icon={User} label="No creators found" sublabel={q ? `No results for "${q}"` : ''} />
            : <div className="space-y-2">
                {filteredCreators.slice(0, 30).map(function(c) { return (
                  <motion.div key={c.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
                    <CreatorResult creator={c} />
                  </motion.div>
                ); })}
              </div>
        )}

        {/* Communities tab */}
        {activeTab === 'communities' && (
          filteredCommunities.length === 0
            ? <EmptyState icon={Users} label="No communities found" />
            : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCommunities.map(function(c) { return <CommunityCard key={c.id} community={c} isMember={false} />; })}
              </div>
        )}

        {/* Challenges tab */}
        {activeTab === 'challenges' && (
          filteredChallenges.length === 0
            ? <EmptyState icon={Trophy} label="No challenges found" />
            : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredChallenges.map(function(ch) { return <ChallengeCard key={ch.id} challenge={ch} />; })}
              </div>
        )}

        {/* Series / Episodes tab */}
        {activeTab === 'episodes' && (
          <div>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 14 }}>
              🎬 Micro Drama Series
            </p>
            {filteredSeries.length === 0
              ? <EmptyState icon={Trophy} label="No series found" sublabel="Try searching thriller, drama, sci-fi, or comedy" />
              : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }}>
                  {filteredSeries.map(function(s) {
                    return (
                      <Link key={s.title} to={createPageUrl('EpisodeSeries')} style={{ textDecoration: 'none' }}>
                        <div style={{ borderRadius: 14, background: s.color + '22', border: '1px solid ' + s.color + '44', padding: '16px 14px', cursor: 'pointer' }}>
                          <div style={{ fontSize: 28, textAlign: 'center', marginBottom: 10 }}>{s.emoji}</div>
                          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 14, color: '#F0E8D4', margin: '0 0 3px', textAlign: 'center' }}>{s.title}</p>
                          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: s.color, textAlign: 'center', margin: '0 0 8px', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{s.genre}</p>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                            <span>{s.eps} episodes</span>
                            <span style={{ color: s.color }}>Watch →</span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
            }
            <div style={{ marginTop: 20, display: 'flex', gap: 10, justifyContent: 'center' }}>
              <Link to={createPageUrl('EpisodeSeries')} style={{ textDecoration: 'none', padding: '9px 20px', borderRadius: 10, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, letterSpacing: '0.08em', background: 'rgba(123,45,139,0.15)', border: '1px solid rgba(123,45,139,0.4)', color: '#F0E8D4' }}>
                View All Series
              </Link>
              <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none', padding: '9px 20px', borderRadius: 10, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, letterSpacing: '0.08em', background: 'rgba(255,26,60,0.1)', border: '1px solid rgba(255,26,60,0.3)', color: '#F0E8D4' }}>
                🎥 Creator Studio
              </Link>
            </div>
          </div>
        )}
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