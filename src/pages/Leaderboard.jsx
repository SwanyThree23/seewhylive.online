import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Crown, Star, DollarSign, Users, Trophy, Swords } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import RealtimeLeaderboard from '../components/live/RealtimeLeaderboard';
import SocialLeaderboard from '../components/watchparty/SocialLeaderboard';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import SpotlightBanner from '../components/community/SpotlightBanner';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import ChallengeLeaderboard from '../components/community/ChallengeLeaderboard';
import TipWidget from '../components/live/TipWidget';
import TippingOverlay from '../components/live/TippingOverlay';
import AnimatedGiftShop from '../components/monetization/AnimatedGiftShop';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var SILVER  = '#9ca3af';
var BRONZE  = '#CD7F32';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };
var OCT     = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';

var RANK_COLORS = [GOLD, SILVER, BRONZE];
var RANK_GLOWS  = ['rgba(212,175,55,0.35)', 'rgba(156,163,175,0.2)', 'rgba(205,127,50,0.2)'];

function OctAvatar(props) {
  var size = props.size || 60;
  var src = props.src;
  var initials = props.initials;
  var rankColor = props.rankColor || GOLD;
  var glow = props.glow;
  return (
    <div className="relative shrink-0" style={{
      width: size, height: size,
      filter: glow ? ('drop-shadow(0 0 10px ' + rankColor + '70)') : undefined,
    }}>
      <div className="absolute inset-0" style={{ clipPath: OCT, background: rankColor }} />
      <div className="absolute flex items-center justify-center overflow-hidden"
        style={{
          inset: size <= 48 ? '2px' : '3px',
          clipPath: OCT,
          background: 'linear-gradient(145deg, ' + CRIMSON + '99, #080B18)',
        }}>
        {src
          ? <img src={src} alt="" className="w-full h-full object-cover" />
          : <span className="font-black text-white"
              style={{ fontSize: size * 0.3, fontFamily: 'Orbitron, monospace' }}>{initials}</span>}
      </div>
    </div>
  );
}

function PodiumEntry(props) {
  var rank = props.rank;
  var entry = props.entry;
  var statLabel = props.statLabel;
  var statValue = props.statValue;
  var color  = RANK_COLORS[rank - 1];
  var glow   = RANK_GLOWS[rank - 1];
  var isFirst = rank === 1;
  var size   = isFirst ? 72 : 60;
  var initials = (entry.user && entry.user.full_name && entry.user.full_name.charAt(0) && entry.user.full_name.charAt(0).toUpperCase()) || '?';

  var podiumHeights = { 1: 'pt-0', 2: 'pt-8', 3: 'pt-4' };

  return (
    <div className={'flex flex-col items-center gap-2 ' + podiumHeights[rank]} style={{ minWidth: isFirst ? 100 : 80 }}>
      {isFirst && (
        <Crown className="w-6 h-6 mb-1" style={{ color: GOLD, filter: 'drop-shadow(0 0 6px rgba(212,175,55,0.8))' }} />
      )}
      <div className="flex items-center justify-center w-6 h-6 rounded-full font-black text-[10px]"
        style={{ background: color, color: isFirst ? '#000' : '#fff', fontFamily: 'Orbitron, monospace' }}>
        {rank}
      </div>
      <OctAvatar size={size} src={entry.user && entry.user.avatar_url} initials={initials} rankColor={color} glow={isFirst} />
      <p className="font-black text-[11px] text-white text-center truncate max-w-[96px]" style={T}>
        {(entry.user && entry.user.full_name) || 'Anonymous'}
      </p>
      <div className="flex flex-col items-center">
        <p className="font-black text-sm leading-none" style={{ color: color, fontFamily: 'Orbitron, monospace' }}>
          {statValue}
        </p>
        <p className="text-[11px] uppercase mt-0.5" style={{ color: 'rgba(255,255,255,0.3)', ...T }}>{statLabel}</p>
      </div>
      <div className="w-full rounded-t-lg mt-1" style={{
        height: isFirst ? 40 : rank === 3 ? 24 : 16,
        background: 'linear-gradient(180deg, ' + color + '30, ' + color + '10)',
        border: '1px solid ' + color + '30',
        borderBottom: 'none',
        minWidth: isFirst ? 80 : 64,
      }} />
    </div>
  );
}

function RankRow(props) {
  var rank = props.rank;
  var user = props.user;
  var stat = props.stat;
  var statLabel = props.statLabel;
  var isCurrentUser = props.isCurrentUser;
  var isEven = props.isEven;
  var initials = (user && user.full_name && user.full_name.charAt(0) && user.full_name.charAt(0).toUpperCase()) || '?';
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl transition-all"
      style={{
        background: isCurrentUser ? 'rgba(212,175,55,0.08)' : isEven ? 'rgba(8,11,24,0.6)' : 'rgba(8,11,24,0.4)',
        border: '1px solid ' + (isCurrentUser ? 'rgba(212,175,55,0.25)' : 'rgba(255,255,255,0.04)'),
      }}>
      <div className="w-8 text-center shrink-0">
        <span className="font-black text-sm" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>
          {rank}
        </span>
      </div>
      <OctAvatar size={40} src={(user && user.avatar_url)} initials={initials} rankColor="rgba(212,175,55,0.6)" />
      <div className="flex-1 min-w-0">
        <p className="font-black text-sm text-white truncate flex items-center gap-1" style={T}>
          {(user && user.full_name) || 'Anonymous'}
          {isCurrentUser && (
            <span className="text-[11px] font-black uppercase px-1.5 py-0.5 rounded-md"
              style={{ background: 'rgba(212,175,55,0.15)', color: GOLD, border: '1px solid rgba(212,175,55,0.3)', ...T }}>
              You
            </span>
          )}
        </p>
        <p className="text-[10px] truncate" style={{ color: 'rgba(255,255,255,0.3)' }}>Creator</p>
      </div>
      <div className="text-right shrink-0">
        <p className="font-black text-sm" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>
          {typeof stat === 'number' && stat >= 1000 ? ((stat / 1000).toFixed(1) + 'k') : stat}
        </p>
        <p className="text-[11px] uppercase" style={{ color: 'rgba(255,255,255,0.3)', ...T }}>{statLabel}</p>
      </div>
    </div>
  );
}

function toLoyaltyEntry(row) {
  return {
    user: { full_name: row.display_name || 'Creator', id: row.user_id, avatar_url: row.avatar_url || null },
    stat: parseInt(row.total_points, 10) || 0,
  };
}

function toBattleEntry(row) {
  return {
    user: { full_name: row.displayName || 'Creator', id: row.userId, avatar_url: null },
    stat: parseInt(row.wins, 10) || 0,
  };
}

export default function LeaderboardPage() {
  var userQuery = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var currentUser = userQuery.data || null;

  var roomId = new URLSearchParams(window.location.search).get('room_id');
  var goalMetrics = useStreamGoalMetrics((currentUser && currentUser.id) || null, roomId);

  var globalQuery = useQuery({
    queryKey: ['lb-global'],
    queryFn: function() {
      return fetch(API_BASE + '/leaderboard/global?limit=50')
        .then(function(r) { return r.json(); })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    refetchInterval: 60000,
    staleTime: 60000,
  });
  var globalRows = (globalQuery.data || []).map(toLoyaltyEntry);

  var weeklyQuery = useQuery({
    queryKey: ['lb-weekly'],
    queryFn: function() {
      return fetch(API_BASE + '/leaderboard/weekly?limit=50')
        .then(function(r) { return r.json(); })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    refetchInterval: 60000,
    staleTime: 60000,
  });
  var weeklyRows = (weeklyQuery.data || []).map(toLoyaltyEntry);

  var battlesQuery = useQuery({
    queryKey: ['lb-battles'],
    queryFn: function() {
      return fetch(API_BASE + '/battles/leaderboard?limit=20')
        .then(function(r) { return r.json(); })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    refetchInterval: 60000,
    staleTime: 60000,
  });
  var battleRows = (battlesQuery.data || []).map(toBattleEntry);

  var activeTabState = useState('global');
  var activeTab = activeTabState[0];
  var setActiveTab = activeTabState[1];

  var TAB_CFG = {
    global:  { list: globalRows,  label: 'pts',  statLabel: 'all-time pts' },
    weekly:  { list: weeklyRows,  label: 'pts',  statLabel: 'this week' },
    battles: { list: battleRows,  label: 'wins', statLabel: 'battle wins' },
  };

  var cfg = TAB_CFG[activeTab] || TAB_CFG.global;
  var list = cfg.list;
  var label = cfg.label;
  var statLabel = cfg.statLabel;
  var top3 = list.slice(0, 3);
  var rest = list.slice(3);

  function fmtStat(entry) {
    var s = entry.stat;
    if (typeof s === 'number' && s >= 1000) return ((s / 1000).toFixed(1) + 'k');
    return s;
  }

  return (
    <div className="min-h-screen pb-8" style={{ background: '#080B18' }}>

      {/* sticky header */}
      <div className="sticky top-0 z-20 px-4 py-3"
        style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.25)' }}>
              <Trophy className="w-5 h-5" style={{ color: GOLD }} />
            </div>
            <h1 className="font-black text-lg text-white leading-none" style={T}>Leaderboard</h1>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-5 space-y-5">

        {/* category tab pills */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          {[
            { id: 'global',  label: 'All-Time',   icon: Trophy },
            { id: 'weekly',  label: 'This Week',  icon: Star },
            { id: 'battles', label: 'PK Battles', icon: Swords },
          ].map(function(tab) { return (
            <button key={tab.id} onClick={function() { setActiveTab(tab.id); }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full shrink-0 font-black uppercase text-[10px] transition-all"
              style={{
                background: activeTab === tab.id ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)',
                border: '1px solid ' + (activeTab === tab.id ? 'rgba(212,175,55,0.4)' : 'rgba(255,255,255,0.08)'),
                color: activeTab === tab.id ? GOLD : 'rgba(255,255,255,0.4)',
                ...T,
              }}>
              <tab.icon className="w-3 h-3" />
              {tab.label}
            </button>
          ); })}
        </div>

        {/* top-3 podium */}
        {top3.length > 0 && (
          <div className="rounded-2xl p-5"
            style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.12)' }}>
            <div className="flex items-end justify-center gap-4">
              {top3[1] && (
                <PodiumEntry rank={2} entry={top3[1]} statLabel={label} statValue={fmtStat(top3[1])} />
              )}
              {top3[0] && (
                <PodiumEntry rank={1} entry={top3[0]} statLabel={label} statValue={fmtStat(top3[0])} />
              )}
              {top3[2] && (
                <PodiumEntry rank={3} entry={top3[2]} statLabel={label} statValue={fmtStat(top3[2])} />
              )}
            </div>
          </div>
        )}

        {/* empty state */}
        {list.length === 0 && (
          <div className="rounded-2xl flex items-center justify-center py-16"
            style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <p className="text-sm text-center" style={{ color: 'rgba(255,255,255,0.2)', ...T }}>No data yet</p>
          </div>
        )}

        {/* RealtimeLeaderboard for all-time tab */}
        {activeTab === 'global' && (
          <div className="mb-4">
            <RealtimeLeaderboard creatorId={(currentUser && currentUser.id)} roomId={roomId} />
          </div>
        )}

        {/* rank list (4th+) */}
        {rest.length > 0 && (
          <div className="rounded-2xl overflow-hidden"
            style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <div className="flex items-center gap-2 px-4 py-3"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <Trophy className="w-4 h-4" style={{ color: 'rgba(212,175,55,0.5)' }} />
              <p className="font-black text-[11px] uppercase" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
                Rankings
              </p>
            </div>
            <div className="p-2 space-y-1">
              {rest.map(function(entry, i) { return (
                <RankRow
                  key={(entry.user && entry.user.id) || i}
                  rank={i + 4}
                  user={entry.user}
                  stat={entry.stat}
                  statLabel={statLabel}
                  isCurrentUser={(entry.user && entry.user.id) === (currentUser && currentUser.id)}
                  isEven={i % 2 === 0}
                />
              ); })}
            </div>
          </div>
        )}

        {activeTab === 'battles' && (
          <Link to={createPageUrl('StateVsState')}
            className="flex items-center justify-center gap-2 rounded-2xl py-4"
            style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', textDecoration: 'none' }}>
            <Swords className="w-4 h-4" style={{ color: GOLD }} />
            <span className="font-black text-sm uppercase" style={{ color: GOLD, ...T, letterSpacing: '0.06em' }}>
              View State vs State Tournament →
            </span>
          </Link>
        )}
      </div>

      {/* Studio Series Leaderboard */}
      <div className="max-w-4xl mx-auto px-4 mt-4">
        <div style={{ borderRadius: 14, border: '1px solid rgba(123,45,139,0.25)', background: 'rgba(8,11,24,0.95)', padding: '12px 14px', marginBottom: 16 }}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.7)', marginBottom: 10 }}>🎬 Studio Series Top Fans</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 10 }}>
            {[
              { emoji: '👑', rank: '#1', name: 'DramaKing_X', pts: '4,200', color: '#7B2D8B', page: 'EpisodeSeries' },
              { emoji: '🎵', rank: '#1', name: 'BeatLover22', pts: '3,800', color: '#C9A84C', page: 'AIMusic' },
              { emoji: '🎙', rank: '#1', name: 'PodHeadz', pts: '2,900', color: '#00A8E8', page: 'PodcastStudio' },
            ].map(function(s) {
              return (
                <Link key={s.page} to={createPageUrl(s.page)} style={{ textDecoration: 'none' }}>
                  <div style={{ borderRadius: 10, padding: '10px 8px', background: s.color + '0f', border: '1px solid ' + s.color + '28', textAlign: 'center', cursor: 'pointer' }}>
                    <div style={{ fontSize: 18, marginBottom: 2 }}>{s.emoji}</div>
                    <p style={{ fontFamily: 'Orbitron, monospace', fontSize: 9, color: s.color, marginBottom: 2 }}>{s.rank} FAN</p>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>{s.name}</p>
                    <p style={{ fontFamily: 'Orbitron, monospace', fontSize: 9, color: s.color, marginTop: 2 }}>{s.pts} pts</p>
                  </div>
                </Link>
              );
            })}
          </div>
          <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
            <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: 'rgba(255,255,255,0.65)' }}>🎥 Start your series — build your own fan leaderboard</p>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, color: '#B066CC' }}>Studio →</span>
            </div>
          </Link>
        </div>
      </div>

      {/* Social Leaderboard (engagement-based) */}
      <div className="max-w-4xl mx-auto px-4 pb-8 mt-4">
        <SocialLeaderboard />
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
          <SpotlightBanner communityId={null} isAdmin={false} />
          <TipWidget roomId={roomId} hostId={(currentUser && currentUser.id)} currentUser={currentUser} />
          <TippingOverlay roomId={roomId} creatorId={(currentUser && currentUser.id)} isVisible={true} />
          <AnimatedGiftShop recipientId={(currentUser && currentUser.id)} roomId={roomId} onClose={function() {}} />
          <LeaderboardPanel roomId={roomId} />
          <ChallengeLeaderboard challengeId={null} />
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
          <MilestoneAlerts userId={(currentUser && currentUser.id)} roomId={roomId} />
          <SwanAIRecommendations roomId={roomId} currentLayout="default" viewerCount={0} />
          <CollaborationMatcher />
          <ShareToSocial content={{ url: window.location.href, title: 'Check out the SeeWhy LIVE leaderboard!' }} />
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