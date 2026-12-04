import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Mic, MicOff, Volume2, VolumeX, ChevronDown, ChevronUp, Music } from 'lucide-react';
import SoundboardWidget from './SoundboardWidget';
import { MobileSelect } from '@/components/ui/MobileSelect';
var BG_MUSIC = [{
  id: 'none',
  label: 'No Music'
}, {
  id: 'lofi',
  label: '🎵 Lo-Fi Chill'
}, {
  id: 'upbeat',
  label: '🎶 Upbeat Pop'
}, {
  id: 'ambient',
  label: '🌌 Ambient Space'
}, {
  id: 'jazz',
  label: '🎷 Smooth Jazz'
}, {
  id: 'edm',
  label: '⚡ Electronic'
}, {
  id: 'acoustic',
  label: '🎸 Acoustic'
}, {
  id: 'rnb',
  label: '🎤 R&B / Soul'
}, {
  id: 'hiphop',
  label: '🔊 Hip-Hop'
}, {
  id: 'classical',
  label: '🎻 Classical'
}, {
  id: 'nature',
  label: '🌿 Nature Sounds'
}, {
  id: 'trap',
  label: '🥁 Trap / Bass'
}, {
  id: 'deephouse',
  label: '🏠 Deep House'
}];
var AUDIO_PRESETS = [{
  id: 'normal',
  label: 'Normal',
  icon: '🎙',
  gain: 100,
  noise: true,
  echo: true
}, {
  id: 'music',
  label: 'Music',
  icon: '🎵',
  gain: 120,
  noise: false,
  echo: true
}, {
  id: 'podcast',
  label: 'Podcast',
  icon: '🎧',
  gain: 110,
  noise: true,
  echo: false
}, {
  id: 'voice',
  label: 'Voice+',
  icon: '🗣',
  gain: 130,
  noise: true,
  echo: false
}, {
  id: 'gaming',
  label: 'Gaming',
  icon: '🎮',
  gain: 105,
  noise: true,
  echo: true
}, {
  id: 'broadcast',
  label: 'Broadcast',
  icon: '📡',
  gain: 125,
  noise: true,
  echo: false
}];
export default function AudioMixer({
  micMuted,
  onMicToggle,
  stream
}) {
  var [collapsed, setCollapsed] = useState(function () {
    try {
      return localStorage.getItem('audiomixer_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  var [preset, setPreset] = useState(function () {
    try {
      return localStorage.getItem('audiomixer_preset') || 'normal';
    } catch {
      return 'normal';
    }
  });
  var savedPreset = AUDIO_PRESETS.find(function (p) {
    return p.id === preset;
  }) || AUDIO_PRESETS[0];
  var [gain, setGain] = useState(function () {
    try {
      var v = localStorage.getItem('audiomixer_gain');
      return [v ? parseInt(v, 10) : savedPreset.gain];
    } catch {
      return [savedPreset.gain];
    }
  });
  var [noiseSuppression, setNoiseSuppression] = useState(function () {
    try {
      var v = localStorage.getItem('audiomixer_noise');
      return v === null ? savedPreset.noise : v === 'true';
    } catch {
      return savedPreset.noise;
    }
  });
  var [echoCancellation, setEchoCancellation] = useState(function () {
    try {
      var v = localStorage.getItem('audiomixer_echo');
      return v === null ? savedPreset.echo : v === 'true';
    } catch {
      return savedPreset.echo;
    }
  });
  var [speakerMuted, setSpeakerMuted] = useState(false);
  var [bgMusic, setBgMusic] = useState(function () {
    try {
      return localStorage.getItem('audiomixer_bgmusic') || 'none';
    } catch {
      return 'none';
    }
  });
  var [mono, setMono] = useState(function () {
    try {
      return localStorage.getItem('audiomixer_mono') === 'true';
    } catch {
      return false;
    }
  });
  var [vuLevels, setVuLevels] = useState(Array(8).fill(0.02));
  var [clipping, setClipping] = useState(false);
  var clipTimer = useRef(null);
  var handlePresetChange = function (p) {
    setPreset(p.id);
    setGain([p.gain]);
    setNoiseSuppression(p.noise);
    setEchoCancellation(p.echo);
    try {
      localStorage.setItem('audiomixer_preset', p.id);
    } catch {}
  };
  useEffect(function () {
    if (!stream || micMuted) {
      setVuLevels(Array(8).fill(0.02));
      return;
    }
    var ctx, raf;
    try {
      ctx = new AudioContext();
      var src = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      var buf = new Uint8Array(analyser.frequencyBinCount);
      var tick = function () {
        analyser.getByteFrequencyData(buf);
        var bands = 8;
        var size = Math.floor(buf.length / bands);
        var levels = Array.from({
          length: bands
        }, function (_, i) {
          var slice = buf.slice(i * size, i * size + size);
          return slice.reduce(function (a, b) {
            return a + b;
          }, 0) / (size * 255);
        });
        setVuLevels(levels);
        if (levels.some(function (l) {
          return l > 0.9;
        })) {
          setClipping(true);
          clearTimeout(clipTimer.current);
          clipTimer.current = setTimeout(function () {
            return setClipping(false);
          }, 500);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
    return function () {
      cancelAnimationFrame(raf);
      (ctx && ctx.close)().catch(function () {});
    };
  }, [stream, micMuted]);
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.2)] rounded-xl overflow-hidden" style={{
    backdropFilter: 'blur(12px)'
  }}>
      <button onClick={function () {
      var next = !collapsed;
      setCollapsed(next);
      try {
        localStorage.setItem('audiomixer_collapsed', String(next));
      } catch {}
    }} className="w-full px-3 py-2 flex items-center justify-between hover:bg-white/5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#FFB800] uppercase tracking-wider">Audio Mixer</span>
          {micMuted && <span style={{
          fontSize: 11,
          fontWeight: 900,
          padding: '2px 8px',
          borderRadius: 99,
          background: 'rgba(127,29,29,0.6)',
          color: '#FF4444',
          border: '1px solid rgba(185,28,28,0.4)'
        }}>MUTED</span>}
        </div>
        {collapsed ? <ChevronDown className="w-3 h-3 text-white/40" /> : <ChevronUp className="w-3 h-3 text-white/40" />}
      </button>

      {!collapsed && <motion.div initial={{
      height: 0
    }} animate={{
      height: 'auto'
    }} className="overflow-hidden px-3 pb-3 space-y-3">
          {/* VU Meter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-white/40 uppercase">Mic Level</p>
              {clipping && <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded animate-pulse" style={{
            background: 'rgba(255,32,64,0.3)',
            color: '#FF4444',
            border: '1px solid rgba(255,32,64,0.5)'
          }}>
                  CLIP
                </span>}
            </div>
            <div className="flex items-end gap-0.5 h-8 bg-black/30 rounded px-2">
              {vuLevels.map(function (level, i) {
            return <motion.div key={i} animate={{
              height: `${(micMuted ? 0.02 : level) * 100}%`
            }} transition={{
              duration: 0.08
            }} className="flex-1 rounded-sm" style={{
              background: level > 0.9 ? '#FF4444' : level > 0.8 ? '#FF2040' : level > 0.5 ? '#FFB800' : '#00FF88'
            }} />;
          })}
            </div>
          </div>

          {/* Main controls */}
          <div className="flex gap-2">
            <button onClick={onMicToggle} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${micMuted ? 'bg-red-900/50 border border-red-600/50 text-[#FF2040]' : 'border border-green-600/40 text-[#00FF88]'}`} style={!micMuted ? {
          background: 'rgba(0,255,136,0.15)'
        } : undefined}>
              {micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
              {micMuted ? 'Unmute' : 'Live'} (M)
            </button>
            <button onClick={function () {
          return setSpeakerMuted(!speakerMuted);
        }} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${speakerMuted ? 'bg-gray-800 border border-gray-600 text-gray-400' : 'bg-[#0F1428]/50 border border-[#FFB800]/25 text-[#FFB800]'}`}>
              {speakerMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              Monitor (S)
            </button>
          </div>

          {/* Gain */}
          <div className="space-y-1">
            <div className="flex justify-between">
              <p className="text-[10px] text-white/40">Input Gain</p>
              <p className="text-[10px] font-mono text-[#FFB800]">{gain[0]}%</p>
            </div>
            <input type="range" value={gain[0]} onChange={function (e) {
          var v = +e.target.value;
          setGain([v]);
          try {
            localStorage.setItem('audiomixer_gain', String(v));
          } catch {}
        }} min={0} max={200} step={5} style={{
          width: '100%',
          accentColor: '#FFB800'
        }} />
          </div>

          {/* Audio Presets */}
          <div className="space-y-1.5">
            <p className="text-[10px] text-white/40 uppercase tracking-wider">Preset</p>
            <div className="flex gap-1 flex-wrap">
              {AUDIO_PRESETS.map(function (p) {
            return <button key={p.id} onClick={function () {
              return handlePresetChange(p);
            }} className={`text-[10px] px-2 py-1 rounded border transition-all flex items-center gap-0.5 ${preset === p.id ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/40 hover:border-white/20'}`}>
                  <span>{p.icon}</span> {p.label}
                </button>;
          })}
            </div>
          </div>

          {/* Smart Toggles */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Smart Noise Filter</span>
              <div onClick={function () {
            setNoiseSuppression(function (v) {
              var n = !v;
              try {
                localStorage.setItem('audiomixer_noise', String(n));
              } catch {}
              return n;
            });
          }} style={{
            width: 40,
            height: 22,
            borderRadius: 99,
            background: noiseSuppression ? '#FF1564' : 'rgba(255,255,255,0.1)',
            position: 'relative',
            cursor: 'pointer',
            transition: 'background 0.2s',
            flexShrink: 0
          }}><div style={{
              position: 'absolute',
              top: 3,
              left: noiseSuppression ? 21 : 3,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s'
            }} /></div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Echo Cancellation</span>
              <div onClick={function () {
            setEchoCancellation(function (v) {
              var n = !v;
              try {
                localStorage.setItem('audiomixer_echo', String(n));
              } catch {}
              return n;
            });
          }} style={{
            width: 40,
            height: 22,
            borderRadius: 99,
            background: echoCancellation ? '#FF1564' : 'rgba(255,255,255,0.1)',
            position: 'relative',
            cursor: 'pointer',
            transition: 'background 0.2s',
            flexShrink: 0
          }}><div style={{
              position: 'absolute',
              top: 3,
              left: echoCancellation ? 21 : 3,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s'
            }} /></div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Mono Mode</span>
              <div onClick={function () {
            setMono(function (v) {
              var n = !v;
              try {
                localStorage.setItem('audiomixer_mono', String(n));
              } catch {}
              return n;
            });
          }} style={{
            width: 40,
            height: 22,
            borderRadius: 99,
            background: mono ? '#FF1564' : 'rgba(255,255,255,0.1)',
            position: 'relative',
            cursor: 'pointer',
            transition: 'background 0.2s',
            flexShrink: 0
          }}><div style={{
              position: 'absolute',
              top: 3,
              left: mono ? 21 : 3,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s'
            }} /></div>
            </div>
          </div>

          {/* BG Music */}
          <div className="space-y-1">
            <p className="text-[10px] text-white/40 flex items-center gap-1"><Music className="w-3 h-3" /> Background Music</p>
            <MobileSelect value={bgMusic} onChange={function (v) {
          setBgMusic(v);
          try {
            localStorage.setItem('audiomixer_bgmusic', v);
          } catch {}
        }} options={BG_MUSIC.map(function (m) {
          return {
            value: m.id,
            label: m.label
          };
        })} placeholder="Select music" />
          </div>

          {/* Soundboard */}
          <div className="border-t border-white/5 pt-3">
            <SoundboardWidget isVisible={true} disabled={false} />
          </div>
        </motion.div>}
    </div>;
}