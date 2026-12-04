import React, { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
var EMOJIS = ['🔥', '❤️', '😂', '👏', '🎉', '😮', '💪', '🤩', '🙌', '😍', '🤯', '💯', '👀', '💀', '🫶', '⚡'];
var COOLDOWN_MS = 600;
var COUNT_TTL_MS = 5000;
var STREAK_THRESHOLD = 3; // taps within window to trigger burst

export default function EmojiReactionBar({
  roomId,
  userId,
  userName
}) {
  var [floaters, setFloaters] = useState([]);
  var [recentCounts, setRecentCounts] = useState({});
  var [cooldown, setCooldown] = useState({});
  var [streakEmoji, setStreakEmoji] = useState(null); // shows STREAK! badge
  var [hotEmoji, setHotEmoji] = useState(null); // most-tapped this session
  var idRef = useRef(0);
  var countTimers = useRef({});
  var streakTimers = useRef({});
  var streakCounts = useRef({}); // consecutive tap counter per emoji
  var sessionTotals = useRef({}); // all-time session counts

  var spawnFloaters = useCallback(function (emoji, count = 1) {
    var ids = Array.from({
      length: count
    }, function () {
      return ++idRef.current;
    });
    setFloaters(function (prev) {
      return [...prev, ...ids.map(function (id) {
        return {
          id,
          emoji,
          x: Math.random() * 80 - 40,
          scale: count > 1 ? 1.2 + Math.random() * 0.5 : 1
        };
      })];
    });
    ids.forEach(function (id) {
      return setTimeout(function () {
        return setFloaters(function (prev) {
          return prev.filter(function (f) {
            return f.id !== id;
          });
        });
      }, 1200);
    });
  }, []);
  var send = useCallback(async function (emoji) {
    if (cooldown[emoji]) return;

    // Set cooldown
    setCooldown(function (prev) {
      return {
        ...prev,
        [emoji]: true
      };
    });
    setTimeout(function () {
      return setCooldown(function (prev) {
        return {
          ...prev,
          [emoji]: false
        };
      });
    }, COOLDOWN_MS);

    // Track streak — reset timer on each tap
    streakCounts.current[emoji] = (streakCounts.current[emoji] || 0) + 1;
    if (streakTimers.current[emoji]) clearTimeout(streakTimers.current[emoji]);
    streakTimers.current[emoji] = setTimeout(function () {
      streakCounts.current[emoji] = 0;
    }, 1800);
    var streak = streakCounts.current[emoji];
    var isBurst = streak >= STREAK_THRESHOLD && streak % STREAK_THRESHOLD === 0;

    // Floater animation — burst on streak milestone
    spawnFloaters(emoji, isBurst ? 6 : 1);
    if (isBurst) {
      setStreakEmoji(emoji);
      setTimeout(function () {
        return setStreakEmoji(null);
      }, 1200);
    }

    // Session totals → update hot emoji
    sessionTotals.current[emoji] = (sessionTotals.current[emoji] || 0) + 1;
    var top = Object.entries(sessionTotals.current).sort(function (a, b) {
      return b[1] - a[1];
    })[0];
    setHotEmoji(top && top[0] || null);

    // Bump recent count, clear after TTL
    setRecentCounts(function (prev) {
      return {
        ...prev,
        [emoji]: (prev[emoji] || 0) + 1
      };
    });
    if (countTimers.current[emoji]) clearTimeout(countTimers.current[emoji]);
    countTimers.current[emoji] = setTimeout(function () {
      setRecentCounts(function (prev) {
        var next = {
          ...prev
        };
        delete next[emoji];
        return next;
      });
    }, COUNT_TTL_MS);
    if (roomId && userId) {
      try {
        await base44.entities.Message.create({
          room_id: roomId,
          user_id: userId,
          user_name: userName || 'Viewer',
          content: emoji,
          user_color: 'rgba(255,184,0,0.9)'
        });
      } catch {}
    }
  }, [cooldown, roomId, userId, userName]);
  var rows = [EMOJIS.slice(0, 8), EMOJIS.slice(8)];
  var totalSent = Object.values(sessionTotals.current).reduce(function (s, v) {
    return s + v;
  }, 0);
  return <div className="relative px-2 py-1.5 border-t border-white/5" style={{
    background: 'rgba(3,3,10,0.6)'
  }}>
      {/* Two-row grid on narrow screens, single row on wider */}
      <div className="hidden" style={{
      display: 'none'
    }} />
      <div className="flex flex-col gap-1 sm:hidden">
        {rows.map(function (row, ri) {
        return <div key={ri} className="flex items-center gap-1">
            {row.map(function (emoji) {
            return <EmojiButton key={emoji} emoji={emoji} count={recentCounts[emoji] || 0} disabled={!!cooldown[emoji]} onSend={send} isHot={emoji === hotEmoji} />;
          })}
          </div>;
      })}
      </div>
      <div className="hidden sm:flex items-center gap-1 overflow-x-auto" style={{
      scrollbarWidth: 'none'
    }}>
        {EMOJIS.map(function (emoji) {
        return <EmojiButton key={emoji} emoji={emoji} count={recentCounts[emoji] || 0} disabled={!!cooldown[emoji]} onSend={send} isHot={emoji === hotEmoji} />;
      })}
      </div>

      {/* Floating animations */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <AnimatePresence>
          {floaters.map(function (f) {
          return <motion.div key={f.id} initial={{
            y: 0,
            opacity: 1
          }} animate={{
            y: -60,
            opacity: 0
          }} transition={{
            duration: 1,
            ease: 'easeOut'
          }} className="absolute bottom-1 text-xl" style={{
            left: `calc(50% + ${f.x}px)`,
            fontSize: `${((f.scale || 1) * 1.25).toFixed(2)}rem`
          }}>
              {f.emoji}
            </motion.div>;
        })}
        </AnimatePresence>
      </div>
      {/* Session total */}
      {totalSent > 0 && <div className="absolute top-1 right-2 pointer-events-none">
          <span className="text-[9px] font-mono" style={{
        color: 'rgba(255,184,0,0.4)'
      }}>
            {totalSent} sent{hotEmoji ? ` · ${hotEmoji} hot` : ''}
          </span>
        </div>}

      {/* Streak badge */}
      <AnimatePresence>
        {streakEmoji && <motion.div key="streak" initial={{
        scale: 0,
        opacity: 0
      }} animate={{
        scale: 1,
        opacity: 1
      }} exit={{
        scale: 0,
        opacity: 0
      }} className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <div className="flex items-center gap-1 px-3 py-1 rounded-full" style={{
          background: 'rgba(255,184,0,0.25)',
          border: '1px solid rgba(255,184,0,0.6)',
          backdropFilter: 'blur(4px)'
        }}>
              <span className="text-lg">{streakEmoji}</span>
              <span style={{
            fontSize: 11,
            fontWeight: 900,
            color: '#FFB800',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>STREAK!</span>
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}
function EmojiButton({
  emoji,
  count,
  disabled,
  onSend,
  isHot
}) {
  return <div className="relative shrink-0">
      {count > 0 && <motion.div initial={{
      scale: 0,
      opacity: 0
    }} animate={{
      scale: 1,
      opacity: 1
    }} exit={{
      scale: 0,
      opacity: 0
    }} className="absolute -top-2 -right-1 z-10 pointer-events-none" style={{
      background: '#FFB800',
      color: '#000',
      fontSize: 8,
      fontWeight: 900,
      borderRadius: 999,
      padding: '1px 4px',
      lineHeight: 1.4,
      fontFamily: 'Barlow Condensed, sans-serif'
    }}>
          +{count}
        </motion.div>}
      <motion.button whileTap={{
      scale: 0.75
    }} onClick={function () {
      return onSend(emoji);
    }} disabled={disabled} className="w-8 h-8 rounded-lg flex items-center justify-center text-lg transition-all" style={{
      background: isHot ? 'rgba(255,184,0,0.08)' : disabled ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.04)',
      border: `1px solid ${isHot ? 'rgba(255,184,0,0.5)' : disabled ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.08)'}`,
      opacity: disabled ? 0.4 : 1,
      cursor: disabled ? 'not-allowed' : 'pointer',
      boxShadow: isHot ? '0 0 8px rgba(255,184,0,0.3)' : undefined
    }} onMouseEnter={function (e) {
      if (!disabled) e.currentTarget.style.borderColor = 'rgba(255,184,0,0.5)';
    }} onMouseLeave={function (e) {
      e.currentTarget.style.borderColor = disabled ? 'rgba(255,255,255,0.04)' : isHot ? 'rgba(255,184,0,0.5)' : 'rgba(255,255,255,0.08)';
    }}>
        {emoji}
      </motion.button>
    </div>;
}