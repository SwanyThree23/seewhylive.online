import React, { useState } from 'react';
import { BACKGROUNDS, CATEGORIES, inCategory, search, styleFor } from '../backgrounds.js';

// Stage background library. props: current (id|null), onPick(id|null),
// onClose. Picking applies at once for the whole room.
var COND = "'Barlow Condensed',sans-serif";
var AC = 'var(--ac, #FF1564)';

export default function BackgroundsPanel(props) {
  var [cat, setCat] = useState('all');
  var [q, setQ] = useState('');
  var list = search(BACKGROUNDS.filter(function (b) { return inCategory(b, cat); }), q);
  function tile(id, name, style, testid) {
    var on = (props.current || null) === id;
    return (
      <button key={id || 'none'} type="button" role="radio" aria-checked={on} onClick={function () { props.onPick(id); }} data-testid={testid}
        style={{ padding: 0, border: '2px solid ' + (on ? AC : 'transparent'), borderRadius: 10, background: 'transparent', cursor: 'pointer', overflow: 'hidden', textAlign: 'left' }}>
        <div aria-hidden="true" style={Object.assign({ aspectRatio: '16/9', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.1)' }, style)} />
        <div style={{ fontSize: 12, fontWeight: on ? 800 : 600, padding: '3px 2px', color: on ? 'var(--text)' : 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: COND }}>{name}</div>
      </button>
    );
  }
  return (
    <div data-testid="backgrounds-panel" role="dialog" aria-label="Stage background"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 600, maxHeight: '88vh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Stage background</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
          {BACKGROUNDS.length} free backgrounds, made for SeeWhy. Everyone in the room sees your pick, restreams and recordings too.
        </div>
        <input type="search" value={q} onChange={function (e) { setQ(e.target.value); }} placeholder="Search (ocean, glow, dots…)" aria-label="Search backgrounds" data-testid="bg-search"
          style={{ minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 15, padding: '0 10px', marginBottom: 8, boxSizing: 'border-box', width: '100%', flexShrink: 0 }} />
        <div role="tablist" aria-label="Categories" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', flexShrink: 0 }}>
          {CATEGORIES.map(function (c) {
            var on = cat === c.id;
            return (
              <button key={c.id} type="button" role="tab" aria-selected={on} onClick={function () { setCat(c.id); }}
                style={{ flexShrink: 0, minHeight: 32, padding: '0 12px', borderRadius: 999, border: '1px solid ' + (on ? AC : 'rgba(var(--ink-rgb),.15)'), background: on ? 'rgba(255,21,100,.1)' : 'transparent', color: on ? 'var(--text)' : 'var(--muted)', fontFamily: COND, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{c.name}</button>
            );
          })}
        </div>
        <div role="radiogroup" aria-label="Backgrounds" style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gridAutoRows: 'max-content', gap: 8, alignContent: 'start' }}>
          {cat === 'all' && !q && tile(null, 'None', { background: 'repeating-conic-gradient(rgba(var(--ink-rgb),.08) 0 25%, transparent 0 50%) 0 0 / 14px 14px' }, 'bg-none')}
          {list.map(function (b) { return tile(b.id, b.name, styleFor(b), 'bg-' + b.id); })}
          {!list.length && <div style={{ gridColumn: '1 / -1', fontSize: 13, color: 'var(--muted)', padding: 12 }}>Nothing matches “{q}”.</div>}
        </div>
      </div>
    </div>
  );
}
