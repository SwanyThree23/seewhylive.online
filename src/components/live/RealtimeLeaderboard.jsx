import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { Trophy } from 'lucide-react';
var G = '#FFB800';
export default function RealtimeLeaderboard({
  roomId,
  creatorId
}) {
  var [leaderboard, setLeaderboard] = useState([]);
  var [timeRange, setTimeRange] = useState(function () {
    try {
      return localStorage.getItem('leaderboard_range') || 'live';
    } catch {
      return 'live';
    }
  });
  var [loading, setLoading] = useState(false);
  var [rankDeltas, setRankDeltas] = useState({});
  var prevRanks = useRef({});
  useEffect(function () {
    var fetchLeaderboard = async function () {
      setLoading(true);
      try {
        var sortField = timeRange === 'all-time' ? '-lifetime_points' : '-points';
        var entries = await base44.entities.ViewerPoints.filter({}, sortField, 10);
        var newEntries = entries || [];
        var deltas = {};
        newEntries.forEach(function (e, idx) {
          var prev = prevRanks.current[e.user_id];
          if (prev !== undefined && prev !== idx) {
            deltas[e.user_id] = prev > idx ? 'up' : 'down';
          }
          prevRanks.current[e.user_id] = idx;
        });
        setRankDeltas(deltas);
        setLeaderboard(newEntries);
      } catch (error) {}
      setLoading(false);
    };
    fetchLeaderboard();
    var interval = setInterval(fetchLeaderboard, 5000);
    return function () {
      return clearInterval(interval);
    };
  }, [roomId, timeRange]);
  return <div className="p-3 rounded-lg space-y-2" style={{
    background: 'rgba(3,3,10,0.95)',
    border: `1px solid ${G}20`
  }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4" style={{
          color: G
        }} />
          <span className="text-xs font-bold uppercase tracking-wider" style={{
          color: G
        }}>Leaderboard</span>
        </div>
        <div className="flex gap-1">
          {['live', 'session', 'all-time'].map(function (range) {
          return <button key={range} onClick={function () {
            setTimeRange(range);
            try {
              localStorage.setItem('leaderboard_range', range);
            } catch {}
          }} className="px-2 py-1 text-[10px] font-bold rounded transition-all" style={{
            background: timeRange === range ? `${G}20` : 'rgba(255,255,255,0.03)',
            color: timeRange === range ? G : 'rgba(255,255,255,0.4)'
          }}>
              {range === 'live' ? 'Live' : range === 'session' ? 'Session' : 'All Time'}
            </button>;
        })}
        </div>
      </div>

      {/* List */}
      <div className="space-y-1">
        <AnimatePresence mode="popLayout">
          {leaderboard.map(function (entry, idx) {
          return <motion.div key={entry.id} layout initial={{
            opacity: 0,
            x: -20
          }} animate={{
            opacity: 1,
            x: 0
          }} exit={{
            opacity: 0,
            x: 20
          }} className="flex items-center justify-between p-2 rounded text-xs" style={{
            background: idx === 0 ? `${G}12` : 'rgba(255,255,255,0.03)',
            borderLeft: idx === 0 ? `2px solid ${G}` : '2px solid transparent'
          }}>
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <span className="font-black shrink-0" style={{
                color: idx === 0 ? G : 'rgba(255,255,255,0.5)',
                minWidth: 20,
                fontSize: idx < 3 ? 14 : 11
              }}>
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                </span>
                {rankDeltas[entry.user_id] === 'up' && <span style={{
                fontSize: 9,
                color: '#00FF88',
                fontWeight: 900
              }}>↑</span>}
                {rankDeltas[entry.user_id] === 'down' && <span style={{
                fontSize: 9,
                color: '#FF2040',
                fontWeight: 900
              }}>↓</span>}
                <span className="text-white/70 truncate">{entry.user_name || `User ${entry.user_id.slice(0, 4)}`}</span>
              </div>
              <motion.span animate={{
              scale: [1, 1.1, 1]
            }} transition={{
              duration: 0.5,
              repeat: Infinity,
              repeatDelay: 2
            }} className="font-bold" style={{
              color: idx === 0 ? G : '#FFB800'
            }}>
                {entry.points}
              </motion.span>
            </motion.div>;
        })}
        </AnimatePresence>

        {leaderboard.length === 0 && <div className="text-center py-3 text-[10px] text-white/30">
            {loading ? 'Loading...' : 'No activity yet'}
          </div>}
      </div>

      {/* Info */}
      <div className="text-[11px] text-white/20 pt-1 border-t border-white/10">
        Real-time points tracking · Tips, subs, polls, interactions
      </div>
    </div>;
}