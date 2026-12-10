import React from 'react';
import { VOICE_PRESETS } from '../voiceFx.js';

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

// Bottom sheet: pick a voice, optionally hear yourself (headphones).
export default function VoiceChangerSheet(props) {
  return (
    <div role="dialog" aria-label="Voice changer"
      onClick={function(e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'absolute', inset: 0, zIndex: 75, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div style={{ width: '100%', background: 'var(--surf)', borderRadius: '22px 22px 0 0', border: '1px solid rgba(var(--gold-rgb),.2)', padding: '18px 18px 28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontFamily: FONT, fontSize: 22, fontWeight: 700, color: INK }}>🎭 Voice changer</div>
          <button onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: MUTED, fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontFamily: FONT, fontSize: 14, color: MUTED, marginTop: 2 }}>
          Everyone in the room hears the voice you pick. Switching is instant.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 14 }}>
          {VOICE_PRESETS.map(function(p) {
            var on = props.preset === p.id;
            return (
              <button key={p.id} onClick={function() { props.onPick(p.id); }} aria-pressed={on}
                style={{ padding: '12px 6px', borderRadius: 16, cursor: 'pointer', background: on ? 'rgba(var(--gold-rgb),.16)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (on ? 'rgba(var(--gold-rgb),.6)' : 'rgba(var(--ink-rgb),.09)'), color: on ? GOLD : INK, fontFamily: FONT, fontSize: 15, fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 24 }} aria-hidden="true">{p.icon}</span>{p.label}
              </button>
            );
          })}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, padding: '12px 14px', borderRadius: 14, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid rgba(var(--ink-rgb),.08)', cursor: props.preset === 'none' ? 'not-allowed' : 'pointer', opacity: props.preset === 'none' ? .5 : 1 }}>
          <span>
            <span style={{ fontFamily: FONT, fontSize: 16, fontWeight: 700, color: INK, display: 'block' }}>🎧 Hear myself</span>
            <span style={{ fontFamily: MONO, fontSize: 9, color: MUTED }}>Use headphones to avoid echo</span>
          </span>
          <input type="checkbox" checked={!!props.hearMyself} disabled={props.preset === 'none'}
            onChange={function(e) { props.onHearMyself(e.target.checked); }}
            style={{ width: 22, height: 22, accentColor: GOLD }} />
        </label>
      </div>
    </div>
  );
}
