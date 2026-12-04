import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Users, TrendingUp } from 'lucide-react';

/**
 * Host audience + every co-streamer's audience, summed live.
 * Fires confetti and a multiplier pop the first time a destination goes live.
 */
export default function AudienceReachCard({ destinations, hostViewers }) {
  var destinationAudience = destinations.reduce(function(sum, d) {
    return sum + (Number(d.viewer_count) || 0);
  }, 0);
  var total = (hostViewers || 0) + destinationAudience;

  var [multiplier, setMultiplier] = useState(null);
  var liveIds = useRef(null);

  useEffect(function() {
    var nowLive = destinations.filter(function(d) { return d.status === 'live'; }).map(function(d) { return d.id; });
    // First pass just records who is already live — no celebration on load.
    if (liveIds.current === null) { liveIds.current = nowLive; return; }
    var fresh = nowLive.filter(function(id) { return liveIds.current.indexOf(id) === -1; });
    liveIds.current = nowLive;
    if (fresh.length === 0) return;

    confetti({ particleCount: 90, spread: 70, origin: { y: 0.7 }, colors: ['#FFB800', '#FF1564', '#00FF88', '#8B5CF6'] });
    var liveCount = nowLive.length;
    setMultiplier('×' + (liveCount + 1) + ' REACH');
    var t = setTimeout(function() { setMultiplier(null); }, 2600);
    return function() { clearTimeout(t); };
  }, [destinations]);

  return (
    <div className="rounded-xl p-2.5 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, rgba(255,184,0,0.10), rgba(139,92,246,0.08))', border: '1px solid rgba(255,184,0,0.22)' }}>
      <p className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1"
        style={{ color: 'rgba(255,255,255,0.55)', fontFamily: 'Barlow Condensed, sans-serif' }}>
        <TrendingUp className="w-3 h-3" style={{ color: '#00FF88' }} /> Audience reach
      </p>

      <div className="flex items-end gap-2 mt-0.5">
        <motion.span key={total} initial={{ scale: 1.12, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }}
          className="font-black leading-none"
          style={{ fontFamily: 'Bebas Neue, sans-serif', fontSize: 38, color: '#FFB800' }}>
          {total.toLocaleString()}
        </motion.span>
        <span className="text-[10px] pb-1" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          host {hostViewers || 0} + co-stream {destinationAudience}
        </span>
      </div>

      <AnimatePresence>
        {multiplier && (
          <motion.span
            initial={{ opacity: 0, y: 8, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}
            className="absolute top-2 right-2 px-2 py-0.5 rounded-full"
            style={{ background: 'rgba(0,255,136,0.16)', border: '1px solid rgba(0,255,136,0.5)', color: '#00FF88', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.08em' }}>
            {multiplier}
          </motion.span>
        )}
      </AnimatePresence>

      {destinations.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {destinations.map(function(d) {
            return (
              <div key={d.id} className="relative group">
                <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full"
                  style={{ background: 'rgba(3,3,10,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10 }}>
                  <Users style={{ width: 8, height: 8 }} />
                  {d.owner_name || d.label}
                  <b style={{ color: d.brought_count > 0 ? '#00FF88' : 'rgba(255,255,255,0.3)' }}>+{d.brought_count || 0}</b>
                </span>
                {/* Audience brought tooltip */}
                <div className="absolute z-20 left-0 bottom-full mb-1 hidden group-hover:block group-focus-within:block w-40 rounded-lg p-1.5 pointer-events-none"
                  style={{ background: '#0B0B18', border: '1px solid rgba(255,184,0,0.3)', boxShadow: '0 8px 24px rgba(0,0,0,0.6)' }}>
                  <p className="text-[10px] font-black" style={{ color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    {d.owner_name || d.label}
                  </p>
                  <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.6)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    Brought {d.brought_count || 0} viewer{(d.brought_count === 1) ? '' : 's'} into this room
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}