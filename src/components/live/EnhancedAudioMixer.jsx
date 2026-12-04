import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { MobileSelect } from '@/components/ui/MobileSelect';
import { Mic, MicOff, Volume2, VolumeX, ChevronDown, ChevronUp, Music, Radio, Zap, Headphones } from 'lucide-react';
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
  settings: {
    gain: 100,
    noiseFilter: true,
    echo: true
  }
}, {
  id: 'music',
  label: 'Music',
  settings: {
    gain: 120,
    noiseFilter: false,
    echo: true
  }
}, {
  id: 'podcast',
  label: 'Podcast',
  settings: {
    gain: 110,
    noiseFilter: true,
    echo: false
  }
}, {
  id: 'voice',
  label: 'Voice+',
  settings: {
    gain: 130,
    noiseFilter: true,
    echo: false
  }
}, {
  id: 'gaming',
  label: 'Gaming',
  settings: {
    gain: 105,
    noiseFilter: true,
    echo: true
  }
}, {
  id: 'interview',
  label: 'Interview',
  settings: {
    gain: 115,
    noiseFilter: true,
    echo: false
  }
}, {
  id: 'broadcast',
  label: 'Broadcast',
  settings: {
    gain: 125,
    noiseFilter: true,
    echo: false
  }
}];
export default function EnhancedAudioMixer({
  micMuted,
  onMicToggle,
  onAudioSettingsChange,
  stream
}) {
  var [collapsed, setCollapsed] = useState(function () {
    try {
      return localStorage.getItem('eam_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  var [preset, setPreset] = useState(function () {
    try {
      return localStorage.getItem('eam_preset') || 'normal';
    } catch {
      return 'normal';
    }
  });
  var [gain, setGain] = useState(function () {
    try {
      var s = localStorage.getItem('eam_gain');
      return s ? [Number(s)] : [100];
    } catch {
      return [100];
    }
  });
  var [noiseSuppression, setNoiseSuppression] = useState(function () {
    try {
      return localStorage.getItem('eam_noise') !== 'false';
    } catch {
      return true;
    }
  });
  var [echoCancellation, setEchoCancellation] = useState(function () {
    try {
      return localStorage.getItem('eam_echo') !== 'false';
    } catch {
      return true;
    }
  });
  var [speakerMuted, setSpeakerMuted] = useState(function () {
    try {
      return localStorage.getItem('eam_speaker_muted') === 'true';
    } catch {
      return false;
    }
  });
  var [bgMusic, setBgMusic] = useState(function () {
    try {
      return localStorage.getItem('eam_bg_music') || 'none';
    } catch {
      return 'none';
    }
  });
  var [bgMusicVol, setBgMusicVol] = useState(function () {
    try {
      var s = localStorage.getItem('eam_bg_vol');
      return s ? [Number(s)] : [70];
    } catch {
      return [70];
    }
  });
  var [vuLevels, setVuLevels] = useState([0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02]);
  var [mono, setMono] = useState(function () {
    try {
      return localStorage.getItem('eam_mono') === 'true';
    } catch {
      return false;
    }
  });
  var [reverb, setReverb] = useState(function () {
    try {
      return localStorage.getItem('eam_reverb') === 'true';
    } catch {
      return false;
    }
  });
  var [stereoEnhance, setStereoEnhance] = useState(function () {
    try {
      return localStorage.getItem('eam_stereo') === 'true';
    } catch {
      return false;
    }
  });
  var [showAdvanced, setShowAdvanced] = useState(function () {
    try {
      return localStorage.getItem('eam_show_adv') === 'true';
    } catch {
      return false;
    }
  });
  var [peakLevel, setPeakLevel] = useState(0);
  var [bass, setBass] = useState(function () {
    try {
      var s = localStorage.getItem('eam_bass');
      return s ? Number(s) : 0;
    } catch {
      return 0;
    }
  });
  var [treble, setTreble] = useState(function () {
    try {
      var s = localStorage.getItem('eam_treble');
      return s ? Number(s) : 0;
    } catch {
      return 0;
    }
  });

  // Real AudioContext VU analysis from the mic stream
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
        setVuLevels(Array.from({
          length: bands
        }, function (_, i) {
          var slice = buf.slice(i * size, i * size + size);
          return slice.reduce(function (a, b) {
            return a + b;
          }, 0) / (size * 255);
        }));
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
    return function () {
      cancelAnimationFrame(raf);
      (ctx && ctx.close)().catch(function () {});
    };
  }, [stream, micMuted]);
  var handlePresetChange = function (presetId) {
    setPreset(presetId);
    try {
      localStorage.setItem('eam_preset', presetId);
    } catch {}
    var p = AUDIO_PRESETS.find(function (x) {
      return x.id === presetId;
    });
    if (p) {
      setGain([p.settings.gain]);
      setNoiseSuppression(p.settings.noiseFilter);
      setEchoCancellation(p.settings.echo);
    }
  };
  useEffect(function () {
    if (onAudioSettingsChange) onAudioSettingsChange({
      gain: gain[0],
      noiseSuppression,
      echoCancellation,
      bgMusic,
      bgMusicVol: bgMusicVol[0],
      monoMode: mono,
      reverb,
      stereoEnhance,
      bass,
      treble
    });
  }, [gain, noiseSuppression, echoCancellation, bgMusic, bgMusicVol, mono, reverb, stereoEnhance, bass, treble]);
  var avgLevel = vuLevels.reduce(function (a, b) {
    return a + b;
  }) / vuLevels.length;
  var levelColor = avgLevel > 0.8 ? '#FF2040' : avgLevel > 0.5 ? '#FFB800' : '#00FF88';
  var isClipping = avgLevel > 0.9;

  // Peak hold: update peak upward immediately, decay slowly
  useEffect(function () {
    setPeakLevel(function (prev) {
      return avgLevel > prev ? avgLevel : Math.max(0, prev - 0.015);
    });
  }, [avgLevel]);
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.2)] rounded-xl overflow-hidden" style={{
    backdropFilter: 'blur(12px)'
  }}>
      <button onClick={function () {
      var next = !collapsed;
      setCollapsed(next);
      try {
        localStorage.setItem('eam_collapsed', String(next));
      } catch {}
    }} className="w-full px-3 py-2 flex items-center justify-between hover:bg-white/5">
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[#FFB800]" />
          <span className="text-xs font-semibold text-[#FFB800] uppercase tracking-wider">Audio Mixer</span>
          <div className="w-8 h-4 rounded-full bg-black/30 flex items-center" style={{
          background: levelColor + '20',
          borderColor: levelColor + '40',
          border: '1px solid'
        }}>
            <motion.div animate={{
            width: `${avgLevel * 100}%`
          }} className="h-2 rounded-full" style={{
            background: levelColor
          }} />
          </div>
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
              <p className="text-[10px] text-white/40 uppercase">Live Mic Level</p>
              {isClipping && <motion.span animate={{
            opacity: [1, 0.3, 1]
          }} transition={{
            duration: 0.3,
            repeat: Infinity
          }} className="text-[9px] font-black px-1.5 py-0.5 rounded" style={{
            background: 'rgba(255,32,64,0.3)',
            color: '#FF2040',
            fontFamily: 'Barlow Condensed, sans-serif',
            letterSpacing: '0.1em'
          }}>
                  CLIP
                </motion.span>}
            </div>
            <div className="relative flex items-end gap-0.5 h-10 bg-black/30 rounded px-2">
              {vuLevels.map(function (level, i) {
            return <motion.div key={i} animate={{
              height: `${(micMuted ? 0.02 : level) * 100}%`
            }} transition={{
              duration: 0.08
            }} className="flex-1 rounded-sm" style={{
              background: level > 0.8 ? '#FF2040' : level > 0.5 ? '#FFB800' : '#00FF88'
            }} />;
          })}
              {/* Peak hold needle */}
              <div className="absolute left-2 right-2 h-px rounded-full pointer-events-none" style={{
            bottom: `${peakLevel * 100}%`,
            background: peakLevel > 0.8 ? '#FF2040' : '#FFB800',
            opacity: 0.8
          }} />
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
          var n = !speakerMuted;
          setSpeakerMuted(n);
          try {
            localStorage.setItem('eam_speaker_muted', String(n));
          } catch {}
        }} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${speakerMuted ? 'bg-gray-800 border border-gray-600 text-gray-400' : 'bg-[#0F1428]/50 border border-[#FFB800]/25 text-[#FFB800]'}`}>
              {speakerMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              Monitor
            </button>
          </div>

          {/* Presets */}
          <div className="space-y-1.5">
            <p className="text-[10px] text-white/40 uppercase tracking-wider">Audio Presets</p>
            <div className="flex gap-1 flex-wrap">
              {AUDIO_PRESETS.map(function (p) {
            return <button key={p.id} onClick={function () {
              return handlePresetChange(p.id);
            }} className={`text-[10px] px-2 py-1 rounded border transition-all ${preset === p.id ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/40 hover:border-white/20'}`}>
                  {p.label}
                </button>;
          })}
            </div>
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
            localStorage.setItem('eam_gain', String(v));
          } catch {}
        }} min={0} max={200} step={5} style={{
          width: '100%',
          accentColor: '#FFB800'
        }} />
          </div>

          {/* Smart Toggles */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Smart Noise Filter</span>
              <div onClick={function () {
            var n = !noiseSuppression;
            setNoiseSuppression(n);
            try {
              localStorage.setItem('eam_noise', String(n));
            } catch {}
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
            var n = !echoCancellation;
            setEchoCancellation(n);
            try {
              localStorage.setItem('eam_echo', String(n));
            } catch {}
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
              <span className="text-[10px] text-white/60">Mono Mode (Bandwidth Saver)</span>
              <div onClick={function () {
            var n = !mono;
            setMono(n);
            try {
              localStorage.setItem('eam_mono', String(n));
            } catch {}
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
            localStorage.setItem('eam_bg_music', v);
          } catch {}
        }} options={BG_MUSIC.map(function (m) {
          return {
            value: m.id,
            label: m.label
          };
        })} placeholder="Select music" />
            {bgMusic !== 'none' && <div className="space-y-1">
                <div className="flex justify-between">
                  <p className="text-[10px] text-white/40">Music Volume</p>
                  <p className="text-[10px] font-mono text-[#FFB800]">{bgMusicVol[0]}%</p>
                </div>
                <input type="range" value={bgMusicVol[0]} onChange={function (e) {
            var v = +e.target.value;
            setBgMusicVol([v]);
            try {
              localStorage.setItem('eam_bg_vol', String(v));
            } catch {}
          }} min={0} max={100} step={5} style={{
            width: '100%',
            accentColor: '#FFB800'
          }} />
              </div>}
          </div>

          {/* Advanced section toggle */}
          <button onClick={function () {
        var n = !showAdvanced;
        setShowAdvanced(n);
        try {
          localStorage.setItem('eam_show_adv', String(n));
        } catch {}
      }} className="w-full text-left text-[10px] text-white/30 flex items-center gap-1 hover:text-white/50 transition-colors">
            <Zap className="w-3 h-3" />
            <span>Advanced</span>
            {showAdvanced ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
          </button>

          {showAdvanced && <div className="space-y-2 border-t border-white/5 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-white/60 flex items-center gap-1"><Radio className="w-3 h-3" /> Reverb</span>
                <div onClick={function () {
            var n = !reverb;
            setReverb(n);
            try {
              localStorage.setItem('eam_reverb', String(n));
            } catch {}
          }} style={{
            width: 40,
            height: 22,
            borderRadius: 99,
            background: reverb ? '#FF1564' : 'rgba(255,255,255,0.1)',
            position: 'relative',
            cursor: 'pointer',
            transition: 'background 0.2s',
            flexShrink: 0
          }}><div style={{
              position: 'absolute',
              top: 3,
              left: reverb ? 21 : 3,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s'
            }} /></div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-white/60 flex items-center gap-1"><Headphones className="w-3 h-3" /> Stereo Enhance</span>
                <div onClick={function () {
            var n = !stereoEnhance;
            setStereoEnhance(n);
            try {
              localStorage.setItem('eam_stereo', String(n));
            } catch {}
          }} style={{
            width: 40,
            height: 22,
            borderRadius: 99,
            background: stereoEnhance ? '#FF1564' : 'rgba(255,255,255,0.1)',
            position: 'relative',
            cursor: 'pointer',
            transition: 'background 0.2s',
            flexShrink: 0
          }}><div style={{
              position: 'absolute',
              top: 3,
              left: stereoEnhance ? 21 : 3,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s'
            }} /></div>
              </div>
              {/* EQ sliders */}
              <div className="space-y-1 pt-1">
                <p className="text-[9px] text-white/30 uppercase tracking-wider">Equalizer</p>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] text-white/50 w-10">Bass</span>
                  <input type="range" value={bass} onChange={function (e) {
              var v = +e.target.value;
              setBass(v);
              try {
                localStorage.setItem('eam_bass', String(v));
              } catch {}
            }} min={-12} max={12} step={1} style={{
              flex: 1,
              accentColor: '#FF8C00',
              margin: '0 8px'
            }} />
                  <span className="text-[9px] font-mono text-[#FF8C00] w-7 text-right">{bass > 0 ? '+' : ''}{bass}dB</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] text-white/50 w-10">Treble</span>
                  <input type="range" value={treble} onChange={function (e) {
              var v = +e.target.value;
              setTreble(v);
              try {
                localStorage.setItem('eam_treble', String(v));
              } catch {}
            }} min={-12} max={12} step={1} style={{
              flex: 1,
              accentColor: '#FFB800',
              margin: '0 8px'
            }} />
                  <span className="text-[9px] font-mono text-[#FFB800] w-7 text-right">{treble > 0 ? '+' : ''}{treble}dB</span>
                </div>
              </div>
            </div>}
        </motion.div>}
    </div>;
}