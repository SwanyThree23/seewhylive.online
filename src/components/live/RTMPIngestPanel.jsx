import React, { useState, useEffect } from 'react';
import { ensureMediaToken, fetchIngestCredentials } from '@/lib/ingestApi';
import { motion, AnimatePresence } from 'framer-motion';
import { Radio, Copy, Check, ChevronDown, ChevronUp, Smartphone, Monitor, Camera } from 'lucide-react';
import { toast } from 'sonner';
var G = '#FFB800';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
var INGEST_APPS = [{
  name: 'OBS Studio',
  icon: '🎬',
  hint: 'Settings → Stream → Custom → paste URL + Key'
}, {
  name: 'Streamlabs',
  icon: '🎮',
  hint: 'Settings → Stream → Custom RTMP → paste URL + Key'
}, {
  name: 'Larix (iOS/Android)',
  icon: '📱',
  hint: 'Add connection → paste Server URL + Stream Name'
}, {
  name: 'vMix',
  icon: '🎥',
  hint: 'Add Input → Stream → RTMP → paste URL + Key'
}];
function CopyRow({
  label,
  value,
  secret = false
}) {
  var [copied, setCopied] = useState(false);
  var [shown, setShown] = useState(!secret);
  var copy = function () {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(function () {
      return setCopied(false);
    }, 2000);
    toast.success(`${label} copied!`);
  };
  return <div className="space-y-1">
      <p className="text-[10px] uppercase tracking-wider text-white/30 font-bold" style={T}>{label}</p>
      <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg" style={{
      background: 'rgba(0,0,0,0.4)',
      border: '1px solid rgba(255,255,255,0.08)'
    }}>
        <code className="flex-1 text-[11px] font-mono text-white/80 truncate">
          {shown ? value : '•'.repeat(Math.min(value.length, 28))}
        </code>
        {secret && <button onClick={function () {
        return setShown(function (s) {
          return !s;
        });
      }} className="shrink-0 text-white/25 hover:text-white/50 transition-colors">
            <span className="text-[10px]">{shown ? 'hide' : 'show'}</span>
          </button>}
        <button onClick={copy} className="shrink-0 w-6 h-6 rounded flex items-center justify-center transition-all" style={{
        background: copied ? `${G}20` : 'rgba(255,255,255,0.05)'
      }}>
          {copied ? <Check className="w-3 h-3" style={{
          color: G
        }} /> : <Copy className="w-3 h-3 text-white/40" />}
        </button>
      </div>
    </div>;
}
// The creator's permanent channel: Server + "<channel>?key=<secret>" from
// /api/ingest-credentials (server/lib/personalIngest.js).
export default function RTMPIngestPanel() {
  var [cred, setCred] = useState(null);
  useEffect(function () {
    var alive = true;
    ensureMediaToken().then(fetchIngestCredentials)
      .then(function (d) { if (alive && d && d.obs_stream_key) setCred(d); })
      .catch(function () {});
    return function () { alive = false; };
  }, []);
  var [expanded, setExpanded] = useState(function () {
    try {
      return localStorage.getItem('rtmp_ingest_expanded') === 'true';
    } catch {
      return false;
    }
  });
  var [appIdx, setAppIdx] = useState(function () {
    try {
      var s = localStorage.getItem('rtmp_ingest_app_idx');
      return s ? Number(s) : 0;
    } catch {
      return 0;
    }
  });
  var ingestUrl = (cred && cred.obs_server) || 'rtmp://ingest.seewhylive.online/live';
  var ingestKey = (cred && cred.obs_stream_key) || 'Loading…';
  return <div className="space-y-1">
      {/* Header toggle */}
      <button onClick={function () {
      var n = !expanded;
      setExpanded(n);
      try {
        localStorage.setItem('rtmp_ingest_expanded', String(n));
      } catch {}
    }} className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-all" style={{
      background: expanded ? 'rgba(255,21,100,0.12)' : 'rgba(255,255,255,0.03)',
      border: `1px solid ${expanded ? 'rgba(255,32,64,0.4)' : 'rgba(255,255,255,0.08)'}`
    }}>
        <div className="flex items-center gap-2">
          <Radio className="w-3.5 h-3.5" style={{
          color: expanded ? '#FF2040' : 'rgba(255,255,255,0.3)'
        }} />
          <span className="text-[11px] font-black uppercase tracking-wider" style={{
          ...T,
          color: expanded ? '#FFB800' : 'rgba(255,255,255,0.5)'
        }}>
            RTMP Ingest
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded" style={{
          background: 'rgba(255,21,100,0.25)',
          color: 'rgba(255,255,255,0.4)',
          ...T
        }}>
            Pull external stream in
          </span>
        </div>
        {expanded ? <ChevronUp className="w-3 h-3 text-white/30" /> : <ChevronDown className="w-3 h-3 text-white/30" />}
      </button>

      <AnimatePresence>
        {expanded && <motion.div initial={{
        opacity: 0,
        height: 0
      }} animate={{
        opacity: 1,
        height: 'auto'
      }} exit={{
        opacity: 0,
        height: 0
      }} className="overflow-hidden">
            <div className="p-3 space-y-3 rounded-lg" style={{
          background: 'rgba(3,3,10,0.9)',
          border: '1px solid rgba(255,21,100,0.2)'
        }}>
              <p className="text-[10px] text-white/35 leading-relaxed">
                Push any external source (phone camera, secondary OBS, hardware encoder) directly into this SeeWhy room using the ingest endpoint below.
              </p>

              <CopyRow label="RTMP Server URL" value={ingestUrl} />
              <CopyRow label="Stream Key" value={ingestKey} secret />

              {/* Combined URL */}
              <CopyRow label="Full Ingest URL (Server+Key combined)" value={(cred && cred.ingest_url) || 'Loading…'} secret />

              {/* App instructions */}
              <div className="space-y-2">
                <p className="text-[10px] uppercase tracking-wider text-white/25 font-bold" style={T}>Setup Guide</p>
                <div className="flex gap-1 flex-wrap">
                  {INGEST_APPS.map(function (app, i) {
                return <button key={app.name} onClick={function () {
                  setAppIdx(i);
                  try {
                    localStorage.setItem('rtmp_ingest_app_idx', String(i));
                  } catch {}
                }} className="px-2 py-1 rounded text-[10px] transition-all" style={{
                  background: appIdx === i ? `${G}15` : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${appIdx === i ? `${G}40` : 'rgba(255,255,255,0.08)'}`,
                  color: appIdx === i ? G : 'rgba(255,255,255,0.4)',
                  ...T,
                  fontWeight: 700
                }}>
                      {app.icon} {app.name}
                    </button>;
              })}
                </div>
                <div className="px-3 py-2 rounded-lg text-[11px] text-white/60 leading-relaxed" style={{
              background: 'rgba(255,184,0,0.05)',
              border: `1px solid ${G}15`
            }}>
                  {INGEST_APPS[appIdx].hint}
                </div>
              </div>

              {/* Use cases */}
              <div className="grid grid-cols-3 gap-1.5">
                {[{
              icon: <Smartphone className="w-3 h-3" />,
              label: 'Mobile Cam',
              desc: 'Use phone as roaming camera'
            }, {
              icon: <Monitor className="w-3 h-3" />,
              label: 'Screen Share',
              desc: 'Push desktop via OBS'
            }, {
              icon: <Camera className="w-3 h-3" />,
              label: 'Hardware',
              desc: 'Encoder or capture card'
            }].map(function (u) {
              return <div key={u.label} className="p-2 rounded text-center space-y-1" style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)'
              }}>
                    <div className="flex justify-center" style={{
                  color: 'rgba(255,184,0,0.5)'
                }}>{u.icon}</div>
                    <p className="text-[10px] font-black text-white/70" style={T}>{u.label}</p>
                    <p className="text-[9px] text-white/25">{u.desc}</p>
                  </div>;
            })}
              </div>
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}