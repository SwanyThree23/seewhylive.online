import React from 'react';
import { Loader2, Wand2 } from 'lucide-react';
import DiscussionPicker from '@/components/storyboard/DiscussionPicker';
import AppSelect from '@/components/ui/AppSelect';

var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var GOLD = '#FFB800';
var TONES = ['Cinematic', 'High energy', 'Documentary', 'Comedy', 'Dramatic', 'Tutorial'];
var ASPECTS = [{ id: '9:16', label: '9:16' }, { id: '16:9', label: '16:9' }];
var FRAMES = [4, 6, 8, 10];

var label = { ...T, fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' };

function Pill({ active, children, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="px-3 rounded-lg text-xs font-bold transition-all active:scale-95"
      style={{
        ...T, minHeight: 40,
        background: active ? 'rgba(255,184,0,0.16)' : 'rgba(255,255,255,0.04)',
        border: `1px solid ${active ? 'rgba(255,184,0,0.45)' : 'rgba(255,255,255,0.08)'}`,
        color: active ? GOLD : 'rgba(255,255,255,0.55)',
      }}>
      {children}
    </button>
  );
}

export default function StoryboardSetup({
  discussions, selected, onToggle, brief, setBrief,
  tone, setTone, frames, setFrames, aspect, setAspect, onGenerate, generating,
}) {
  return (
    <div className="rounded-2xl p-4 space-y-4"
      style={{ background: 'rgba(11,11,24,0.72)', border: '1px solid rgba(255,184,0,0.16)' }}>

      <div className="space-y-2">
        <p style={label}>1 · Panel discussion</p>
        <p className="text-[11px]" style={{ ...T, color: 'rgba(255,255,255,0.35)' }}>
          Pick the posts the story should grow out of.
        </p>
        <div className="max-h-64 overflow-y-auto pr-1">
          <DiscussionPicker discussions={discussions} selected={selected} onToggle={onToggle} />
        </div>
      </div>

      <div className="space-y-2">
        <p style={label}>2 · Your input</p>
        <textarea
          value={brief}
          onChange={e => setBrief(e.target.value)}
          rows={4}
          placeholder="What happens in this piece? Characters, setting, the beat you want to hit…"
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none resize-none"
          style={{
            ...T, background: 'rgba(3,3,10,0.7)', border: '1px solid rgba(255,255,255,0.09)',
            color: '#F0F0FF', minHeight: 96,
          }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <p style={label}>Tone</p>
          <AppSelect value={tone} onChange={e => setTone(e.target.value)}
            className="w-full rounded-lg px-2 text-xs font-bold outline-none"
            style={{ ...T, minHeight: 40, background: 'rgba(3,3,10,0.7)', border: '1px solid rgba(255,255,255,0.09)', color: '#F0F0FF' }}>
            {TONES.map(t => <option key={t} value={t}>{t}</option>)}
          </AppSelect>
        </div>
        <div className="space-y-1.5">
          <p style={label}>Frames</p>
          <div className="flex gap-1.5">
            {FRAMES.map(f => (
              <Pill key={f} active={frames === f} onClick={() => setFrames(f)}>{f}</Pill>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p style={label}>Format</p>
          <div className="flex gap-1.5">
            {ASPECTS.map(a => (
              <Pill key={a.id} active={aspect === a.id} onClick={() => setAspect(a.id)}>{a.label}</Pill>
            ))}
          </div>
        </div>
      </div>

      <button type="button" onClick={onGenerate} disabled={generating}
        className="w-full flex items-center justify-center gap-2 rounded-xl font-black text-sm transition-all active:scale-[0.99]"
        style={{
          ...T, minHeight: 48,
          background: generating ? 'rgba(255,184,0,0.25)' : 'linear-gradient(135deg, #B37F00, #FFB800)',
          color: '#000', cursor: generating ? 'wait' : 'pointer',
        }}>
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
        {generating ? 'Storyboarding…' : 'Generate storyboard'}
      </button>
    </div>
  );
}