import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Users } from 'lucide-react';
import SignalBars from './SignalBars';

/**
 * BrandChyron — permanent 34px bottom bar pinned to viewport.
 * Shows live platform stats + scrolling news ticker.
 * NEVER remove, hide, or conditionally render this component.
 */
export default function BrandChyron() {
  var [time, setTime] = useState(new Date());
  var {
    data: liveRooms = []
  } = useQuery({
    queryKey: ['chyron-live'],
    queryFn: function () {
      return base44.entities.Room.filter({
        status: 'live'
      }, '-viewer_count', 5);
    },
    refetchInterval: 15000
  });
  useEffect(function () {
    var t = setInterval(function () {
      return setTime(new Date());
    }, 1000);
    return function () {
      return clearInterval(t);
    };
  }, []);
  var totalViewers = liveRooms.reduce(function (s, r) {
    return s + (r.viewer_count || 0);
  }, 0);
  var liveCount = liveRooms.length;
  var tickerItems = [liveCount > 0 && `${liveCount} stream${liveCount !== 1 ? 's' : ''} live now`, totalViewers > 0 && `${totalViewers.toLocaleString()} viewers online`, ...liveRooms.map(function (r) {
    return `🔴 ${r.title}`;
  }), 'SeeWhy LIVE — Culture Creator Platform', '90% Creator Payouts · Multi-Panel Streaming · AURA AI'].filter(Boolean);
  var tickerText = tickerItems.join('   ·   ');
  // Speed scales with content length: ~40s base, +1s per 10 extra chars
  var tickerDuration = Math.max(30, 40 + Math.floor((tickerText.length - 60) / 10));
  return <div id="sw-chyron" className="fixed left-0 right-0 z-[100] h-[34px] flex items-center overflow-hidden bottom-[calc(60px+env(safe-area-inset-bottom,0px))] md:bottom-0" style={{
    background: 'var(--bu)',
    borderTop: '1px solid var(--bd)'
  }}>
      {/* Top accent line — brand signature gradient */}
      <div className="absolute top-0 left-0 right-0 h-[1px]" style={{
      background: 'linear-gradient(90deg, var(--ac), var(--go), var(--cy), var(--em), var(--pu), transparent)'
    }} />

      {/* Left: brand + signal */}
      <div className="shrink-0 flex items-center gap-2 px-3 border-r border-white/5">
        <SignalBars count={5} active={liveCount > 0} size="xs" />
        <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap" style={{
        color: 'var(--tx)',
        fontFamily: 'DM Mono, monospace'
      }}>SeeWhy LIVE</span>
      </div>

      {/* Center: scrolling ticker */}
      <div className="flex-1 overflow-hidden relative mx-2">
        <motion.div className="flex whitespace-nowrap text-[10px] text-white/50" animate={{
        x: [0, -2000]
      }} transition={{
        duration: tickerDuration,
        repeat: Infinity,
        ease: 'linear'
      }}>
          <span>{tickerText}&nbsp;&nbsp;&nbsp;{tickerText}&nbsp;&nbsp;&nbsp;</span>
        </motion.div>
      </div>

      {/* Right: total viewers + live count + clock */}
      <div className="shrink-0 flex items-center gap-3 px-3 border-l border-white/5">
        {totalViewers > 0 && <div className="flex items-center gap-1">
            <Users className="w-2.5 h-2.5 text-white/30" />
            <span className="text-[10px] text-white/40 font-mono">{totalViewers.toLocaleString()}</span>
          </div>}
        {liveCount > 0 && <div className="flex items-center gap-1">
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{
          background: 'var(--ac)'
        }} />
            <span className="text-[11px] font-bold" style={{
          color: 'var(--ac)',
          fontFamily: 'DM Mono, monospace'
        }}>{liveCount} LIVE</span>
          </div>}
        <span className="text-[11px] text-white/30 font-mono">
          {time.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit'
        })}
        </span>
      </div>
    </div>;
}