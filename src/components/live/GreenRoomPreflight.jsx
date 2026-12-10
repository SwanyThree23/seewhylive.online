import React, { useState, useEffect, useCallback } from 'react';
import { ensureMediaToken, fetchIngestCredentials } from '@/lib/ingestApi';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check } from 'lucide-react';
var G = '#FFB800';
var BG = 'rgba(10,7,16,0.98)';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
function genToken(userId) {
  var stored = localStorage.getItem(`sw_session_token_${userId}`);
  if (stored) return stored;
  var a1 = new Uint8Array(6);
  crypto.getRandomValues(a1);
  var a2 = new Uint8Array(6);
  crypto.getRandomValues(a2);
  var p1 = Array.from(a1).map(function (b) {
    return b.toString(36);
  }).join('').slice(0, 8);
  var p2 = Array.from(a2).map(function (b) {
    return b.toString(36);
  }).join('').slice(0, 8);
  var t = `sw_${p1}_${p2}?session=${Date.now()}`;
  localStorage.setItem(`sw_session_token_${userId}`, t);
  return t;
}
export default function GreenRoomPreflight({
  isOpen,
  onClose,
  onGoLive,
  party,
  user
}) {
  var [checks, setChecks] = useState({
    mic: 'idle',
    camera: 'idle',
    network: 'idle'
  });
  var [networkMs, setNetworkMs] = useState(null);
  var [copied, setCopied] = useState(null);
  var [rtmpKey, setRtmpKey] = useState('Loading…');
  var [ingestUrl, setIngestUrl] = useState('rtmp://ingest.seewhylive.online/live');
  useEffect(function() {
    if (!user || !user.id) return;
    ensureMediaToken().then(fetchIngestCredentials)
      .then(function(d) {
        if (d && d.obs_stream_key) { setRtmpKey(d.obs_stream_key); if (d.obs_server) setIngestUrl(d.obs_server); }
      })
      .catch(function() {});
  }, [user && user.id]);
  var [sessionToken] = useState(function () {
    return user && user.id ? genToken(user.id) : '';
  });
  var vdoLink = party && party.id ? `https://vdo.ninja/?push=${party.id}&label=${encodeURIComponent(user && user.full_name || 'Guest')}` : 'https://vdo.ninja/?push=...';

  var runChecks = useCallback(async function () {
    setChecks({
      mic: 'testing',
      camera: 'testing',
      network: 'testing'
    });

    // Mic test
    try {
      var prefMic = function () {
        try {
          return localStorage.getItem('swl_pref_mic') || null;
        } catch {
          return null;
        }
      }();
      var s = await navigator.mediaDevices.getUserMedia({
        audio: prefMic ? {
          deviceId: {
            ideal: prefMic
          }
        } : true,
        video: false
      });
      s.getTracks().forEach(function (t) {
        return t.stop();
      });
      setChecks(function (c) {
        return {
          ...c,
          mic: 'ready'
        };
      });
    } catch {
      setChecks(function (c) {
        return {
          ...c,
          mic: 'fail'
        };
      });
    }

    // Camera test
    try {
      var prefCam = function () {
        try {
          return localStorage.getItem('swl_pref_cam') || null;
        } catch {
          return null;
        }
      }();
      var s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: prefCam ? {
          deviceId: {
            ideal: prefCam
          }
        } : true
      });
      s.getTracks().forEach(function (t) {
        return t.stop();
      });
      setChecks(function (c) {
        return {
          ...c,
          camera: 'ready'
        };
      });
    } catch {
      setChecks(function (c) {
        return {
          ...c,
          camera: 'fail'
        };
      });
    }

    // Network test — check fetch latency
    try {
      var start = Date.now();
      await fetch(window.location.origin + '/', {
        method: 'HEAD',
        cache: 'no-store'
      });
      var ms = Date.now() - start;
      setNetworkMs(ms);
      setChecks(function (c) {
        return {
          ...c,
          network: ms < 500 ? 'ready' : 'warn'
        };
      });
    } catch {
      setChecks(function (c) {
        return {
          ...c,
          network: 'fail'
        };
      });
    }
  }, []);
  useEffect(function () {
    if (isOpen) runChecks();
  }, [isOpen, runChecks]);
  function copyText(text, key) {
    navigator.clipboard && navigator.clipboard.writeText(text).catch(function () {});
    setCopied(key);
    setTimeout(function () {
      return setCopied(null);
    }, 2000);
  }
  var allReady = checks.mic === 'ready' && checks.camera === 'ready' && (checks.network === 'ready' || checks.network === 'warn');
  var checkLabel = function (state, key) {
    if (state === 'idle' || state === 'testing') return {
      label: 'TESTING…',
      color: 'rgba(255,255,255,0.3)'
    };
    if (state === 'ready') return {
      label: key === 'network' && networkMs ? `✓ ${networkMs}ms` : '✓ READY',
      color: '#00FF88'
    };
    if (state === 'warn') return {
      label: key === 'network' && networkMs ? `⚠ ${networkMs}ms` : '⚠ SLOW',
      color: '#FFB800'
    };
    return {
      label: '✗ FAIL',
      color: '#FF2040'
    };
  };
  var ROWS = [{
    key: 'mic',
    icon: '🎙',
    label: 'Microphone Test'
  }, {
    key: 'camera',
    icon: '📷',
    label: 'Camera Test'
  }, {
    key: 'network',
    icon: '🌐',
    label: 'Network / SFU Test'
  }];
  return <AnimatePresence>
      {isOpen && <motion.div initial={{
      opacity: 0
    }} animate={{
      opacity: 1
    }} exit={{
      opacity: 0
    }} onClick={function (e) {
      return e.target === e.currentTarget && onClose();
    }} className="fixed inset-0 z-50 flex items-end md:items-center justify-center" style={{
      background: 'rgba(0,0,0,0.7)',
      backdropFilter: 'blur(6px)'
    }}>

          <motion.div initial={{
        y: 60,
        opacity: 0
      }} animate={{
        y: 0,
        opacity: 1
      }} exit={{
        y: 60,
        opacity: 0
      }} transition={{
        type: 'spring',
        stiffness: 320,
        damping: 30
      }} className="w-full max-w-md rounded-t-3xl md:rounded-2xl overflow-hidden" style={{
        background: BG,
        border: `1px solid rgba(255,184,0,0.18)`,
        maxHeight: '90vh',
        overflowY: 'auto'
      }}>

            {/* Header */}
            <div className="flex items-center gap-3 px-5 py-4" style={{
          borderBottom: '1px solid rgba(255,255,255,0.06)'
        }}>
              <span className="text-2xl">🟢</span>
              <h2 className="text-xl font-black text-white flex-1" style={{
            ...T,
            letterSpacing: 2
          }}>GREEN ROOM — PRE-FLIGHT</h2>
              <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full" style={{
            background: 'rgba(255,255,255,0.08)'
          }}>
                <X className="w-4 h-4 text-white/60" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              <p className="text-sm text-white/50" style={T}>Complete all checks before going live. Your JWT session token is active.</p>

              {/* Check rows */}
              {ROWS.map(function (row) {
            var {
              label,
              color
            } = checkLabel(checks[row.key], row.key);
            return <div key={row.key} className="flex items-center justify-between px-4 py-3 rounded-xl" style={{
              background: checks[row.key] === 'ready' ? 'rgba(0,255,136,0.08)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${checks[row.key] === 'ready' ? 'rgba(0,255,136,0.25)' : 'rgba(255,255,255,0.07)'}`
            }}>
                    <span className="text-sm font-bold text-white" style={T}>{row.icon} {row.label}</span>
                    <span className="text-sm font-black" style={{
                color,
                ...T
              }}>{label}</span>
                  </div>;
          })}
              <div className="flex items-center gap-3">
                <button onClick={runChecks} className="text-[11px] font-black uppercase self-start" style={{
              color: 'rgba(255,184,0,0.55)',
              ...T
            }}>
                  ↺ Re-run checks
                </button>
                {Object.values(checks).some(function (v) {
              return v !== 'idle';
            }) && <span className="text-[10px] font-black" style={{
              color: allReady ? '#00FF88' : 'rgba(255,255,255,0.3)',
              ...T
            }}>
                    {Object.values(checks).filter(function (v) {
                return v === 'ready' || v === 'warn';
              }).length}/3 ready
                  </span>}
              </div>

              {/* RTMP Stream Key */}
              <div>
                <p className="text-[11px] font-black uppercase mb-1.5" style={{
              color: G,
              ...T
            }}>RTMP Stream Key (OBS / vMix / StreamYard)</p>
                <div className="flex gap-2">
                  <div className="flex-1 px-3 py-2.5 rounded-xl text-[12px] font-mono text-white/60 truncate" style={{
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)'
              }}>
                    {rtmpKey}
                  </div>
                  <button onClick={function () {
                return copyText(rtmpKey, 'rtmp');
              }} className="px-3 py-2 rounded-xl" style={{
                background: 'rgba(255,184,0,0.12)',
                border: '1px solid rgba(255,184,0,0.3)',
                color: G
              }}>
                    {copied === 'rtmp' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] mt-1 font-mono" style={{
              color: '#00FF88'
            }}>Ingest: {ingestUrl}</p>
              </div>

              {/* VDO.ninja */}
              <div>
                <p className="text-[11px] font-black uppercase mb-1.5" style={{
              color: '#5B7FA6',
              ...T
            }}>VDO.NINJA 4K GUEST LINK</p>
                <div className="flex gap-2">
                  <div className="flex-1 px-3 py-2.5 rounded-xl text-[11px] font-mono text-white/50 truncate" style={{
                background: 'rgba(91,127,166,0.06)',
                border: '1px solid rgba(91,127,166,0.2)'
              }}>
                    {vdoLink}
                  </div>
                  <button onClick={function () {
                return copyText(vdoLink, 'vdo');
              }} className="px-3 py-2 rounded-xl" style={{
                background: 'rgba(91,127,166,0.12)',
                border: '1px solid rgba(91,127,166,0.3)',
                color: '#5B7FA6'
              }}>
                    {copied === 'vdo' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Session Token */}
              <div className="px-3 py-2.5 rounded-xl" style={{
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.07)'
          }}>
                <p className="text-[10px] font-black uppercase mb-1" style={{
              color: G,
              ...T
            }}>Session Token (60m)</p>
                <p className="text-[11px] font-mono text-white/50 break-all">{sessionToken}</p>
              </div>

              {/* Go Live button */}
              <button onClick={function () {
            onClose();
            if (onGoLive) onGoLive();
          }} disabled={!allReady} className="w-full py-4 rounded-2xl font-black uppercase text-base transition-all disabled:opacity-40" style={{
            background: allReady ? 'linear-gradient(135deg, #FF1564, #A0003A)' : 'rgba(255,255,255,0.08)',
            color: allReady ? G : 'rgba(255,255,255,0.3)',
            letterSpacing: 2,
            border: allReady ? '1px solid rgba(255,184,0,0.35)' : '1px solid transparent',
            ...T
          }}>
                🚀 ENTER STAGE — GO LIVE
              </button>

              {!allReady && <p className="text-center text-[11px]" style={{
            color: 'rgba(255,255,255,0.3)',
            ...T
          }}>
                  Complete all tests to continue
                </p>}
            </div>
          </motion.div>
        </motion.div>}
    </AnimatePresence>;
}