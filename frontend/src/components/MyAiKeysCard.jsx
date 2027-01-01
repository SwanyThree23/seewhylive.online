import React, { useEffect, useRef, useState } from 'react';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

// Your own AI keys (server: /api/me/ai-keys, lib/aiKeyLend.js). Sealed in
// your vault and write-only: the app only ever shows whether one is saved.
// Your shows (AURA, captions) and your AI tools (Remix Studio, notebooks)
// run on them, billed to your own account.

var INFO = {
  openrouter: { icon: '🧠', powers: 'AURA in your shows, Remix Studio, notebooks', where: 'openrouter.ai → Keys', ph: 'sk-or-…' },
  openai: { icon: '🎙', powers: 'live captions when you stream from OBS', where: 'platform.openai.com → API keys', ph: 'sk-…' },
  elevenlabs: { icon: '🔊', powers: 'AI voices, notebook podcasts and panels', where: 'elevenlabs.io → Developers → API keys', ph: 'API key' },
  heygen: { icon: '🧑‍💼', powers: 'talking-avatar videos of notebook podcasts and panels', where: 'app.heygen.com → Settings → API', ph: 'API key' }
};

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}

var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
var btn = function(primary) {
  return { minHeight: 44, padding: '0 14px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600, flexShrink: 0,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)') };
};

function Row(props) {
  var k = props.k; var info = INFO[k.id] || {};
  var [val, setVal] = useState('');
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState(null);
  var ref = useRef(null);
  var save = function(v) {
    var value = v != null ? v : val;
    if (!String(value || '').trim()) { setMsg({ bad: true, text: 'Paste the key first.' }); return; }
    setBusy(true); setMsg(null);
    api('/api/me/ai-keys/' + k.id, { method: 'PUT', body: JSON.stringify({ key: value }) })
      .then(function() { setVal(''); setMsg({ text: 'Saved and sealed. Only you can use it.' }); props.reload(); })
      .catch(function(e) { setMsg({ bad: true, text: e.message }); })
      .then(function() { setBusy(false); });
  };
  var remove = function() {
    setBusy(true); setMsg(null);
    api('/api/me/ai-keys/' + k.id, { method: 'DELETE' })
      .then(function(r) { setMsg({ text: 'Deleted.' + (r.loansEnded ? ' It was lent to ' + r.loansEnded + ' show' + (r.loansEnded > 1 ? 's' : '') + '; those loans ended.' : '') }); props.reload(); })
      .catch(function(e) { setMsg({ bad: true, text: e.message }); })
      .then(function() { setBusy(false); });
  };
  return (
    <div data-testid={'myai-' + k.id} style={{ borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 18 }}>{info.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: 'var(--text)' }}>{k.label}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>For {info.powers}</div>
        </div>
        <span data-testid={'myai-state-' + k.id} style={{ fontSize: 11, fontFamily: "'DM Mono',monospace", color: k.saved ? '#2E8B57' : 'var(--muted)' }}>{k.saved ? '🔒 SAVED' : 'NOT SET'}</span>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input ref={ref} data-testid={'myai-input-' + k.id} type="password" autoComplete="off" spellCheck={false} value={val}
          placeholder={k.saved ? 'Paste a new key to replace it' : info.ph} onChange={function(e) { setVal(cleanKey(e.target.value)); }}
          style={{ flex: 1, minWidth: 0, minHeight: 44, boxSizing: 'border-box', background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, color: 'var(--text)', padding: '0 12px', fontFamily: "'DM Mono',monospace", fontSize: 13 }} />
        <PasteKeyButton label="Paste API key" inputRef={ref} testid={'myai-paste-' + k.id} onPaste={function(v) { setVal(v); save(v); }} />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button data-testid={'myai-save-' + k.id} style={btn(true)} disabled={busy} onClick={function() { save(); }}>{busy ? 'Saving…' : k.saved ? 'Replace' : 'Save'}</button>
        {k.saved && <button data-testid={'myai-delete-' + k.id} style={btn(false)} disabled={busy} onClick={remove}>Delete</button>}
        <span style={{ fontSize: 11, color: 'var(--muted)', alignSelf: 'center' }}>Get one: {info.where}</span>
      </div>
      {msg && <div role={msg.bad ? 'alert' : 'status'} style={{ fontSize: 12, color: msg.bad ? '#FF1A3C' : '#2E8B57' }}>{msg.text}</div>}
    </div>
  );
}

export default function MyAiKeysCard() {
  var [keys, setKeys] = useState(null);
  var [error, setError] = useState('');
  var load = function() { api('/api/me/ai-keys').then(function(j) { setKeys(j.keys || []); setError(''); }).catch(function(e) { setError(e.message); }); };
  useEffect(load, []);
  return (
    <div data-testid="my-ai-keys" style={card}>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>🧠 YOUR AI KEYS</div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
        Bring your own AI keys. Your shows and your AI tools run on them, billed to your own account with that service (and the daily remix limit lifts).
        Keys are sealed in your vault: nobody can see them, not even you after saving. You can lend one to a show you're crewing in 📡 → Show AI keys.
      </div>
      {error && <div role="alert" style={{ fontSize: 12, color: '#FF1A3C' }}>{error}</div>}
      {!keys && !error && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>}
      {(keys || []).map(function(k) { return <Row key={k.id} k={k} reload={load} />; })}
    </div>
  );
}
