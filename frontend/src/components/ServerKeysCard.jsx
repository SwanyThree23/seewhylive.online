import React, { useEffect, useState } from 'react';

// Admin: paste provider keys from a phone (server/lib/serverKeys.js).
// Write-only: the server never sends a key back, only whether it is set.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong.'); e.body = j; throw e; } return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, color: 'var(--text)' };
var btn = function(primary) {
  return { minHeight: 44, padding: '0 14px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600, flexShrink: 0,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.4)') };
};

function KeyRow(props) {
  var k = props.k;
  var [val, setVal] = useState('');
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState(null);
  var canPaste = typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function';

  var save = function(v) {
    var value = v != null ? v : val;
    if (!String(value || '').trim()) { setMsg({ bad: true, text: 'Paste the key first.' }); return; }
    setBusy(true); setMsg(null);
    api('/api/admin/server-keys/' + k.name, { method: 'PUT', body: JSON.stringify({ value: value }) }).then(function(j) {
      setBusy(false); setVal(''); setMsg({ text: 'Saved ✓' }); props.onSaved(j.keys);
    }, function(e) { setBusy(false); setMsg({ bad: true, text: e.message }); });
  };
  var paste = function() {
    navigator.clipboard.readText().then(function(t) {
      if (!t) { setMsg({ bad: true, text: 'The clipboard is empty. Copy the key first.' }); return; }
      setVal(t); save(t);
    }, function() { setMsg({ bad: true, text: 'Your browser blocked reading the clipboard. Long-press the box and choose Paste.' }); });
  };

  return (
    <div data-testid={'key-' + k.name} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 15 }}>{k.label}</strong>
        <span data-testid="key-state" style={{ fontSize: 12, fontWeight: 700, color: k.set ? '#2E8B57' : 'var(--muted)' }}>{k.set ? '● Set' : '○ Not set'}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>{k.what}. Get it at {k.where}.</div>
      <div style={{ display: 'flex', gap: 8 }}>
        {canPaste && <button data-testid="key-paste" disabled={busy} style={btn(true)} onClick={paste}>📋 Paste</button>}
        <input data-testid="key-input" type="password" value={val} onChange={function(e) { setVal(e.target.value); }}
          placeholder={(k.set ? 'Replace: ' : '') + k.example} aria-label={k.label + ' key'}
          autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', padding: '0 12px', fontSize: 16, background: 'transparent', color: 'inherit' }} />
        <button data-testid="key-save" disabled={busy || !val} style={btn(!canPaste)} onClick={function() { save(); }}>{busy ? '…' : 'Save'}</button>
      </div>
      {msg && <div role={msg.bad ? 'alert' : 'status'} style={{ fontSize: 13, color: msg.bad ? '#C0392B' : '#2E8B57' }}>{msg.text}</div>}
    </div>
  );
}

export default function ServerKeysCard(props) {
  var addToast = props.addToast || function() {};
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var [saved, setSaved] = useState(false);
  var [restarting, setRestarting] = useState(false);

  var load = function() { api('/api/admin/server-keys').then(setData, function(e) { setErr(e.message); }); };
  useEffect(load, []);

  var restart = function(force) {
    setRestarting(true);
    api('/api/admin/server-keys/restart', { method: 'POST', body: JSON.stringify({ force: !!force }) }).then(function() {
      addToast('Restarting… the site is back in about 20 seconds.', 'info');
      setTimeout(function() { setRestarting(false); setSaved(false); load(); }, 20000);
    }, function(e) {
      setRestarting(false);
      if (e.body && e.body.liveRooms && window.confirm(e.message + ' Restart anyway?')) restart(true);
      else addToast(e.message, 'error');
    });
  };

  if (err) return <div data-testid="server-keys" style={card}><strong>Server keys</strong><div style={{ fontSize: 13, color: '#C0392B' }}>{err}</div></div>;
  if (!data) return <div data-testid="server-keys" style={card}><strong>Server keys</strong><div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div></div>;
  return (
    <div data-testid="server-keys" style={card}>
      <div>
        <strong style={{ fontSize: 17 }}>🔑 Server keys</strong>
        <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, marginTop: 4 }}>
          Copy a key in the provider’s app, then tap <b>Paste</b>. It goes straight into the server’s settings and is never shown again, here or anywhere.
        </div>
      </div>
      {data.keys.map(function(k) { return <KeyRow key={k.name} k={k} onSaved={function(keys) { setData(Object.assign({}, data, { keys: keys })); setSaved(true); }} />; })}
      {saved && (
        <div data-testid="keys-apply" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
          <div style={{ fontSize: 13, lineHeight: 1.5 }}>Most features use a new key right away. Voice typing and Remix voices start after a restart.</div>
          {data.canRestart
            ? <button data-testid="keys-restart" disabled={restarting} style={btn(true)} onClick={function() { restart(false); }}>{restarting ? 'Restarting…' : 'Apply now (restart server)'}</button>
            : <div style={{ fontSize: 12, color: 'var(--muted)' }}>They’ll start after the next deploy.</div>}
        </div>
      )}
    </div>
  );
}
