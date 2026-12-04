import React, { useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX, Music, Radio, Headphones, Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import SoundboardWidget from './SoundboardWidget';
var AUDIO_PRESETS = [{
  id: 'normal',
  label: 'Normal',
  icon: '🎙️',
  eq: [0, 0, 0, 0, 0, 0, 0, 0]
}, {
  id: 'music',
  label: 'Music',
  icon: '🎵',
  eq: [2, 1, 0, 0, 0, 1, 2, 3]
}, {
  id: 'podcast',
  label: 'Podcast',
  icon: '🎧',
  eq: [-1, 0, 2, 3, 2, 1, 0, -1]
}, {
  id: 'bass',
  label: 'Bass Boost',
  icon: '🔊',
  eq: [4, 3, 2, 0, 0, 0, 0, 0]
}, {
  id: 'voice',
  label: 'Voice+',
  icon: '🗣️',
  eq: [-2, 0, 1, 3, 4, 3, 1, 0]
}, {
  id: 'broadcast',
  label: 'Broadcast',
  icon: '📡',
  eq: [-1, 1, 2, 3, 3, 2, 1, 0]
}, {
  id: 'gaming',
  label: 'Gaming',
  icon: '🎮',
  eq: [2, 1, 0, 0, 1, 2, 1, 0]
}];
var BG_MUSIC_GENRES = [{
  id: 'none',
  label: 'Off'
}, {
  id: 'lofi',
  label: '🎵 Lo-Fi'
}, {
  id: 'upbeat',
  label: '🎶 Pop'
}, {
  id: 'jazz',
  label: '🎷 Jazz'
}, {
  id: 'edm',
  label: '⚡ EDM'
}, {
  id: 'rnb',
  label: '🎤 R&B'
}, {
  id: 'hiphop',
  label: '🔊 Hip-Hop'
}, {
  id: 'nature',
  label: '🌿 Nature'
}];
export default function AudioPanel({
  micMuted,
  onMicToggle,
  participants = []
}) {
  var [preset, setPreset] = useState(function () {
    try {
      return localStorage.getItem('audiopanel_preset') || 'normal';
    } catch {
      return 'normal';
    }
  });
  var [bgMusicGenre, setBgMusicGenre] = useState(function () {
    try {
      return localStorage.getItem('audiopanel_bgmusic') || 'none';
    } catch {
      return 'none';
    }
  });
  var [volumes, setVolumes] = useState({});
  var [masterVolume, setMasterVolume] = useState(function () {
    try {
      var v = localStorage.getItem('audiopanel_mastervol');
      return [v ? parseInt(v, 10) : 80];
    } catch {
      return [80];
    }
  });
  var [noiseCancel, setNoiseCancel] = useState(function () {
    try {
      var v = localStorage.getItem('audiopanel_noise');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [expanded, setExpanded] = useState(false);
  var bgMusic = bgMusicGenre !== 'none';
  var _activePreset = AUDIO_PRESETS.find(function (p) {
    return p.id === preset;
  });
  var activeEq = _activePreset && _activePreset.eq || Array(8).fill(0);
  var audioOnlyParticipants = participants.filter(function (p) {
    return ['host', 'co-host', 'speaker'].includes(p.role);
  });
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.15)] rounded-xl overflow-hidden">
      {/* Header */}
      <button className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-white/5 transition-all" onClick={function () {
      return setExpanded(!expanded);
    }}>
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[#FFB800]" />
          <span className="text-xs font-semibold text-white">Audio Panel</span>
          {bgMusic && <span style={{
          fontSize: 11,
          fontWeight: 900,
          padding: '2px 8px',
          borderRadius: 99,
          background: 'rgba(255,21,100,0.5)',
          color: '#FFB800',
          border: '1px solid rgba(255,21,100,0.3)'
        }}>♪ Music</span>}
        </div>
        <span className="text-white/30 text-[10px]">{expanded ? '▲' : '▼'}</span>
      </button>

      <AnimatePresence>
        {expanded && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="px-3 pb-3 space-y-3 border-t border-white/5">

              {/* Mic toggle */}
              <div className="flex items-center justify-between mt-3">
                <div className="flex items-center gap-2">
                  <button onClick={onMicToggle} className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all ${micMuted ? 'bg-red-900/50 border-red-600 text-[#FF2040]' : 'border-green-600/50 text-[#00FF88]'}`} style={!micMuted ? {
                background: 'rgba(0,255,136,0.15)'
              } : undefined}>
                    {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                  <div>
                    <p className="text-xs text-white font-semibold">{micMuted ? 'Muted' : 'Live'}</p>
                    <p className="text-[11px] text-white/40">{micMuted ? 'Tap to unmute' : 'Tap to mute'}</p>
                  </div>
                </div>

                {/* Noise cancel toggle */}
                <button onClick={function () {
              var n = !noiseCancel;
              setNoiseCancel(n);
              try {
                localStorage.setItem('audiopanel_noise', String(n));
              } catch {}
              ;
            }} className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg border transition-all ${noiseCancel ? 'border-[#FFB800]/40 text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/30'}`}>
                  <Settings2 className="w-2.5 h-2.5" />
                  Noise Cancel
                </button>
              </div>

              {/* Master volume */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-white/50">Master Volume</span>
                  <span className="text-[10px] text-[#FFB800] font-mono">{masterVolume[0]}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <VolumeX className="w-3 h-3 text-white/30 shrink-0" />
                  <input type="range" value={masterVolume[0]} onChange={function (e) {
                var v = +e.target.value;
                setMasterVolume([v]);
                try {
                  localStorage.setItem('audiopanel_mastervol', String(v));
                } catch {}
              }} min={0} max={100} step={1} style={{
                flex: 1,
                accentColor: '#FFB800'
              }} />
                  <Volume2 className="w-3 h-3 text-[#FFB800] shrink-0" />
                </div>
              </div>

              {/* Audio presets */}
              <div className="space-y-1.5">
                <p className="text-[10px] text-white/50 uppercase tracking-wider">Mode</p>
                <div className="flex gap-1.5 flex-wrap">
                  {AUDIO_PRESETS.map(function (p) {
                return <button key={p.id} onClick={function () {
                  setPreset(p.id);
                  try {
                    localStorage.setItem('audiopanel_preset', p.id);
                  } catch {}
                }} className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg border transition-all ${preset === p.id ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/40 hover:border-white/20'}`}>
                      <span>{p.icon}</span> {p.label}
                    </button>;
              })}
                </div>
              </div>

              {/* EQ visualizer */}
              <div className="space-y-1">
                <p className="text-[10px] text-white/40 uppercase tracking-wider">EQ Preview</p>
                <div className="flex items-end gap-0.5 h-8 bg-black/20 rounded px-2 py-1">
                  {activeEq.map(function (v, i) {
                var pct = Math.max(0, (v + 4) / 8);
                return <div key={i} className="flex-1 rounded-sm transition-all duration-200" style={{
                  height: `${pct * 100}%`,
                  minHeight: 2,
                  background: v > 2 ? '#FF2040' : v > 0 ? '#FFB800' : '#00FF88'
                }} />;
              })}
                </div>
              </div>

              {/* Background music genre */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Music className="w-3.5 h-3.5 text-[#FF8C00]" />
                  <span className="text-[10px] text-white/60 uppercase tracking-wider">Background Music</span>
                  {bgMusic && <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{
                background: 'rgba(255,184,0,0.15)',
                color: '#FFB800'
              }}>ON</span>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {BG_MUSIC_GENRES.map(function (g) {
                return <button key={g.id} onClick={function () {
                  setBgMusicGenre(g.id);
                  try {
                    localStorage.setItem('audiopanel_bgmusic', g.id);
                  } catch {}
                }} className={`text-[10px] px-2 py-0.5 rounded border transition-all ${bgMusicGenre === g.id ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/40 hover:border-white/20'}`}>
                      {g.label}
                    </button>;
              })}
                </div>
              </div>

              {/* Per-speaker volumes */}
              {audioOnlyParticipants.length > 0 && <div className="space-y-2">
                  <p className="text-[10px] text-white/50 uppercase tracking-wider">Speaker Volumes</p>
                  {audioOnlyParticipants.map(function (p) {
              return <div key={p.id} className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-gradient-to-br from-[#FF1564] to-[#FFB800] flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                        {p.user_name && p.user_name.charAt(0) && p.user_name.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-[10px] text-white/60 w-16 truncate">{p.user_name}</span>
                      <input type="range" value={volumes[p.id] != null ? volumes[p.id] : 80} onChange={function (e) {
                  return setVolumes(function (prev) {
                    return {
                      ...prev,
                      [p.id]: +e.target.value
                    };
                  });
                }} min={0} max={100} step={5} style={{
                  flex: 1,
                  accentColor: '#FFB800'
                }} />
                      <span className="text-[11px] text-white/30 w-7 text-right">{volumes[p.id] != null ? volumes[p.id] : 80}%</span>
                    </div>;
            })}
                </div>}

              {/* Soundboard */}
              <div className="border-t border-white/5 pt-3">
                <SoundboardWidget isVisible={true} disabled={false} />
              </div>

              {/* Audio only mode info */}
              <div className="bg-[#FFB800]/5 border border-[#FFB800]/15 rounded-lg p-2">
                <div className="flex items-center gap-1.5">
                  <Radio className="w-3 h-3 text-[#FFB800]" />
                  <p className="text-[10px] text-[#FFB800] font-semibold">Audio-Only Mode Active</p>
                </div>
                <p className="text-[11px] text-white/30 mt-0.5">Saves bandwidth — video off, audio on</p>
              </div>
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}