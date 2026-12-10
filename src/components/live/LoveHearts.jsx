import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
var GOLD = '#FFB800';
var HEART_EMOJIS = ['❤️', '💛', '💜', '💙', '💚', '🧡'];
var MILESTONES = [50, 100, 500, 1000];
export default function LoveHearts({
  roomId,
  currentUser,
  creatorId
}) {
  var [floaters, setFloaters] = useState([]);
  var [popup, setPopup] = useState(null);
  var [milestone, setMilestone] = useState(null);
  var [tapStreak, setTapStreak] = useState(0);
  var holdTimer = useRef(null);
  var holdFired = useRef(false);
  var streakTimer = useRef(null);
  var prevTotal = useRef(0);
  var {
    data: tips = []
  } = useQuery({
    queryKey: ['love-tips', roomId],
    queryFn: function () {
      return base44.entities.TipAlert.filter({
        room_id: roomId,
        message: 'love_tap'
      });
    },
    enabled: !!roomId,
    refetchInterval: 5000
  });
  var totalLove = tips.reduce(function (sum, t) {
    return sum + (t.love_count || 1);
  }, 0);

  // Milestone detection
  useEffect(function () {
    var prev = prevTotal.current;
    var crossed = MILESTONES.find(function (m) {
      return prev < m && totalLove >= m;
    });
    if (crossed) {
      setMilestone(crossed);
      setTimeout(function () {
        setMilestone(null);
      }, 2500);
    }
    prevTotal.current = totalLove;
  }, [totalLove]);
  var spawnHearts = useCallback(function (count) {
    var batch = Array.from({
      length: count
    }, function (_, i) {
      return {
        id: Date.now() + i,
        emoji: HEART_EMOJIS[Math.floor(Math.random() * HEART_EMOJIS.length)],
        x: Math.random() * 80 - 40
      };
    });
    setFloaters(function (prev) {
      return [...prev, ...batch];
    });
    setTimeout(function () {
      setFloaters(function (prev) {
        return prev.filter(function (f) {
          return !batch.find(function (b) {
            return b.id === f.id;
          });
        });
      });
    }, 1300);
  }, []);
  var sendLove = useCallback(async function (amount) {
    spawnHearts(Math.min(amount === 10 ? 5 : 3, 5));
    var id = Date.now();

    // Tap streak tracking
    clearTimeout(streakTimer.current);
    setTapStreak(function (c) {
      return c + 1;
    });
    streakTimer.current = setTimeout(function () {
      setTapStreak(0);
    }, 2000);
    setPopup({
      id,
      text: amount === 10 ? '+10 💛' : '+1 💛'
    });
    setTimeout(function () {
      setPopup(function (p) {
        return p && p.id === id ? null : p;
      });
    }, 1000);
    if (!roomId || !currentUser) return;
    await base44.entities.TipAlert.create({
      room_id: roomId,
      sender_id: currentUser && currentUser.id,
      sender_name: currentUser && currentUser.full_name || currentUser && currentUser.email,
      creator_id: creatorId,
      amount_usd: 0,   // free reaction, not money
      love_count: amount,
      message: 'love_tap',
      animation_type: 'hearts'
    }).catch(function () {});
  }, [roomId, currentUser, creatorId, spawnHearts]);
  var handlePointerDown = function () {
    holdFired.current = false;
    holdTimer.current = setTimeout(function () {
      holdFired.current = true;
      sendLove(10);
    }, 2000);
  };
  var handlePointerUp = function () {
    clearTimeout(holdTimer.current);
    if (!holdFired.current) sendLove(1);
  };
  return <div style={{
    position: 'fixed',
    bottom: 100,
    right: 16,
    zIndex: 40,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4
  }}>
      <AnimatePresence>
        {floaters.map(function (f) {
        return <motion.div key={f.id} initial={{
          y: 0,
          opacity: 1,
          scale: 1,
          x: 0
        }} animate={{
          y: -180,
          opacity: 0,
          scale: 1.4,
          x: f.x
        }} transition={{
          duration: 1.2,
          ease: 'easeOut'
        }} style={{
          position: 'absolute',
          bottom: 56,
          fontSize: 22,
          pointerEvents: 'none',
          userSelect: 'none'
        }}>
            {f.emoji}
          </motion.div>;
      })}
      </AnimatePresence>

      <AnimatePresence>
        {popup && <motion.div key={popup.id} initial={{
        opacity: 1,
        y: 0
      }} animate={{
        opacity: 0,
        y: -24
      }} exit={{
        opacity: 0
      }} transition={{
        duration: 1
      }} style={{
        position: 'absolute',
        bottom: 60,
        right: 0,
        fontSize: 13,
        fontWeight: 900,
        color: GOLD,
        fontFamily: 'Barlow Condensed, sans-serif',
        pointerEvents: 'none',
        whiteSpace: 'nowrap'
      }}>
            {popup.text}
          </motion.div>}
      </AnimatePresence>

      {/* Milestone flash */}
      <AnimatePresence>
        {milestone && <motion.div initial={{
        opacity: 0,
        scale: 0.7,
        y: 10
      }} animate={{
        opacity: 1,
        scale: 1,
        y: 0
      }} exit={{
        opacity: 0,
        scale: 1.2,
        y: -20
      }} transition={{
        type: 'spring',
        stiffness: 400,
        damping: 20
      }} style={{
        position: 'absolute',
        bottom: 70,
        right: 0,
        fontSize: 11,
        fontWeight: 900,
        color: '#fff',
        background: GOLD,
        borderRadius: 99,
        padding: '2px 10px',
        fontFamily: 'Barlow Condensed, sans-serif',
        whiteSpace: 'nowrap',
        pointerEvents: 'none'
      }}>
            🎉 {milestone} loves!
          </motion.div>}
      </AnimatePresence>

      {/* Combo streak badge */}
      <AnimatePresence>
        {tapStreak >= 3 && <motion.div initial={{
        opacity: 0,
        scale: 0.8
      }} animate={{
        opacity: 1,
        scale: 1
      }} exit={{
        opacity: 0
      }} style={{
        fontSize: 10,
        fontWeight: 900,
        color: '#FF2040',
        background: 'rgba(255,32,64,0.15)',
        border: '1px solid rgba(255,32,64,0.4)',
        borderRadius: 99,
        padding: '1px 8px',
        fontFamily: 'Barlow Condensed, sans-serif',
        pointerEvents: 'none'
      }}>
            ×{tapStreak} COMBO
          </motion.div>}
      </AnimatePresence>

      {totalLove > 0 && <div style={{
      fontSize: 12,
      fontWeight: 900,
      color: GOLD,
      fontFamily: 'Barlow Condensed, sans-serif',
      lineHeight: 1
    }}>
          {totalLove >= 1000 ? (totalLove / 1000).toFixed(1) + 'k' : totalLove}
        </div>}

      <motion.button whileTap={{
      scale: 1.25
    }} onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerLeave={function () {
      return clearTimeout(holdTimer.current);
    }} style={{
      width: 48,
      height: 48,
      borderRadius: '50%',
      background: `linear-gradient(135deg, ${GOLD}, #B8960C)`,
      border: 'none',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: 22,
      boxShadow: '0 4px 16px rgba(255,184,0,0.4)',
      userSelect: 'none'
    }}>
        ❤️
      </motion.button>
    </div>;
}