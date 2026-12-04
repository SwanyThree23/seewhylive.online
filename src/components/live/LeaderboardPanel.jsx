import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Trophy, TrendingUp, TrendingDown, Minus } from 'lucide-react';
var G = '#FFB800';
var BG = '#03030A';
var PANEL = '#0D1022';
var BORDER = 'rgba(255,184,0,0.18)';
var BADGE_ICONS = {
  super_fan: '⭐',
  top_supporter: '💎',
  raid_master: '⚔️',
  poll_champion: '📊',
  chat_legend: '💬',
  watch_streak: '🔥',
  gifter: '🎁',
  first_subscriber: '👑',
  big_tipper: '💸',
  hype_train: '⚡',
  night_owl: '🦉',
  co_streamer: '🤝',
  battle_winner: '⚔️',
  early_bird: '🐦',
  combo_king: '🔥'
};
var RANK_MEDALS = ['👑', '🥈', '🥉'];
var RAID_MEDALS = ['⚔️', '🔱', '⚡'];
var ACTIVE_MEDALS = ['🔥', '💫', '⭐'];
var TIME_RANGES = [{
  id: 'stream',
  label: 'This Stream'
}, {
  id: 'alltime',
  label: 'All Time'
}];
function RankChange({
  change
}) {
  if (change > 0) return <span className="flex items-center gap-0.5 text-[9px] font-bold text-[#00FF88]"><TrendingUp className="w-2.5 h-2.5" />+{change}</span>;
  if (change < 0) return <span className="flex items-center gap-0.5 text-[9px] font-bold text-[#FF2040]"><TrendingDown className="w-2.5 h-2.5" />{change}</span>;
  return <span className="text-[9px] font-bold text-white/20"><Minus className="w-2.5 h-2.5" /></span>;
}
function LeaderRow({
  item,
  idx,
  medals,
  subLine,
  showRankChange,
  isCurrentUser
}) {
  var isFirst = idx === 0;
  return <motion.div key={item.id || item.creator_id || idx} initial={{
    opacity: 0,
    x: -10
  }} animate={{
    opacity: 1,
    x: 0
  }} transition={{
    delay: idx * 0.04
  }} className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{
    background: isFirst ? `${G}10` : isCurrentUser ? 'rgba(0,255,136,0.08)' : 'rgba(255,255,255,0.03)',
    border: isFirst ? `1px solid ${G}25` : isCurrentUser ? '1px solid rgba(0,255,136,0.3)' : '1px solid transparent'
  }}>
      <div className="flex items-center justify-center w-6 h-6 shrink-0 rounded-lg text-xs font-bold" style={{
      background: isFirst ? `${G}25` : `${G}12`,
      color: G
    }}>
        {idx < 3 ? medals[idx] : idx + 1}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-white truncate">{item.display_name || item.creator_name || `User ${(item.user_id || '').slice(0, 8)}`}</p>
        <p className="text-[10px] truncate" style={{
        color: isFirst ? G : 'rgba(0,255,136,0.8)'
      }}>{subLine}</p>
      </div>
      {isCurrentUser && <span className="text-[9px] font-bold text-[#00FF88] shrink-0">you</span>}
      {showRankChange && <RankChange change={item.rank_change != null ? item.rank_change : 0} />}
    </motion.div>;
}
var TABS = [{
  id: 'supporters',
  label: '💎 Supporters'
}, {
  id: 'chatters',
  label: '💬 Chatters'
}, {
  id: 'raiders',
  label: '⚔️ Raiders'
}, {
  id: 'active',
  label: '🔥 Active'
}, {
  id: 'badges',
  label: '🏅 Badges'
}];
export default function LeaderboardPanel({
  roomId,
  currentUserId
}) {
  var [activeTab, setActiveTab] = useState(function () {
    try {
      return localStorage.getItem('leader_tab') || 'supporters';
    } catch {
      return 'supporters';
    }
  });
  var [timeRange, setTimeRange] = useState(function () {
    try {
      return localStorage.getItem('leader_time_range') || 'stream';
    } catch {
      return 'stream';
    }
  });
  var prevRanksRef = useRef({});
  var addRankChanges = function (items, key) {
    var prev = prevRanksRef.current[key] || {};
    var result = items.map(function (item, idx) {
      var id = item.user_id || item.creator_id || idx;
      var was = prev[id];
      return {
        ...item,
        rank_change: was != null ? was - idx : 0
      };
    });
    var next = {};
    items.forEach(function (item, idx) {
      next[item.user_id || item.creator_id || idx] = idx;
    });
    prevRanksRef.current = {
      ...prevRanksRef.current,
      [key]: next
    };
    return result;
  };
  var {
    data: rawSupporters
  } = useQuery({
    queryKey: ['topSupporters', roomId, timeRange],
    queryFn: function () {
      return base44.entities.ViewerPoints.filter({
        room_id: roomId
      }, '-tips_sent_count', 10);
    },
    refetchInterval: 30000
  });
  var topSupporters = rawSupporters ? addRankChanges(rawSupporters, 'supporters') : [];
  var {
    data: rawChatters
  } = useQuery({
    queryKey: ['topChatters', roomId, timeRange],
    queryFn: function () {
      return base44.entities.ViewerPoints.filter({
        room_id: roomId
      }, '-message_count', 10);
    },
    refetchInterval: 30000
  });
  var topChatters = rawChatters ? addRankChanges(rawChatters, 'chatters') : [];
  var {
    data: rawRaiders
  } = useQuery({
    queryKey: ['topRaiders', roomId],
    queryFn: async function () {
      var raids = await base44.entities.RaidEvent.filter({
        from_room_id: roomId,
        status: 'completed'
      }, '-viewer_count_sent', 10);
      var grouped = {};
      raids.forEach(function (raid) {
        if (!grouped[raid.from_creator_id]) {
          grouped[raid.from_creator_id] = {
            creator_id: raid.from_creator_id,
            creator_name: raid.from_creator_username,
            total_viewers: 0,
            raid_count: 0
          };
        }
        grouped[raid.from_creator_id].total_viewers += raid.viewer_count_sent;
        grouped[raid.from_creator_id].raid_count += 1;
      });
      return Object.values(grouped).sort(function (a, b) {
        return b.total_viewers - a.total_viewers;
      }).slice(0, 10);
    },
    refetchInterval: 60000
  });
  var topRaiders = rawRaiders ? addRankChanges(rawRaiders, 'raiders') : [];
  var {
    data: rawActive
  } = useQuery({
    queryKey: ['activeViewers', roomId, timeRange],
    queryFn: function () {
      return base44.entities.ViewerPoints.filter({
        room_id: roomId
      }, '-watch_minutes', 10);
    },
    refetchInterval: 30000
  });
  var activeViewers = rawActive ? addRankChanges(rawActive, 'active') : [];
  var {
    data: badges
  } = useQuery({
    queryKey: ['recentBadges', roomId],
    queryFn: function () {
      return base44.entities.EngagementBadge.filter({
        creator_id: roomId
      }, '-awarded_at', 8);
    },
    refetchInterval: 30000
  });
  var totals = {
    supporters: topSupporters.reduce(function (s, v) {
      return s + (v.tips_sent_count || 0);
    }, 0),
    chatters: topChatters.reduce(function (s, v) {
      return s + (v.message_count || 0);
    }, 0),
    raiders: topRaiders.reduce(function (s, r) {
      return s + r.total_viewers;
    }, 0),
    active: activeViewers.reduce(function (s, v) {
      return s + (v.points || 0);
    }, 0)
  };
  var renderContent = function () {
    switch (activeTab) {
      case 'supporters':
        {
          var myEntry = currentUserId ? topSupporters.find(function (v) {
            return (v.user_id || v.id) === currentUserId;
          }) : null;
          var rows = topSupporters.length ? topSupporters.map(function (v, i) {
            return <LeaderRow key={v.id || i} item={v} idx={i} medals={RANK_MEDALS} subLine={`${v.tips_sent_count || 0} tips`} showRankChange isCurrentUser={(v.user_id || v.id) === currentUserId} />;
          }) : [<Empty key="empty" />];
          if (currentUserId && !myEntry && topSupporters.length >= 10) rows.push(<div key="you-sep" className="border-t border-white/5 my-1" />, <LeaderRow key="you" item={{
            user_id: currentUserId,
            tips_sent_count: 0
          }} idx={topSupporters.length} medals={RANK_MEDALS} subLine="0 tips" showRankChange={false} isCurrentUser />);
          return rows;
        }
      case 'chatters':
        {
          var myEntry = currentUserId ? topChatters.find(function (v) {
            return (v.user_id || v.id) === currentUserId;
          }) : null;
          var rows = topChatters.length ? topChatters.map(function (v, i) {
            return <LeaderRow key={v.id || i} item={v} idx={i} medals={['💬', '🗣️', '📢']} subLine={`${v.message_count || 0} messages`} showRankChange isCurrentUser={(v.user_id || v.id) === currentUserId} />;
          }) : [<Empty key="empty" />];
          if (currentUserId && !myEntry && topChatters.length >= 10) rows.push(<div key="you-sep" className="border-t border-white/5 my-1" />, <LeaderRow key="you" item={{
            user_id: currentUserId,
            message_count: 0
          }} idx={topChatters.length} medals={['💬', '🗣️', '📢']} subLine="0 messages" showRankChange={false} isCurrentUser />);
          return rows;
        }
      case 'raiders':
        return topRaiders.length ? topRaiders.map(function (r, i) {
          return <LeaderRow key={r.creator_id || i} item={{
            ...r,
            display_name: r.creator_name
          }} idx={i} medals={RAID_MEDALS} subLine={`${r.total_viewers} viewers · ${r.raid_count} raids`} showRankChange isCurrentUser={r.creator_id === currentUserId} />;
        }) : <Empty />;
      case 'active':
        {
          var myEntry = currentUserId ? activeViewers.find(function (v) {
            return (v.user_id || v.id) === currentUserId;
          }) : null;
          var rows = activeViewers.length ? activeViewers.map(function (v, i) {
            return <LeaderRow key={v.id || i} item={v} idx={i} medals={ACTIVE_MEDALS} subLine={`${Math.round(v.watch_minutes || 0)}m · ${v.points || 0} pts`} showRankChange isCurrentUser={(v.user_id || v.id) === currentUserId} />;
          }) : [<Empty key="empty" />];
          if (currentUserId && !myEntry && activeViewers.length >= 10) rows.push(<div key="you-sep" className="border-t border-white/5 my-1" />, <LeaderRow key="you" item={{
            user_id: currentUserId,
            watch_minutes: 0,
            points: 0
          }} idx={activeViewers.length} medals={ACTIVE_MEDALS} subLine="0m · 0 pts" showRankChange={false} isCurrentUser />);
          return rows;
        }
      case 'badges':
        return badges && badges.length ? <div className="grid grid-cols-4 gap-2">
            {badges.map(function (badge, idx) {
            return <motion.div key={badge.id} initial={{
              opacity: 0,
              scale: 0.8
            }} animate={{
              opacity: 1,
              scale: 1
            }} transition={{
              delay: idx * 0.05
            }} className="flex flex-col items-center p-2 rounded-lg text-center" style={{
              background: 'rgba(255,255,255,0.03)',
              border: `1px solid ${BORDER}`
            }}>
                <div className="text-xl mb-1">{BADGE_ICONS[badge.badge_type] || '🏅'}</div>
                <p className="text-[10px] font-bold text-white truncate leading-tight">{badge.title || badge.badge_type && badge.badge_type.replace(/_/g, ' ')}</p>
              </motion.div>;
          })}
          </div> : <Empty />;
      default:
        return null;
    }
  };
  var showTimeRange = ['supporters', 'chatters', 'active'].includes(activeTab);
  return <div className="rounded-lg overflow-hidden" style={{
    background: BG,
    border: `1px solid ${BORDER}`
  }}>
      {/* Header */}
      <div className="px-3 pt-3 pb-0" style={{
      background: PANEL,
      borderBottom: `1px solid ${BORDER}`
    }}>
        <div className="flex items-center gap-2 mb-2">
          <Trophy className="w-4 h-4" style={{
          color: G
        }} />
          <h3 className="text-xs font-bold uppercase flex-1" style={{
          color: G,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
            Engagement Hub
          </h3>
          {showTimeRange && <div className="flex gap-1">
              {TIME_RANGES.map(function (r) {
            return <button key={r.id} onClick={function () {
              setTimeRange(r.id);
              try {
                localStorage.setItem('leader_time_range', r.id);
              } catch {}
            }} className="px-1.5 py-0.5 rounded text-[9px] font-bold transition-all" style={timeRange === r.id ? {
              background: `${G}20`,
              color: G
            } : {
              color: 'rgba(255,255,255,0.3)'
            }}>
                  {r.label}
                </button>;
          })}
            </div>}
        </div>

        {/* Tabs */}
        <div className="flex gap-0.5 overflow-x-auto pb-0.5 scrollbar-hide">
          {TABS.map(function (tab) {
          return <button key={tab.id} onClick={function () {
            setActiveTab(tab.id);
            try {
              localStorage.setItem('leader_tab', tab.id);
            } catch {}
          }} className="shrink-0 px-2 py-1.5 rounded-t text-[10px] font-bold transition-all whitespace-nowrap" style={{
            background: activeTab === tab.id ? `${G}20` : 'rgba(255,255,255,0.03)',
            color: activeTab === tab.id ? G : 'rgba(255,255,255,0.4)',
            borderBottom: activeTab === tab.id ? `2px solid ${G}` : '2px solid transparent'
          }}>
              {tab.label}
              {totals[tab.id] != null && totals[tab.id] > 0 && <span className="ml-1 text-[9px] font-mono" style={{
              color: activeTab === tab.id ? G : 'rgba(255,255,255,0.2)'
            }}>
                  {totals[tab.id].toLocaleString()}
                </span>}
            </button>;
        })}
        </div>
      </div>

      {/* Content */}
      <AnimatePresence mode="wait">
        <motion.div key={activeTab} initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="px-3 py-3 max-h-80 overflow-y-auto space-y-1.5">
          {renderContent()}
        </motion.div>
      </AnimatePresence>
    </div>;
}
function Empty() {
  return <div className="py-8 text-center text-[10px] text-white/20">
      No data yet
    </div>;
}