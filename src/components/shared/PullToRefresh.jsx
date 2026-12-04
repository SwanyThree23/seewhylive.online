import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';

var GOLD = '#FFB800';

export default function PullToRefresh({ onRefresh, children, threshold = 80, maxPull = 120 }) {
  var [pullY, setPullY] = useState(0);
  var [refreshing, setRefreshing] = useState(false);
  var startY = useRef(0);
  var pulling = useRef(false);

  function onTouchStart(e) {
    if (window.scrollY > 0) { pulling.current = false; return; }
    startY.current = e.touches[0].clientY;
    pulling.current = true;
  }
  function onTouchMove(e) {
    if (!pulling.current || window.scrollY > 0) return;
    var dy = e.touches[0].clientY - startY.current;
    if (dy > 0) {
      e.preventDefault();
      setPullY(Math.min(dy * 0.45, maxPull));
    }
  }
  async function onTouchEnd() {
    if (!pulling.current) { setPullY(0); return; }
    pulling.current = false;
    if (pullY >= threshold && !refreshing) {
      setRefreshing(true);
      setPullY(threshold);
      try { if (onRefresh) await onRefresh(); } catch {}
      setRefreshing(false);
    }
    setPullY(0);
  }

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <motion.div
        style={{ height: pullY, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
        {pullY > 10 && (
          <motion.div
            animate={refreshing ? { rotate: 360 } : { rotate: pullY * 4 }}
            transition={refreshing ? { repeat: Infinity, duration: 0.6, ease: 'linear' } : {}}
            style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid rgba(255,184,0,0.3)', borderTopColor: GOLD }}
          />
        )}
      </motion.div>
      {children}
    </div>
  );
}
