import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Star, Gift, Trophy, Users, Download, Trash2, X, Check } from 'lucide-react';
import ContentRecommendations from '../components/social/ContentRecommendations';
import RewardShopEditor from '../components/loyalty/RewardShopEditor';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';

function Toggle({ checked, onChange }) {
  return (
    <div onClick={function() { onChange(!checked); }} style={{ width: 40, height: 22, borderRadius: 99, background: checked ? '#800020' : 'rgba(255,255,255,0.1)', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
      <div style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
    </div>
  );
}
import { toast } from 'sonner';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import SubscriptionCard from '../components/monetization/SubscriptionCard';
import TierEditor from '../components/subscriptions/TierEditor';
import TierSubscribeCard from '../components/subscriptions/TierSubscribeCard';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var inp = { width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box', fontFamily: 'Barlow Condensed, sans-serif' };

var REWARD_TYPES = [
  { id: 'badge', label: '🏅 Badge', icon: '🏅' },
  { id: 'discount_code', label: '🎟 Discount Code', icon: '🎟' },
  { id: 'exclusive_content', label: '🔒 Exclusive Content', icon: '🔒' },
  { id: 'shoutout', label: '📣 Shoutout', icon: '📣' },
  { id: 'custom_emote', label: '😎 Custom Emote', icon: '😎' },
];

var TIER_COLORS = ['#cd7f32', '#c0c0c0', '#d4af37', '#4A8A7A', '#7B5DA6'];

export default function LoyaltyProgram() {
  var qc = useQueryClient();
  var urlParams = new URLSearchParams(window.location.search);
  var creatorId = urlParams.get('creator');
  var activeTabState = useState(null);
  var activeTab = activeTabState[0];
  var setActiveTab = activeTabState[1];

  var showRewardFormState = useState(false);
  var showRewardForm = showRewardFormState[0];
  var setShowRewardForm = showRewardFormState[1];
  var showTierEditorState = useState(false);
  var showTierEditor = showTierEditorState[0];
  var setShowTierEditor = showTierEditorState[1];
  var editingTierState = useState(null);
  var editingTier = editingTierState[0];
  var setEditingTier = editingTierState[1];
  var rewardFormState = useState({ name: '', description: '', points_required: 100, reward_type: 'badge', reward_value: '', is_active: true });
  var rewardForm = rewardFormState[0];
  var setRewardForm = rewardFormState[1];
  var earnConfigState = useState({ watch: 1, message: 2, tip: 10, subscribe: 100, reaction: 1 });
  var earnConfig = earnConfigState[0];

  var userQuery = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var user = userQuery.data || null;
  var activeRoomQuery = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoom = activeRoomQuery.data || null;
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);
  var userCommunityQuery = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunity = userCommunityQuery.data || null;
  var userCommunityId = (userCommunity && userCommunity.id) || null;
  var roomId = activeRoomId;
  var activeChallengeId = null;
  var isOwnProgram = !creatorId || creatorId === (user && user.id);

  React.useEffect(function() {
    setActiveTab(isOwnProgram ? 'creator' : 'viewer');
  }, [isOwnProgram]);

  var rewardsQuery = useQuery({
    queryKey: ['loyalty-rewards', creatorId || (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/rewards/challenges', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled: !!(user || creatorId),
  });
  var rewards = rewardsQuery.data || [];
  var myPointsQuery = useQuery({
    queryKey: ['my-viewer-points', (user && user.id), creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/rewards/my-points', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!user && !!creatorId,
  });
  var myPoints = myPointsQuery.data || null;
  var leaderboardQuery = useQuery({
    queryKey: ['points-leaderboard', creatorId || (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/rewards/leaderboard', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled: !!(user || creatorId),
  });
  var leaderboard = leaderboardQuery.data || [];

  var createRewardMutation = useMutation({
    mutationFn: function(data) {
      return fetch(API_BASE + '/loyalty/rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ name: data.name, description: data.description || '', points_required: data.points_required || 100 }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function(reward) {
      qc.invalidateQueries({ queryKey: ['loyalty-rewards'] });
      setShowRewardForm(false);
      toast.success('Reward created!');
      if ((user && user.id)) {
        fetch(API_BASE + '/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ message: 'New loyalty reward: ' + (reward && reward.name ? reward.name : '') }),
        }).catch(function() {});
      }
    },
    onError: function() { toast.error('Action failed.'); },
  });
  var toggleRewardMutation = useMutation({
    mutationFn: function(params) {
      return fetch(API_BASE + '/loyalty/rewards/' + encodeURIComponent(params.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ is_active: params.is_active }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['loyalty-rewards'] }); },
    onError: function() { toast.error('Action failed.'); },
  });
  var deleteRewardMutation = useMutation({
    mutationFn: function(id) {
      return fetch(API_BASE + '/loyalty/rewards/' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['loyalty-rewards'] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  var totalDistributed = leaderboard.reduce(function(s, l) { return s + (l.points || 0); }, 0);
  var userPoints = (myPoints && myPoints.points) || 0;
  var sortedRewards = rewards.concat([]).sort(function(a, b) { return a.points_required - b.points_required; });
  var nextReward = sortedRewards.find(function(r) { return r.points_required > userPoints; });
  var progressToNext = nextReward ? (userPoints / nextReward.points_required) * 100 : 100;

  var exportData = function() {
    var rows = leaderboard.map(function(l, i) { return (i + 1) + ',' + l.user_id + ',' + l.points + ',' + l.watch_minutes + ',' + l.messages_sent_count; });
    var csv = 'Rank,UserID,Points,WatchMinutes,Messages\n' + rows.join('\n');
    var blob = new Blob([csv], { type: 'text/csv' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = 'loyalty-data.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  var TABS = isOwnProgram
    ? [{ id: 'creator', label: 'Creator View' }, { id: 'rewards', label: 'Rewards' }, { id: 'leaderboard', label: 'Leaderboard' }]
    : [{ id: 'viewer', label: 'My Progress' }, { id: 'rewards', label: 'Rewards' }, { id: 'leaderboard', label: 'Leaderboard' }];

  var tab = activeTab || (TABS[0] && TABS[0].id);

  return (
    <div className="min-h-screen pb-10 text-white" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <Star className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Loyalty Program</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
              {isOwnProgram ? 'Manage your viewer rewards' : 'Earn points and redeem rewards'}
            </p>
          </div>
        </div>
        {isOwnProgram && (
          <div className="flex gap-2">
            <button onClick={exportData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-black uppercase text-[10px]"
              style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
              <Download className="w-3 h-3" /> Export
            </button>
            <button onClick={function() { setShowRewardForm(true); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs"
              style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: '#000', cursor: 'pointer' }}>
              <Plus className="w-4 h-4" /> Add Reward
            </button>
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto px-4 md:px-6 pt-4 space-y-4">
        {/* Tab bar */}
        <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(tabItem) { return (
            <button key={tabItem.id} onClick={function() { setActiveTab(tabItem.id); }}
              className="px-4 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all"
              style={{ fontFamily: 'Barlow Condensed, sans-serif', color: tab === tabItem.id ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: tab === tabItem.id ? GOLD : 'transparent', background: 'transparent' }}>
              {tabItem.label}
            </button>
          ); })}
        </div>

        {/* Creator View */}
        {tab === 'creator' && isOwnProgram && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {[
                { label: 'Total Points Distributed', value: totalDistributed.toLocaleString(), color: GOLD, icon: Star },
                { label: 'Active Viewers', value: leaderboard.length, color: '#4A8A7A', icon: Users },
                { label: 'Active Rewards', value: rewards.filter(function(r) { return r.is_active; }).length, color: '#6DBF7E', icon: Gift },
              ].map(function(stat) { return (
                <div key={stat.label} className="rounded-2xl p-4"
                  style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                  <p className="text-[10px] font-black uppercase mb-1" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.35)' }}>{stat.label}</p>
                  <p className="text-2xl font-black" style={{ fontFamily: 'Orbitron, monospace', color: stat.color }}>{stat.value}</p>
                </div>
              ); })}
            </div>
            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
              <p className="font-black text-sm mb-3" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: GOLD }}>Points Earn Rate</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { label: 'Watch (per min)', value: earnConfig.watch, icon: '⏱' },
                  { label: 'Message sent', value: earnConfig.message, icon: '💬' },
                  { label: 'Per $1 tipped', value: earnConfig.tip, icon: '💰' },
                  { label: 'Subscribe bonus', value: earnConfig.subscribe, icon: '⭐' },
                  { label: 'Reaction', value: earnConfig.reaction, icon: '❤️' },
                ].map(function(eItem) { return (
                  <div key={eItem.label} className="rounded-xl p-3 text-center"
                    style={{ background: 'rgba(255,255,255,0.04)' }}>
                    <span className="text-xl">{eItem.icon}</span>
                    <p className="text-lg font-black mt-1" style={{ fontFamily: 'Orbitron, monospace', color: '#D4AF37' }}>+{eItem.value}</p>
                    <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>{eItem.label}</p>
                  </div>
                ); })}
              </div>
            </div>
          </div>
        )}

        {/* Viewer View */}
        {tab === 'viewer' && !isOwnProgram && (
          <div className="rounded-2xl p-6" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.2)' }}>
            <div className="flex items-center gap-4 mb-4">
              <div className="w-16 h-16 rounded-full flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg, ' + GOLD + ', ' + CRIMSON + ')' }}>
                <Star className="w-8 h-8 text-white" />
              </div>
              <div>
                <p className="text-2xl font-black" style={{ fontFamily: 'Orbitron, monospace', color: '#D4AF37' }}>
                  {userPoints.toLocaleString()} pts
                </p>
                <p className="text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  {nextReward ? ((nextReward.points_required - userPoints).toLocaleString() + ' pts to ' + nextReward.name) : 'All rewards unlocked! 🎉'}
                </p>
              </div>
            </div>
            {nextReward && (
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span style={{ color: 'rgba(255,255,255,0.4)' }}>Progress to {nextReward.name}</span>
                  <span className="font-black" style={{ color: '#D4AF37' }}>{Math.round(progressToNext)}%</span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                  <motion.div initial={{ width: 0 }} animate={{ width: progressToNext + '%' }} transition={{ duration: 1, ease: 'easeOut' }}
                    className="h-full rounded-full" style={{ background: 'linear-gradient(90deg, ' + GOLD + ', #D4AF37)' }} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Rewards */}
        {tab === 'rewards' && (
          sortedRewards.length === 0 ? (
            <div className="text-center py-16 rounded-2xl" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
              <Gift className="w-12 h-12 mx-auto opacity-20 mb-3" style={{ color: GOLD }} />
              <p className="font-black uppercase text-xs" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.3)' }}>No rewards configured yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedRewards.map(function(r, i) {
                var canClaim = !isOwnProgram && userPoints >= r.points_required;
                return (
                  <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                    <div className="rounded-2xl p-4 flex items-center gap-4 transition-all"
                      style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid ' + (canClaim ? 'rgba(212,175,55,0.4)' : 'rgba(255,255,255,0.06)') }}>
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0"
                        style={{ background: TIER_COLORS[i % 5] + '20', border: '1px solid ' + TIER_COLORS[i % 5] + '40' }}>
                        {(REWARD_TYPES.find(function(rt) { return rt.id === r.reward_type; }) && REWARD_TYPES.find(function(rt) { return rt.id === r.reward_type; }).icon) || '🎁'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-black text-sm text-white" style={T}>{r.name}</p>
                          {!r.is_active && (
                            <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                              style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.3)' }}>
                              Inactive
                            </span>
                          )}
                        </div>
                        <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{r.description}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-black" style={{ color: TIER_COLORS[i % 5], fontFamily: 'Barlow Condensed, sans-serif' }}>{r.points_required.toLocaleString()} pts</span>
                          <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>{r.claimed_count || 0} claimed</span>
                        </div>
                      </div>
                      <div className="shrink-0">
                        {isOwnProgram ? (
                          <div className="flex gap-1.5 items-center">
                            <Toggle checked={r.is_active} onChange={function(v) { toggleRewardMutation.mutate({ id: r.id, is_active: v }); }} />
                            <button onClick={function() { deleteRewardMutation.mutate(r.id); }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
                              style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.25)', cursor: 'pointer' }}>
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ) : canClaim ? (
                          <button className="flex items-center gap-1 px-3 py-1.5 rounded-lg font-black uppercase text-[10px]"
                            style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: '#000', cursor: 'pointer' }}>
                            <Gift className="w-3 h-3" /> Redeem
                          </button>
                        ) : (
                          <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>{(r.points_required - userPoints).toLocaleString()} more</p>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )
        )}

        {/* Leaderboard */}
        {tab === 'leaderboard' && (
          <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <div className="px-5 py-4 flex items-center gap-2 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <Trophy className="w-4 h-4" style={{ color: GOLD }} />
              <p className="font-black text-sm text-white" style={T}>Top Viewers</p>
            </div>
            <div className="p-4 space-y-2">
              {leaderboard.slice(0, 50).map(function(l, i) { return (
                <div key={l.id} className="flex items-center gap-3 p-3 rounded-xl"
                  style={{ background: i < 3 ? 'rgba(212,175,55,0.05)' : 'rgba(255,255,255,0.02)', border: '1px solid ' + (i < 3 ? 'rgba(212,175,55,0.12)' : 'rgba(255,255,255,0.04)') }}>
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-black shrink-0"
                    style={{ background: i < 3 ? (TIER_COLORS[2 - i] + '20') : 'rgba(255,255,255,0.05)', color: i < 3 ? TIER_COLORS[2 - i] : 'rgba(255,255,255,0.4)' }}>
                    {i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white truncate" style={T}>{(l.user_id && l.user_id.slice(0, 8)) || 'Anonymous'}</p>
                    <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{l.watch_minutes || 0}min watched</p>
                  </div>
                  <p className="font-black text-sm" style={{ fontFamily: 'Orbitron, monospace', color: '#D4AF37' }}>{(l.points || 0).toLocaleString()} pts</p>
                </div>
              ); })}
              {leaderboard.length === 0 && <p className="text-center py-8" style={{ color: 'rgba(255,255,255,0.25)' }}>No viewers yet</p>}
            </div>
          </div>
        )}
      </div>

      {/* Add Reward Modal */}
      <AnimatePresence>
        {showRewardForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-40" style={{ background: 'rgba(0,0,0,0.7)' }}
              onClick={function() { setShowRewardForm(false); }} />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md rounded-2xl overflow-hidden z-50"
              style={{ background: 'rgba(8,11,24,0.98)', border: '1px solid rgba(212,175,55,0.25)' }}>
              <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
                <p className="font-black text-sm text-white" style={T}>Create Reward</p>
                <button onClick={function() { setShowRewardForm(false); }} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <input value={rewardForm.name} onChange={function(e) { setRewardForm(function(f) { return Object.assign({}, f, { name: e.target.value }); }); }}
                  placeholder="Reward name" style={inp} />
                <input value={rewardForm.description} onChange={function(e) { setRewardForm(function(f) { return Object.assign({}, f, { description: e.target.value }); }); }}
                  placeholder="Description" style={inp} />
                <input type="number" value={rewardForm.points_required}
                  onChange={function(e) { setRewardForm(function(f) { return Object.assign({}, f, { points_required: Number(e.target.value) }); }); }}
                  placeholder="Points required" style={inp} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {REWARD_TYPES.map(function(rt) { return (
                    <button key={rt.id} onClick={function() { setRewardForm(function(f) { return Object.assign({}, f, { reward_type: rt.id }); }); }}
                      style={{ padding: '6px 12px', borderRadius: 99, fontSize: 11, border: '1px solid ' + (rewardForm.reward_type === rt.id ? '#D4AF37' : 'rgba(255,255,255,0.1)'), background: rewardForm.reward_type === rt.id ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: rewardForm.reward_type === rt.id ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {rt.label}
                    </button>
                  ); })}
                </div>
                <input value={rewardForm.reward_value} onChange={function(e) { setRewardForm(function(f) { return Object.assign({}, f, { reward_value: e.target.value }); }); }}
                  placeholder="Reward value (badge name, code, etc.)" style={inp} />
                <button onClick={function() { createRewardMutation.mutate(Object.assign({}, rewardForm, { creator_id: (user && user.id) })); }}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-black uppercase text-sm mt-2"
                  style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: '#000', cursor: 'pointer' }}>
                  <Check className="w-4 h-4" /> Create Reward
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <SwanAIRecommendations roomId={null} currentLayout="loyalty" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      {(user && user.id) && <SubscriptionCard tier={'basic'} price={4.99} benefits={[]} communityId={null} creatorId={(user && user.id)} isSubscribed={false} />}
      {(user && user.id) && <TierSubscribeCard tier={null} currentSub={null} userId={user.id} creatorId={(user && user.id)} isHighlighted={false} />}
      <TierEditor open={showTierEditor} onClose={function() { setShowTierEditor(false); setEditingTier(null); }} creatorId={(user && user.id)} existing={editingTier} />
      <RewardShopEditor creatorId={(user && user.id)} />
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
