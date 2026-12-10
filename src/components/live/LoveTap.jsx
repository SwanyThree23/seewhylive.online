import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
var GOLD = '#FFB800';
var PINK = '#FF2040';
var GREEN = '#00FF88';
var PARTICLE_COLORS = [PINK, GOLD, '#FF2040', '#FFB800', '#E8003D'];
// Love taps are free reactions: show how many, never an amount of money.
function formatAmount(taps) {
  if (taps >= 1000) {
    return (taps / 1000).toFixed(1) + 'k ❤️';
  }
  return taps + ' ❤️';
}
export default function LoveTap({
  roomId,
  user,
  creatorId,
  creatorName
}) {
  var [particles, setParticles] = useState([]);
  var [popup, setPopup] = useState(null);
  var [localTotal, setLocalTotal] = useState(0);
  var [rapidMode, setRapidMode] = useState(false);
  var [showTooltip, setShowTooltip] = useState(false);
  var holdTimer = useRef(null);
  var rapidTimer = useRef(null);
  var popupIdRef = useRef(0);
  var {
    data: tips = []
  } = useQuery({
    queryKey: ['love-tap-tips', roomId],
    queryFn: function () {
      return base44.entities.TipAlert.filter({
        room_id: roomId
      });
    },
    enabled: !!roomId,
    refetchInterval: 5000
  });
  var remoteTotal = tips.reduce(function (sum, t) {
    return sum + (t.love_count || 1);
  }, 0);
  var totalTaps = remoteTotal + localTotal;
  var spawnParticles = useCallback(function () {
    var batch = Array.from({
      length: 5
    }, function (_, i) {
      return {
        id: Date.now() + i + Math.random(),
        color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)],
        size: 8 + Math.random() * 6,
        dx: Math.random() * 100 - 50,
        dy: -120 + (Math.random() * 80 - 40),
        delay: Math.random() * 0.2
      };
    });
    setParticles(function (prev) {
      return [...prev, ...batch];
    });
    setTimeout(function () {
      setParticles(function (prev) {
        return prev.filter(function (p) {
          return !batch.find(function (b) {
            return b.id === p.id;
          });
        });
      });
    }, 1200);
  }, []);
  var showPopup = useCallback(function () {
    popupIdRef.current += 1;
    var id = popupIdRef.current;
    setPopup(id);
    setTimeout(function () {
      return setPopup(function (cur) {
        return cur === id ? null : cur;
      });
    }, 900);
  }, []);
  var fireTap = useCallback(function () {
    navigator.vibrate && navigator.vibrate(30);
    spawnParticles();
    showPopup();
    setLocalTotal(function (prev) {
      return prev + 1;
    });
    if (roomId && user && user.id) {
      base44.entities.TipAlert.create({
        room_id: roomId,
        sender_id: user.id,
        creator_id: creatorId,
        amount_usd: 0,
        love_count: 1,
        message: 'love_tap'
      }).catch(function () {});
    }
  }, [roomId, user, creatorId, spawnParticles, showPopup]);
  var stopRapid = useCallback(function () {
    clearInterval(rapidTimer.current);
    clearTimeout(holdTimer.current);
    setRapidMode(false);
  }, []);
  var handlePointerDown = useCallback(function () {
    if (!user && user.id) return;
    holdTimer.current = setTimeout(function () {
      setRapidMode(true);
      fireTap();
      rapidTimer.current = setInterval(fireTap, 200);
    }, 1000);
  }, [user, fireTap]);
  var handlePointerUp = useCallback(function () {
    if (!user && user.id) {
      setShowTooltip(true);
      setTimeout(function () {
        return setShowTooltip(false);
      }, 2000);
      return;
    }
    if (!rapidMode) {
      clearTimeout(holdTimer.current);
      fireTap();
    }
    stopRapid();
  }, [user, rapidMode, fireTap, stopRapid]);
  var handlePointerLeave = useCallback(function () {
    stopRapid();
  }, [stopRapid]);
  useEffect(function () {
    return function () {
      clearTimeout(holdTimer.current);
      clearInterval(rapidTimer.current);
    };
  }, []);
  var disabled = !user && user.id;
  return <div style={{
    position: 'fixed',
    bottom: 100,
    left: 16,
    zIndex: 40,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4
  }}>

      <AnimatePresence>
        {particles.map(function (p) {
        return <motion.div key={p.id} initial={{
          y: 0,
          x: 0,
          opacity: 1,
          scale: 1
        }} animate={{
          y: p.dy,
          x: p.dx,
          opacity: 0,
          scale: 0.5
        }} transition={{
          duration: 1.0,
          ease: 'easeOut',
          delay: p.delay
        }} style={{
          position: 'absolute',
          bottom: 28,
          left: '50%',
          pointerEvents: 'none',
          userSelect: 'none',
          fontSize: p.size,
          color: p.color,
          lineHeight: 1
        }}>
            ♥
          </motion.div>;
      })}
      </AnimatePresence>

      <AnimatePresence>
        {popup !== null && <motion.div key={popup} initial={{
        opacity: 1,
        y: 0
      }} animate={{
        opacity: 0,
        y: -28
      }} exit={{
        opacity: 0
      }} transition={{
        duration: 0.8,
        ease: 'easeOut'
      }} style={{
        position: 'absolute',
        bottom: 68,
        left: '50%',
        transform: 'translateX(-50%)',
        fontSize: 13,
        fontWeight: 900,
        color: GREEN,
        fontFamily: 'Barlow Condensed, sans-serif',
        pointerEvents: 'none',
        whiteSpace: 'nowrap'
      }}>
            +1 ❤️
          </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {rapidMode && <motion.div initial={{
        opacity: 0,
        scale: 0.8
      }} animate={{
        opacity: 1,
        scale: 1
      }} exit={{
        opacity: 0,
        scale: 0.8
      }} transition={{
        duration: 0.2
      }} style={{
        position: 'absolute',
        bottom: 68,
        left: '50%',
        transform: 'translateX(-50%)',
        fontSize: 10,
        fontWeight: 900,
        color: PINK,
        fontFamily: 'Barlow Condensed, sans-serif',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        textTransform: 'uppercase',
        letterSpacing: '0.08em'
      }}>
            RAPID ♥
          </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {showTooltip && <motion.div initial={{
        opacity: 0,
        y: 4
      }} animate={{
        opacity: 1,
        y: 0
      }} exit={{
        opacity: 0
      }} transition={{
        duration: 0.2
      }} style={{
        position: 'absolute',
        bottom: 68,
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.85)',
        color: '#fff',
        fontSize: 11,
        fontFamily: 'Barlow Condensed, sans-serif',
        fontWeight: 700,
        padding: '4px 8px',
        borderRadius: 6,
        pointerEvents: 'none',
        whiteSpace: 'nowrap'
      }}>
            Sign in to send love
          </motion.div>}
      </AnimatePresence>

      <motion.button whileTap={{
      scale: disabled ? 1 : 1.2
    }} onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerLeave={handlePointerLeave} style={{
      width: 56,
      height: 56,
      borderRadius: '50%',
      background: `linear-gradient(135deg, ${PINK}, ${GOLD})`,
      border: 'none',
      cursor: disabled ? 'not-allowed' : 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: `0 4px 18px rgba(255,32,64,0.35)`,
      userSelect: 'none',
      opacity: disabled ? 0.4 : 1,
      touchAction: 'none'
    }}>
        <Heart style={{
        width: 28,
        height: 28,
        color: '#fff',
        fill: '#fff'
      }} />
      </motion.button>

      <div style={{
      textAlign: 'center',
      lineHeight: 1.3
    }}>
        <div style={{
        fontSize: 11,
        fontWeight: 900,
        color: GOLD,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          {formatAmount(totalTaps)}
        </div>
        {creatorName && <div style={{
        fontSize: 11,
        color: 'rgba(255,255,255,0.3)',
        fontFamily: 'Barlow Condensed, sans-serif',
        fontWeight: 700
      }}>
            free love for {creatorName}
          </div>}
      </div>
    </div>;
}