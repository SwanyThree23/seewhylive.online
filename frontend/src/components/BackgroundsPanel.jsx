import React, { useEffect, useState } from 'react';
import { BACKGROUNDS, CATEGORIES, inCategory, search, styleFor, aiBackground } from '../backgrounds.js';

var MOODS = [['none', 'Any'], ['calm', 'Calm'], ['bold', 'Bold'], ['cozy', 'Cozy'], ['studio', 'Studio'], ['neon', 'Neon']];
function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }

// "Create with AI": the server draws a background from a description.
function AiMaker(props) {
  var [prompt, setPrompt] = useState('');
  var [mood, setMood] = useState('none');
  var [busy, setBusy] = useState(false);
  var [err, setErr] = useState('');
  var [done, setDone] = useState(false);
  var info = props.info;
  if (!info) return null;
  if (!info.available) return <div style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 10px' }}>AI backgrounds aren't set up on this server yet.</div>;
  var out = info.left && (info.left.hour === 0 || info.left.day === 0);
  function go() {
    if (busy || prompt.trim().length < 3) return;
    setBusy(true); setErr(''); setDone(false);
    fetch('/api/ai-backgrounds', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ prompt: prompt, mood: mood }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'Something went wrong.' }; }); })
      .then(function (res) {
        setBusy(false);
        if (!res || !res.ok) { setErr((res && res.error) || 'Something went wrong.'); return; }
        setPrompt(''); setDone(true);
        props.onMade(res);
      })
      .catch(function () { setBusy(false); setErr("Couldn't reach the server. Try again."); });
  }
  return (
    <div data-testid="ai-maker" style={{ border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 12, padding: 10, marginBottom: 10, flexShrink: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>✨ Create with AI</div>
        {info.left && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{info.left.day} left today</div>}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <input value={prompt} onChange={function (e) { setPrompt(e.target.value); }} onKeyDown={function (e) { if (e.key === 'Enter') go(); }}
          maxLength={300} disabled={busy || out} placeholder="A rooftop at sunset, soft city lights" aria-label="Describe a background" data-testid="ai-prompt"
          style={{ flex: 1, minWidth: 0, minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 15, padding: '0 10px', boxSizing: 'border-box' }} />
        <button type="button" onClick={go} disabled={busy || out || prompt.trim().length < 3} data-testid="ai-make"
          style={{ minHeight: 38, padding: '0 14px', borderRadius: 8, border: 'none', background: AC, color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 14, cursor: busy ? 'progress' : 'pointer', opacity: busy || out || prompt.trim().length < 3 ? 0.5 : 1, whiteSpace: 'nowrap' }}>
          {busy ? 'Making…' : 'Make it'}
        </button>
      </div>
      <div role="radiogroup" aria-label="Mood" style={{ display: 'flex', gap: 6, marginTop: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {MOODS.map(function (m) {
          var on = mood === m[0];
          return <button key={m[0]} type="button" role="radio" aria-checked={on} onClick={function () { setMood(m[0]); }}
            style={{ flexShrink: 0, minHeight: 28, padding: '0 10px', borderRadius: 999, border: '1px solid ' + (on ? AC : 'rgba(var(--ink-rgb),.15)'), background: on ? 'rgba(255,21,100,.1)' : 'transparent', color: on ? 'var(--text)' : 'var(--muted)', fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{m[1]}</button>;
        })}
      </div>
      {busy && <div role="status" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Drawing your background. This takes about 20 seconds.</div>}
      {out && !busy && <div role="status" style={{ fontSize: 12, color: '#B86E0A', marginTop: 6 }}>{info.left.day === 0 ? "You've made today's backgrounds. More tomorrow." : 'That is the limit for this hour. More soon.'}</div>}
      {done && !busy && <div role="status" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Ready below. Tap it to put it on air for everyone.</div>}
      {err && <div role="alert" style={{ fontSize: 12, color: '#B86E0A', marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// Stage background library. props: current (id|null), onPick(id|null),
// onClose. Picking applies at once for the whole room.
var COND = "'Barlow Condensed',sans-serif";
var AC = 'var(--ac, #FF1564)';

export default function BackgroundsPanel(props) {
  var [cat, setCat] = useState('all');
  var [q, setQ] = useState('');
  var [ai, setAi] = useState(null); // { available, left, items }
  useEffect(function () {
    if (!props.canMakeAi) return;
    var t = token();
    if (!t) return;
    fetch('/api/ai-backgrounds/mine', { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) { if (res && res.ok) setAi(res); })
      .catch(function () {});
  }, [props.canMakeAi]);
  var mine = ((ai && ai.items) || []).map(function (it) { return aiBackground(it.id, it.prompt); });
  var lib = cat === 'ai' ? [] : BACKGROUNDS.filter(function (b) { return inCategory(b, cat); });
  var list = search((cat === 'all' || cat === 'ai' ? mine : []).concat(lib), q);
  var cats = mine.length ? CATEGORIES.slice(0, 1).concat([{ id: 'ai', name: 'My AI' }], CATEGORIES.slice(1)) : CATEGORIES;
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
        {props.canMakeAi && <AiMaker info={ai} onMade={function (res) {
          setAi(function (prev) { return Object.assign({}, prev, { items: [{ id: res.id, prompt: res.prompt }].concat((prev && prev.items) || []), left: prev && prev.left ? { hour: Math.max(0, prev.left.hour - 1), day: Math.max(0, prev.left.day - 1) } : null }); });
          setQ(''); setCat('ai'); // shown first under My AI; tap it to put it on air
        }} />}
        <input type="search" value={q} onChange={function (e) { setQ(e.target.value); }} placeholder="Search (ocean, glow, dots…)" aria-label="Search backgrounds" data-testid="bg-search"
          style={{ minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 15, padding: '0 10px', marginBottom: 8, boxSizing: 'border-box', width: '100%', flexShrink: 0 }} />
        <div role="tablist" aria-label="Categories" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', flexShrink: 0 }}>
          {cats.map(function (c) {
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
