import React, { useState } from 'react';
import { LAYOUTS, sanitizeScene, sceneMatches, describe, MAX_SCENES } from '../scenes.js';
import { BACKGROUNDS, PALETTES } from '../backgrounds.js';
import SwSelect from './SwSelect.jsx';

// Scene switcher strip (host and co-hosts) + the scene editor sheet.
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var AC = 'var(--ac, #FF1564)';

function layoutIcon(id) { var l = LAYOUTS.filter(function (x) { return x.id === id; })[0]; return l ? l.icon : '▦'; }

// props: scenes, keys, layout, onGo(scene), onEdit(scene|null), switching (id|null)
export default function ScenesBar(props) {
  var scenes = props.scenes || [];
  return (
    <div data-testid="scenes-bar" role="toolbar" aria-label="Scenes"
      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none', fontFamily: COND }}>
      <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: 1, color: 'var(--muted)', flexShrink: 0, textTransform: 'uppercase' }}>Scenes</span>
      {scenes.map(function (s, i) {
        var on = sceneMatches(s, props.keys, props.layout);
        var busy = props.switching === s.id;
        return (
          <div key={s.id} style={{ display: 'flex', flexShrink: 0, borderRadius: 999, border: '1px solid ' + (on ? AC : 'rgba(var(--ink-rgb),.15)'), background: on ? 'rgba(255,21,100,.1)' : 'transparent', overflow: 'hidden' }}>
            <button type="button" onClick={function () { if (!on) props.onGo(s); }} aria-pressed={on} data-testid={'scene-' + i}
              title={describe(s)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 34, padding: '0 6px 0 12px', background: 'none', border: 'none', color: 'var(--text)', cursor: on ? 'default' : 'pointer', fontFamily: COND, fontWeight: on ? 800 : 600, fontSize: 14, opacity: busy ? 0.6 : 1 }}>
              {on && <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: AC }} />}
              <span aria-hidden="true" style={{ fontSize: 12, color: 'var(--muted)' }}>{s.brb ? '☕' : layoutIcon(s.layout)}</span>
              <span>{s.name}</span>
              {on && <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>(on air)</span>}
            </button>
            <button type="button" onClick={function () { props.onEdit(s); }} aria-label={'Edit ' + s.name}
              style={{ minHeight: 34, width: 28, background: 'none', border: 'none', borderLeft: '1px solid rgba(var(--ink-rgb),.1)', color: 'var(--muted)', cursor: 'pointer', fontSize: 12 }}>✎</button>
          </div>
        );
      })}
      {scenes.length < MAX_SCENES && (
        <button type="button" onClick={function () { props.onEdit(null); }} data-testid="scene-new"
          style={{ flexShrink: 0, minHeight: 34, padding: '0 12px', borderRadius: 999, border: '1px dashed rgba(var(--ink-rgb),.3)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', fontFamily: COND, fontWeight: 700, fontSize: 14 }}>+ Scene</button>
      )}
    </div>
  );
}

// props: scene (null = new), current (scene captured from what's on air),
// onSave(scene), onDelete(id), onClose
export function SceneEditor(props) {
  var start = sanitizeScene(props.scene || props.current || { name: 'New scene' });
  if (!props.scene) start.name = 'New scene';
  var [s, setS] = useState(start);
  function set(patch) { setS(function (prev) { return Object.assign({}, prev, patch); }); }
  var field = { width: '100%', minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 15, padding: '0 10px', boxSizing: 'border-box' };
  var label = { display: 'block', fontSize: 13, fontWeight: 700, margin: '12px 0 4px' };
  var row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '14px 0 4px' };
  function toggle(on, onChange, name) {
    return (
      <button type="button" role="switch" aria-checked={on} aria-label={name} onClick={onChange}
        style={{ width: 44, height: 24, borderRadius: 12, border: 'none', padding: 3, background: on ? AC : 'rgba(var(--ink-rgb),.2)', cursor: 'pointer', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start' }}>
        <span style={{ width: 18, height: 18, borderRadius: 9, background: '#fff' }} />
      </button>
    );
  }
  return (
    <div data-testid="scene-editor" role="dialog" aria-label="Edit scene"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 520, maxHeight: '88vh', boxSizing: 'border-box', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{props.scene ? 'Edit scene' : 'New scene'}</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>A scene switches the layout, background, lower third, ticker and break screen in one tap, for everyone watching.</div>
        {!props.scene && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Started from what's on screen now.</div>}

        <label style={label} htmlFor="scene-name">Name</label>
        <input id="scene-name" data-testid="scene-name" value={s.name} maxLength={40} onChange={function (e) { set({ name: e.target.value }); }} style={field} />

        <div style={label}>Layout</div>
        <div role="radiogroup" aria-label="Layout" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {LAYOUTS.map(function (l) {
            var on = s.layout === l.id;
            return (
              <button key={l.id} type="button" role="radio" aria-checked={on} onClick={function () { set({ layout: l.id }); }}
                style={{ minHeight: 56, borderRadius: 10, border: '2px solid ' + (on ? AC : 'rgba(var(--ink-rgb),.12)'), background: on ? 'rgba(255,21,100,.08)' : 'transparent', color: 'var(--text)', cursor: 'pointer', fontFamily: COND, fontWeight: 700, fontSize: 13 }}>
                <div style={{ fontSize: 20 }} aria-hidden="true">{l.icon}</div>{l.label}
              </button>
            );
          })}
        </div>

        <label style={label} htmlFor="scene-bg">Background</label>
        <SwSelect id="scene-bg" data-testid="scene-bg" value={s.bg === undefined ? 'keep' : (s.bg || 'none')}
          onChange={function (e) { var v = e.target.value; set({ bg: v === 'keep' ? undefined : (v === 'none' ? null : v) }); }} style={field}>
          <option value="keep">Keep the current background</option>
          <option value="none">No background</option>
          {s.bg && /^ai-/.test(s.bg) && <option value={s.bg}>AI background (this scene's)</option>}
          {PALETTES.map(function (p) {
            return (
              <optgroup key={p.id} label={p.name}>
                {BACKGROUNDS.filter(function (b) { return b.palette === p.id; }).map(function (b) { return <option key={b.id} value={b.id}>{b.name}</option>; })}
              </optgroup>
            );
          })}
        </SwSelect>

        <div style={row}><span style={{ fontWeight: 700, fontSize: 14 }}>Lower third</span>{toggle(!!s.lowerThird, function () { set({ lowerThird: s.lowerThird ? null : { text: '', subtitle: '' } }); }, 'Lower third')}</div>
        {s.lowerThird && (
          <div style={{ display: 'grid', gap: 6 }}>
            <input aria-label="Lower third title" placeholder="Title (e.g. your name or the topic)" value={s.lowerThird.text} maxLength={120} onChange={function (e) { set({ lowerThird: { text: e.target.value, subtitle: s.lowerThird.subtitle } }); }} style={field} />
            <input aria-label="Lower third subtitle" placeholder="Subtitle (optional)" value={s.lowerThird.subtitle} maxLength={120} onChange={function (e) { set({ lowerThird: { text: s.lowerThird.text, subtitle: e.target.value } }); }} style={field} />
          </div>
        )}

        <div style={row}><span style={{ fontWeight: 700, fontSize: 14 }}>Ticker</span>{toggle(s.ticker != null, function () { set({ ticker: s.ticker != null ? null : '' }); }, 'Ticker')}</div>
        {s.ticker != null && <input aria-label="Ticker text" placeholder="Scrolling text along the bottom" value={s.ticker} maxLength={200} onChange={function (e) { set({ ticker: e.target.value }); }} style={field} />}

        <div style={row}><span style={{ fontWeight: 700, fontSize: 14 }}>Break screen (be right back)</span>{toggle(!!s.brb, function () { set({ brb: s.brb ? null : { msg: '' } }); }, 'Break screen')}</div>
        {s.brb && <input aria-label="Break screen message" placeholder="Message (optional)" value={s.brb.msg} maxLength={100} onChange={function (e) { set({ brb: { msg: e.target.value } }); }} style={field} />}

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          {props.scene && (
            <button type="button" onClick={function () { props.onDelete(props.scene.id); }}
              style={{ minHeight: 42, padding: '0 14px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Delete</button>
          )}
          <button type="button" data-testid="scene-save" onClick={function () { props.onSave(sanitizeScene(Object.assign({}, s, { id: props.scene ? props.scene.id : s.id }))); }}
            style={{ flex: 1, minHeight: 42, borderRadius: 8, border: 'none', background: AC, color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>Save scene</button>
        </div>
      </div>
    </div>
  );
}
