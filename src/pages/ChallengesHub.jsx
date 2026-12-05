import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Zap, Clock, Users, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import LoyaltyBadge from '../components/rooms/LoyaltyBadge';
import ChallengeLeaderboard from '../components/community/ChallengeLeaderboard';
import ChallengeAnalytics from '../components/admin/ChallengeAnalytics';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import SocialLeaderboard from '../components/watchparty/SocialLeaderboard';
import PointsEarnWidget from '../components/loyalty/PointsEarnWidget';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import TournamentBracket from '../components/pk/TournamentBracket';
import ShareToSocial from '../components/social/ShareToSocial';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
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

var GOLD = '#D4AF37';
var BURGUNDY = '#800020';
var CREAM = '#F5E6D3';

var TYPE_COLORS = {
  attendance:  { color: '#C9A84C', label: 'ATTENDANCE' },
  engagement:  { color: GOLD,      label: 'ENGAGEMENT' },
  content:     { color: '#D4AF37', label: 'CONTENT' },
  referral:    { color: '#6DBF7E', label: 'REFERRAL' },
};

function ChallengeCountdown(props) {
  var endDate = props.endDate;
  var remState = useState('');
  var rem = remState[0];
  var setRem = remState[1];

  useEffect(function() {
    function tick() {
      var diff = new Date(endDate).getTime() - Date.now();
      if (diff <= 0) { setRem('Ended'); return; }
      var d = Math.floor(diff / 86400000);
      var h = Math.floor((diff % 86400000) / 3600000);
      var m = Math.floor((diff % 3600000) / 60000);
      setRem(d > 0 ? (d + 'd ' + h + 'h') : (h + 'h ' + m + 'm'));
    }
    tick();
    var iv = setInterval(tick, 60000);
    return function() { clearInterval(iv); };
  }, [endDate]);
  return <span>{rem}</span>;
}

function LeaderboardDrawer(props) {
  var title = props.title;
  var open = props.open;
  var onClose = props.onClose;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-40" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={onClose} />
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl max-h-[60vh] overflow-y-auto"
            style={{ background: 'rgba(8,11,24,0.97)', border: '1px solid rgba(212,175,55,0.2)' }}>
            <div className="px-4 py-3 sticky top-0 flex items-center justify-between" style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
              <span className="font-black uppercase text-[11px]" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>🏆 {title}</span>
              <button onClick={onClose} className="text-[11px]" style={{ color: CREAM + '40' }}>Close</button>
            </div>
            <div className="p-6 text-center">
              <p className="text-[11px]" style={{ color: CREAM + '30' }}>Leaderboard coming soon</p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function ChallengeCard(props) {
  var challenge = props.challenge;
  var onComplete = props.onComplete;
  var isCompleted = props.isCompleted;
  var showLeaderboard = props.showLeaderboard;
  var tc = TYPE_COLORS[(challenge.challenge_type || '').toLowerCase()] || { color: GOLD, label: 'CHALLENGE' };

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.97)', border: '1px solid ' + tc.color + '20' }}>
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="text-[7px] font-black uppercase px-1.5 py-0.5 rounded"
                style={{ background: tc.color + '15', color: tc.color, border: '1px solid ' + tc.color + '25', fontFamily: 'Barlow Condensed, sans-serif' }}>
                {tc.label}
              </span>
              {challenge.points_reward > 0 && (
                <span className="text-[7px] px-1.5 py-0.5 rounded font-black uppercase"
                  style={{ background: GOLD + '12', color: GOLD, border: '1px solid ' + GOLD + '25', fontFamily: 'Barlow Condensed, sans-serif' }}>
                  {challenge.points_reward} pts
                </span>
              )}
              <span className="text-[7px] px-1.5 py-0.5 rounded font-black uppercase"
                style={{ background: challenge.status === 'active' ? 'rgba(109,191,126,0.1)' : 'rgba(255,255,255,0.06)', color: challenge.status === 'active' ? '#6DBF7E' : CREAM + '40', fontFamily: 'Barlow Condensed, sans-serif' }}>
                {challenge.status}
              </span>
            </div>
            <h4 className="font-black text-[12px] text-white">{challenge.title}</h4>
            {challenge.description && <p className="text-[11px] mt-0.5" style={{ color: CREAM + '40' }}>{challenge.description}</p>}
          </div>
          {challenge.ends_at && (
            <div className="text-right shrink-0">
              <p className="text-[7px]" style={{ color: CREAM + '30' }}>Ends in</p>
              <p className="font-black text-[11px]" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}><ChallengeCountdown endDate={challenge.ends_at} /></p>
            </div>
          )}
        </div>

        <div className="flex gap-1.5">
          {!isCompleted && challenge.status === 'active' && (
            <button onClick={function() { onComplete(challenge); }}
              className="flex-1 py-2 rounded-xl font-black uppercase text-[10px]"
              style={{ background: BURGUNDY, color: GOLD, border: '1px solid rgba(212,175,55,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              ⚡ Complete Challenge
            </button>
          )}
          {isCompleted && (
            <div className="flex-1 py-2 rounded-xl text-center font-black uppercase text-[11px]"
              style={{ background: 'rgba(109,191,126,0.08)', color: '#6DBF7E', border: '1px solid rgba(109,191,126,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              ✓ Completed
            </div>
          )}
          <button onClick={showLeaderboard}
            className="px-3 py-2 rounded-xl font-black uppercase text-[11px]"
            style={{ background: GOLD + '10', color: GOLD, border: '1px solid ' + GOLD + '20', fontFamily: 'Barlow Condensed, sans-serif' }}>
            🏆
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ChallengesHubPage() {
  var activeTabState = useState('active');
  var activeTab = activeTabState[0];
  var setActiveTab = activeTabState[1];
  var lbOpenState = useState(null);
  var lbOpen = lbOpenState[0];
  var setLbOpen = lbOpenState[1];
  var qc = useQueryClient();

  var userQuery = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var user = userQuery.data || null;

  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var activeChallengesQuery = useQuery({
    queryKey: ['ch-active'],
    queryFn: function() {
      return fetch(API_BASE + '/rewards/challenges', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.challenges ? d.challenges : []); });
    },
    refetchInterval: 30000,
  });
  var activeChallenges = activeChallengesQuery.data || [];

  var myCompletionsQuery = useQuery({
    queryKey: ['ch-mine', (user && user.id)],
    queryFn: function() {
      var t = getToken();
      if (!t) return [];
      return fetch(API_BASE + '/challenges/me/completions', {
        headers: { Authorization: 'Bearer ' + t },
      })
        .then(function(r) { return r.json(); })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    enabled: !!(user && user.id),
  });
  var myCompletions = myCompletionsQuery.data || [];

  var completedIds = {};
  myCompletions.forEach(function(c) { completedIds[c.challenge_id] = true; });

  var completeMut = useMutation({
    mutationFn: function(challenge) {
      var t = getToken();
      if (!t) throw new Error('Sign in to complete challenges');
      return fetch(API_BASE + '/challenges/' + challenge.id + '/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (d.error) throw new Error(d.error);
        return d;
      });
    },
    onSuccess: function() {
      qc.invalidateQueries({ queryKey: ['ch-mine'] });
      toast.success('Challenge completed! Points awarded!');
    },
    onError: function(err) {
      toast.error(err.message || 'Action failed.');
    },
  });

  var TABS = [
    { id: 'active',    label: '⚡ Active (' + activeChallenges.length + ')' },
    { id: 'completed', label: '✅ Completed (' + myCompletions.length + ')' },
  ];

  return (
    <div className="min-h-screen" style={{ background: '#080B18' }}>
      <AnimatePresence>
        {lbOpen && <LeaderboardDrawer title={lbOpen.title} open={true} onClose={function() { setLbOpen(null); }} />}
      </AnimatePresence>

      {/* Header */}
      <div className="sticky top-0 z-20 px-4 md:px-6 py-4" style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.12)', backdropFilter: 'blur(12px)' }}>
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-5 h-5" style={{ color: GOLD }} />
            <span className="font-black uppercase text-base" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>Challenges Hub</span>
          </div>
          <div className="flex overflow-x-auto scrollbar-hide gap-0">
            {TABS.map(function(t) {
              return (
              <button key={t.id} onClick={function() { setActiveTab(t.id); }}
                className="px-4 py-2 shrink-0 text-[11px] font-black uppercase border-b-2 transition-all"
                style={{ fontFamily: 'Barlow Condensed, sans-serif', color: activeTab === t.id ? GOLD : CREAM + '35', borderBottomColor: activeTab === t.id ? GOLD : 'transparent', background: activeTab === t.id ? GOLD + '07' : 'transparent' }}>
                {t.label}
              </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-5 space-y-3">
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {activeTab === 'active' && (
              <div className="space-y-3">
                {activeChallenges.length === 0
                  ? <p className="text-center py-10 text-[11px]" style={{ color: CREAM + '25' }}>No active challenges</p>
                  : activeChallenges.map(function(c) {
                    return (
                    <ChallengeCard key={c.id} challenge={c}
                      onComplete={function(ch) { completeMut.mutate(ch); }}
                      isCompleted={!!completedIds[c.id]}
                      showLeaderboard={function() { setLbOpen(c); }} />
                    );
                  })}
              </div>
            )}

            {activeTab === 'completed' && (
              <div className="space-y-2">
                {myCompletions.length === 0
                  ? <p className="text-center py-10 text-[11px]" style={{ color: CREAM + '25' }}>No completed challenges yet</p>
                  : myCompletions.map(function(p) {
                    var challenge = activeChallenges.find(function(c) { return c.id === p.challenge_id; });
                    return (
                    <div key={p.challenge_id} className="rounded-xl p-4 flex items-center gap-3"
                      style={{ background: 'rgba(8,11,24,0.97)', border: '1px solid rgba(109,191,126,0.2)' }}>
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                        style={{ background: 'rgba(109,191,126,0.12)', border: '1px solid rgba(109,191,126,0.25)' }}>
                        <Check className="w-4 h-4" style={{ color: '#6DBF7E' }} />
                      </div>
                      <div className="flex-1">
                        <p className="font-bold text-[11px] text-white">{(challenge && challenge.title) || ('Challenge ' + (p.challenge_id && p.challenge_id.slice(0, 8)))}</p>
                        <p className="text-[11px]" style={{ color: CREAM + '40' }}>
                          Completed {p.completed_at ? new Date(p.completed_at).toLocaleDateString() : ''}
                        </p>
                      </div>
                      {challenge && challenge.points_reward > 0 && (
                        <p className="font-black text-sm" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>{challenge.points_reward} pts</p>
                      )}
                    </div>
                    );
                  })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-4 space-y-4">
          <LeaderboardPanel roomId={null} />
          {(user && user.id) && <LoyaltyBadge userId={user.id} creatorId={user.id} />}
          <ChallengeLeaderboard challengeId={null} />
          <ChallengeAnalytics communityId={null} />
        </div>

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <EngagementBadgesDisplay roomId={null} userId={(user && user.id)} creatorId={(user && user.id)} />
          <SocialLeaderboard roomId={null} />
          <PointsEarnWidget userId={(user && user.id)} />
        </div>

        {/* Studio Challenges */}
        <div style={{ marginBottom: 12, borderRadius: 14, border: '1px solid rgba(123,45,139,0.25)', background: 'rgba(8,11,24,0.95)', overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px' }}>
            <p style={{ fontSize: 10, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.7)', marginBottom: 10 }}>🎬 Studio Challenges</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {[
                { emoji: '🎬', title: 'Binge Challenge', sub: 'Watch 3 episodes', pts: '150 pts', color: '#7B2D8B', page: 'EpisodeSeries' },
                { emoji: '🎵', title: 'Live Music Fan', sub: 'Attend AI music session', pts: '75 pts', color: '#C9A84C', page: 'AIMusic' },
                { emoji: '🎙', title: 'Podcast Listener', sub: 'Full podcast watch', pts: '60 pts', color: '#00A8E8', page: 'PodcastStudio' },
              ].map(function(c) {
                return (
                  <Link key={c.page} to={createPageUrl(c.page)} style={{ textDecoration: 'none' }}>
                    <div style={{ borderRadius: 10, padding: '10px 8px', background: c.color + '0f', border: '1px solid ' + c.color + '28', textAlign: 'center', cursor: 'pointer' }}>
                      <div style={{ fontSize: 20, marginBottom: 4 }}>{c.emoji}</div>
                      <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#fff', lineHeight: 1.2 }}>{c.title}</p>
                      <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', margin: '3px 0', fontFamily: 'Barlow Condensed, sans-serif' }}>{c.sub}</p>
                      <span style={{ fontSize: 9, fontWeight: 900, fontFamily: 'Orbitron, monospace', color: c.color }}>{c.pts}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
            <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
              <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.7)' }}>🎥 Create your own drama challenge</p>
                <span style={{ fontSize: 10, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#B066CC' }}>Studio →</span>
              </div>
            </Link>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '16px 0 24px' }}>
          {[
            { label: '🏆 Leaderboard',       href: 'Leaderboard'    },
            { label: '⚔️ PK Battles',        href: 'PKBattle'       },
            { label: '🗺 State vs State',    href: 'StateVsState'   },
            { label: '🎬 Micro Drama',       href: 'EpisodeSeries'  },
            { label: '👥 Communities',       href: 'Communities'    },
          ].map(function(item) {
            return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, cursor: 'pointer' }}>{item.label}</span>
            </Link>
            );
          })}
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
          <TournamentBracket />
          <ShareToSocial content={{ title: 'SeeWhy LIVE', url: window.location.href }} />
        </div>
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
