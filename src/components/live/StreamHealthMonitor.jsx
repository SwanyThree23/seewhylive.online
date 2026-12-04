import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronUp, AlertTriangle, Volume2, Copy } from 'lucide-react';
import { toast } from 'sonner';

var QUALITY_LABELS = [
  { min: 80, label: 'Excellent', color: '#00FF88' },
  { min: 60, label: 'Good',      color: '#FFB800' },
  { min: 40, label: 'Fair',      color: '#FF8C00' },
  { min:  0, label: 'Poor',      color: '#FF2040' },
];

var SUGGESTIONS = {
  lowHealth:    '⚠ Consider lowering to 720p or reducing bitrate.',
  highLatency:  '⚠ High latency — check your upload connection.',
  droppedFrames:'⚠ Dropped frames detected — close background apps.',
  packetLoss:   '⚠ Packet loss detected — try a wired connection.',
};

function getQuality(health) {
  return QUALITY_LABELS.find(function(q) { return health >= q.min; }) || QUALITY_LABELS[QUALITY_LABELS.length - 1];
}

function fmtUptime(s) {
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function Stat({ label, value, color }) {
  return (
    <div className="bg-white/5 rounded p-1.5">
      <p className="text-white/40 uppercase tracking-wide" style={{ fontSize: '9px' }}>{label}</p>
      <p className="font-mono font-bold" style={{ color }}>{value}</p>
    </div>
  );
}

function AlertRow({ alert }) {
  var color = alert.level === 'error' ? '#FF2040' : '#FF8C00';
  return (
    <div className="flex items-start gap-2 py-1 border-b border-white/5 last:border-0">
      <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" style={{ color }} />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] text-white/70 leading-snug">{alert.message}</p>
        <p className="text-[9px] text-white/25 mt-0.5">{alert.time}</p>
      </div>
    </div>
  );
}

export default React.memo(function StreamHealthMonitor({ isLive, webrtcStats }) {
  var [collapsed, setCollapsed]       = useState(function() { try { return localStorage.getItem('health_monitor_collapsed') === 'true'; } catch { return false; } });
  var [showAlerts, setShowAlerts]     = useState(false);
  var [health, setHealth]             = useState(0);
  var [bitrate, setBitrate]           = useState(0);
  var [fps, setFps]                   = useState(0);
  var [latency, setLatency]           = useState(0);
  var [droppedFrames, setDroppedFrames] = useState(0);
  var [packetLoss, setPacketLoss]     = useState(0);
  var [audioLevel, setAudioLevel]     = useState(0);
  var [resolution, setResolution]     = useState('1080p');
  var [alerts, setAlerts]             = useState([]);
  var prevDropped = useRef(0);
  var [uptime, setUptime] = useState(0);
  var uptimeTimer = useRef(null);
  var [bitrateSparkline, setBitrateSparkline] = useState([]);
  var bitrateHistory = useRef([]);

  // If real WebRTC stats are passed in, consume them
  useEffect(function() {
    if (!webrtcStats) return;
    if (webrtcStats.bitrate    !== undefined) setBitrate(webrtcStats.bitrate);
    if (webrtcStats.fps        !== undefined) setFps(webrtcStats.fps);
    if (webrtcStats.latency    !== undefined) setLatency(webrtcStats.latency);
    if (webrtcStats.dropped    !== undefined) setDroppedFrames(webrtcStats.dropped);
    if (webrtcStats.packetLoss !== undefined) setPacketLoss(webrtcStats.packetLoss);
    if (webrtcStats.resolution !== undefined) setResolution(webrtcStats.resolution);
    if (webrtcStats.audioLevel !== undefined) setAudioLevel(webrtcStats.audioLevel);
    if (webrtcStats.bitrate !== undefined) {
      bitrateHistory.current = [...bitrateHistory.current.slice(-19), webrtcStats.bitrate];
      setBitrateSparkline([...bitrateHistory.current]);
    }
    // Recompute composite health
    var h = Math.round(
      Math.min(100, Math.max(0,
        60 * Math.min(1, bitrate / 4000) +
        20 * (fps >= 30 ? 1 : fps / 30) +
        10 * (latency < 200 ? 1 : latency < 400 ? 0.5 : 0) +
        10 * (1 - Math.min(1, packetLoss / 5))
      ))
    );
    setHealth(h);
  }, [webrtcStats]);

  // Push alert if a threshold is crossed
  var pushAlert = useCallback(function(message, level) {
    if (level === undefined) level = 'warn';
    setAlerts(function(prev) {
      var now = Date.now();
      if (prev.some(function(a) { return a.message === message && now - a.ts < 30000; })) return prev;
      return [
        { id: now, ts: now, message, level, time: new Date().toLocaleTimeString() },
        ...prev.slice(0, 4),
      ];
    });
  }, []);

  useEffect(function() {
    if (health < 40)          pushAlert(SUGGESTIONS.lowHealth, 'error');
  }, [health < 40]);
  useEffect(function() {
    if (latency > 400)        pushAlert(SUGGESTIONS.highLatency);
  }, [latency > 400]);
  useEffect(function() {
    if (packetLoss > 1)       pushAlert(SUGGESTIONS.packetLoss);
  }, [packetLoss > 1]);
  useEffect(function() {
    if (droppedFrames > 0 && droppedFrames !== prevDropped.current) {
      pushAlert(SUGGESTIONS.droppedFrames);
      prevDropped.current = droppedFrames;
    }
  }, [droppedFrames]);

  // Uptime timer
  useEffect(function() {
    if (isLive) {
      uptimeTimer.current = setInterval(function() { setUptime(function(u) { return u + 1; }); }, 1000);
    } else {
      setUptime(0);
      clearInterval(uptimeTimer.current);
    }
    return function() { clearInterval(uptimeTimer.current); };
  }, [isLive]);

  var quality      = getQuality(health);
  var latencyColor = latency < 200 ? '#00FF88' : latency < 400 ? '#FFB800' : '#FF2040';
  var networkBars  = Math.ceil((health / 100) * 5);
  var ringCirc     = 2 * Math.PI * 20;
  var ringOffset   = ringCirc - (health / 100) * ringCirc;
  var audioBarPct  = Math.min(100, audioLevel);

  return (
    <motion.div
      layout
      className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.2)] rounded-xl overflow-hidden"
      style={{ backdropFilter: 'blur(12px)' }}
    >
      {/* Header row */}
      <button
        onClick={function() { var n = !collapsed; setCollapsed(n); try { localStorage.setItem('health_monitor_collapsed', String(n)); } catch {} }}
        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-white/5"
      >
        <div className="relative w-8 h-8 shrink-0">
          <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90">
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
            <circle
              cx="24" cy="24" r="20" fill="none"
              stroke={quality.color} strokeWidth="4"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 0.5s ease' }}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold" style={{ color: quality.color }}>
            {health}
          </span>
        </div>
        <div className="flex-1 text-left">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold text-[#FFB800]">Stream Health</p>
            <span className="text-[9px] font-black uppercase px-1.5 rounded"
              style={{ background: `${quality.color}22`, color: quality.color }}>
              {quality.label}
            </span>
          </div>
          <p className="text-[10px] text-white/50">{(bitrate / 1000).toFixed(1)} Mbps · {resolution}{isLive && uptime > 0 ? ` · ${fmtUptime(uptime)}` : ''}</p>
        </div>
        <div className="flex items-center gap-0.5">
          {Array.from({ length: 5 }).map(function(_, i) { return (
            <div key={i} className="w-1 rounded-sm"
              style={{ height: `${(i + 1) * 3 + 4}px`, background: i < networkBars ? quality.color : 'rgba(255,255,255,0.15)' }}
            />
          ); })}
        </div>
        {alerts.length > 0 && (
          <span className="text-[9px] font-black px-1 rounded" style={{ background: '#FF204022', color: '#FF2040' }}>
            {alerts.length}⚠
          </span>
        )}
        {collapsed ? <ChevronDown className="w-3 h-3 text-white/40" /> : <ChevronUp className="w-3 h-3 text-white/40" />}
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
            className="overflow-hidden px-3 pb-3 space-y-2"
          >
            {/* Core stats grid */}
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <Stat label="FPS"       value={`${fps} fps`}                             color="#FFB800" />
              <Stat label="Latency"   value={`${latency} ms`}                          color={latencyColor} />
              <Stat label="Dropped"   value={`${droppedFrames} fr`}                    color={droppedFrames > 10 ? '#FF2040' : '#00FF88'} />
              <Stat label="Bitrate"   value={`${(bitrate / 1000).toFixed(1)} Mbps`}   color="#FFB800" />
              <Stat label="Pkt Loss"  value={`${packetLoss.toFixed(1)}%`}              color={packetLoss > 1 ? '#FF2040' : '#00FF88'} />
              <Stat label="Res"       value={resolution}                               color="#FFB800" />
            </div>

            {/* Audio level bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[9px] text-white/40 uppercase">
                  <Volume2 className="w-3 h-3" /> Audio
                </span>
                <span className="text-[9px] font-bold" style={{ color: audioBarPct > 80 ? '#FF2040' : audioBarPct > 50 ? '#00FF88' : '#FFB800' }}>
                  {audioBarPct}%
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                <motion.div
                  animate={{ width: `${audioBarPct}%` }}
                  transition={{ duration: 0.3 }}
                  className="h-full rounded-full"
                  style={{ background: audioBarPct > 80 ? '#FF2040' : audioBarPct > 50 ? '#00FF88' : '#FFB800' }}
                />
              </div>
            </div>

            {/* Bitrate sparkline */}
            {bitrateSparkline.length > 2 && (
              <div>
                <p className="text-[9px] text-white/30 uppercase tracking-wide mb-1">Bitrate trend</p>
                <svg width="100%" height="20" viewBox={`0 0 ${bitrateSparkline.length - 1} 20`} preserveAspectRatio="none" style={{ display: 'block' }}>
                  <polyline
                    points={bitrateSparkline.map(function(v, i) {
                      var max = Math.max(...bitrateSparkline, 1);
                      return `${i},${(20 - (v / max) * 18).toFixed(1)}`;
                    }).join(' ')}
                    fill="none"
                    stroke={quality.color}
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}

            {/* Copy stats */}
            <button
              onClick={function() {
                var lines = [
                  `Stream Health: ${health}% (${quality.label})`,
                  `Bitrate: ${(bitrate / 1000).toFixed(1)} Mbps`,
                  `FPS: ${fps}`,
                  `Latency: ${latency} ms`,
                  `Dropped: ${droppedFrames}`,
                  `Packet Loss: ${packetLoss.toFixed(1)}%`,
                  `Resolution: ${resolution}`,
                ];
                if (isLive && uptime > 0) lines.push(`Uptime: ${fmtUptime(uptime)}`);
                navigator.clipboard && navigator.clipboard.writeText(lines.join('\n')).then(function() { toast.success('Stats copied!'); });
              }}
              className="w-full text-[10px] py-1 rounded transition-all"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
            >
              <Copy className="w-3 h-3" /> Copy Stats
            </button>

            {/* Alerts toggle */}
            {alerts.length > 0 && (
              <button
                onClick={function() { setShowAlerts(function(v) { return !v; }); }}
                className="w-full flex items-center justify-between text-[10px] px-2 py-1 rounded"
                style={{ background: 'rgba(255,32,64,0.08)', border: '1px solid rgba(255,32,64,0.2)', color: '#FF2040' }}
              >
                <span className="flex items-center gap-1 font-bold"><AlertTriangle className="w-3 h-3" /> {alerts.length} alert{alerts.length > 1 ? 's' : ''}</span>
                <span>{showAlerts ? '▲' : '▼'}</span>
              </button>
            )}

            <AnimatePresence>
              {showAlerts && alerts.length > 0 && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden rounded px-2 py-1"
                  style={{ background: 'rgba(12,8,18,0.7)', border: '1px solid rgba(255,255,255,0.06)' }}
                >
                  {alerts.map(function(a) { return <AlertRow key={a.id} alert={a} />; })}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});