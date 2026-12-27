import React from 'react';
import { PRESETS, presetChanges, activePreset, SLOW_STEPS } from '../roomPresets.js';

// ⚙ Room settings: every switch that shapes the room, in one place, with
// presets that set several at once. The live room owns the state and the
// socket calls; this sheet only shows them.
export default function RoomSettingsSheet({ state, apply, onClose }) {
  var current = activePreset(state);
  var rows = [
    { key: 'stageLocked', icon: '🎥', label: 'Ask before joining on camera', hint: 'Off: anyone in the room can hop on camera.' },
    { key: 'privateMode', icon: '🔒', label: 'Invite only', hint: 'New people knock, or use your invite link.' },
    { key: 'followersOnly', icon: '🤍', label: 'Followers only', hint: 'Only people who follow you can come in.' },
    { key: 'subscriberOnly', icon: '✦', label: 'Subscribers-only chat', hint: 'Only subscribers can write.' },
    { key: 'chatPaused', icon: '⏸', label: 'Pause chat', hint: 'Only the crew and people on camera can write.' }
  ];
  var font = "Inter,'DM Sans',system-ui,sans-serif";
  var sw = function (on) {
    return { width: 46, height: 28, borderRadius: 14, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, background: on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.18)', transition: 'background .15s' };
  };
  var knob = function (on) {
    return { position: 'absolute', top: 3, left: on ? 21 : 3, width: 22, height: 22, borderRadius: 11, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'left .15s' };
  };
  return (
    <div data-testid="room-settings" role="dialog" aria-label="Room settings" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 560, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--surf)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '10px 16px', paddingBottom: 'max(16px, env(safe-area-inset-bottom))', boxSizing: 'border-box', fontFamily: font }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(var(--ink-rgb),.2)', margin: '0 auto 10px' }} />
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <strong style={{ fontSize: 18, flex: 1 }}>⚙ Room settings</strong>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, color: 'var(--muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', letterSpacing: 1, textTransform: 'uppercase', margin: '4px 2px 8px' }}>Quick setup</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
          {PRESETS.map(function (p) {
            var on = current === p.id;
            return (
              <button key={p.id} type="button" data-testid={'room-preset-' + p.id} aria-pressed={on}
                onClick={function () { presetChanges(p, state).forEach(function (c) { apply(c.key, c.value); }); }}
                style={{ textAlign: 'left', minHeight: 76, padding: '10px 12px', borderRadius: 14, cursor: 'pointer', background: on ? 'rgba(var(--gold-rgb),.14)' : 'var(--card)', border: '1.5px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.12)'), color: 'var(--text)', font: 'inherit' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{p.icon} {p.name}{on ? ' ✓' : ''}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3, lineHeight: 1.35 }}>{p.hint}</div>
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', letterSpacing: 1, textTransform: 'uppercase', margin: '16px 2px 4px' }}>Switches</div>
        {rows.map(function (r) {
          var on = !!state[r.key];
          return (
            <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 2px', borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
              <span aria-hidden="true" style={{ fontSize: 20, width: 26, textAlign: 'center' }}>{r.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{r.label}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{r.hint}</div>
              </div>
              <button type="button" role="switch" aria-checked={on} aria-label={r.label} data-testid={'room-setting-' + r.key}
                onClick={function () { apply(r.key, !on); }} style={sw(on)}><span style={knob(on)} /></button>
            </div>
          );
        })}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 2px', borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
          <span aria-hidden="true" style={{ fontSize: 20, width: 26, textAlign: 'center' }}>🐌</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Slow chat</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Seconds each person waits between messages.</div>
          </div>
        </div>
        <div role="radiogroup" aria-label="Slow chat" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 38, paddingBottom: 6 }}>
          {SLOW_STEPS.map(function (s) {
            var on = (state.slowMode || 0) === s;
            return (
              <button key={s} type="button" role="radio" aria-checked={on} data-testid={'room-slow-' + s} onClick={function () { apply('slowMode', s); }}
                style={{ minWidth: 48, minHeight: 36, borderRadius: 18, cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: on ? 700 : 500, border: '1.5px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.18)'), background: on ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: 'var(--text)' }}>
                {s ? s + 's' : 'Off'}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
