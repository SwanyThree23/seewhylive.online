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

// ── Connections summary: does each saved key actually work? ──
function stateDot(st) {
  if (st === 'ok') return { c: '#2E8B57', t: '● Working' };
  if (st === 'bad') return { c: '#C0392B', t: '● Refused' };
  if (st === 'error') return { c: '#D4A017', t: '● No answer' };
  return { c: 'var(--muted)', t: '○ Not set' };
}
function ConnectionsSummary(props) {
  var [res, setRes] = useState(null);
  var [busy, setBusy] = useState(false);
  var [err, setErr] = useState('');
  var run = function() {
    setBusy(true); setErr('');
    api('/api/admin/server-keys/check', { method: 'POST', body: '{}' }).then(function(j) { setBusy(false); setRes(j); }, function(e) { setBusy(false); setErr(e.message); });
  };
  useEffect(function() { if (props.stamp) run(); }, [props.stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="connections" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 15 }}>Connections</strong>
        <button data-testid="connections-check" disabled={busy} style={btn(false)} onClick={run}>{busy ? 'Checking…' : 'Check connections'}</button>
      </div>
      {!res && !err && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Tap Check to test each saved key with a free, read-only call to its provider.</div>}
      {err && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{err}</div>}
      {res && res.results.map(function(r) {
        var d = stateDot(r.state);
        return (
          <div key={r.name} data-testid={'conn-' + r.name} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', fontSize: 13 }}>
            <span style={{ minWidth: 92, fontWeight: 600 }}>{r.label}</span>
            <span style={{ color: d.c, fontWeight: 700, fontSize: 12 }}>{d.t}</span>
            {r.state !== 'unset' && r.note !== 'Working' && <span style={{ color: 'var(--muted)', fontSize: 12 }}>{r.note}</span>}
          </div>
        );
      })}
      {res && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
          <span style={{ minWidth: 92, fontWeight: 600 }}>TURN relay</span>
          <span style={{ color: res.turn.configured ? '#2E8B57' : '#C0392B', fontWeight: 700, fontSize: 12 }}>{res.turn.configured ? '● Set up' : '● Not set up'}</span>
          <RelayTest />
        </div>
      )}
    </div>
  );
}

// ── Relay test: can THIS device reach the server through the TURN relay? ──
function RelayTest() {
  var [st, setSt] = useState('');
  var run = function() {
    setSt('testing');
    api('/api/turn/credentials', { method: 'POST', body: '{}' }).then(function(c) {
      var pc;
      try { pc = new RTCPeerConnection({ iceServers: c.iceServers, iceTransportPolicy: 'relay' }); } catch (e) { setSt('fail:This browser can’t run the test.'); return; }
      var done = false;
      var finish = function(ok, why) { if (done) return; done = true; try { pc.close(); } catch (e) {} setSt(ok ? 'ok' : 'fail:' + why); };
      pc.onicecandidate = function(ev) {
        if (ev.candidate && / typ relay /.test(ev.candidate.candidate)) finish(true);
        if (!ev.candidate) finish(false, 'No relay route from this network.');
      };
      pc.createDataChannel('relay-test');
      pc.createOffer().then(function(o) { return pc.setLocalDescription(o); }).catch(function() { finish(false, 'Could not start the test.'); });
      setTimeout(function() { finish(false, 'The relay didn’t answer in 8 seconds.'); }, 8000);
    }, function(e) { setSt('fail:' + e.message); });
  };
  var label = st === 'testing' ? 'Testing…' : st === 'ok' ? '✓ Relay works from this device' : 'Test relay';
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <button data-testid="relay-test" disabled={st === 'testing'} style={Object.assign(btn(false), { minHeight: 36 })} onClick={run}>{label}</button>
      {st.indexOf('fail:') === 0 && <span role="alert" style={{ fontSize: 12, color: '#C0392B' }}>{st.slice(5)}</span>}
    </span>
  );
}

// ── Voice picker with a preview strip (OpenAI read-aloud voices) ──
var VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
function VoicePicker(props) {
  var [current, setCurrent] = useState(props.value || 'nova');
  var [playing, setPlaying] = useState('');
  var [msg, setMsg] = useState(null);
  var cache = useState({})[0];
  var audioRef = React.useRef(null);
  useEffect(function() { setCurrent(props.value || 'nova'); }, [props.value]);
  var play = function(v) {
    if (audioRef.current) { try { audioRef.current.pause(); } catch (e) {} }
    var go = function(url) { var a = new Audio(url); audioRef.current = a; setPlaying(v); a.onended = function() { setPlaying(''); }; a.play().catch(function() { setPlaying(''); }); };
    if (cache[v]) { go(cache[v]); return; }
    setPlaying(v);
    fetch('/api/tts', { method: 'POST', headers: auth({ 'Content-Type': 'application/json' }), body: JSON.stringify({ voice: v, text: 'Hi, I’m ' + v + '. Welcome to SeeWhy LIVE!' }) })
      .then(function(r) { if (!r.ok) throw new Error(r.status === 503 ? 'Add the OpenAI key first to hear voices.' : 'Couldn’t play that sample.'); return r.blob(); })
      .then(function(b) { cache[v] = URL.createObjectURL(b); go(cache[v]); }, function(e) { setPlaying(''); setMsg({ bad: true, text: e.message }); });
  };
  var choose = function(v) {
    setMsg(null);
    api('/api/admin/server-keys/TTS_VOICE', { method: 'PUT', body: JSON.stringify({ value: v }) }).then(function(j) {
      setCurrent(v); setMsg({ text: 'Voice set to ' + v + ' ✓' }); props.onSaved(j.keys);
    }, function(e) { setMsg({ bad: true, text: e.message }); });
  };
  return (
    <div data-testid="voice-picker" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
      <strong style={{ fontSize: 15 }}>Voice</strong>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>The voice of the AI assistants that talk (OpenAI voices). Tap ▶ to hear one, then Use. Each sample is a tiny OpenAI charge.</div>
      <div data-testid="voice-strip" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, WebkitOverflowScrolling: 'touch' }}>
        {VOICES.map(function(v) {
          var on = v === current;
          return (
            <div key={v} data-testid={'voice-' + v} style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '8px 10px', borderRadius: 10, minWidth: 74,
              border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'), background: on ? 'rgba(var(--gold-rgb),.12)' : 'transparent' }}>
              <span style={{ fontSize: 13, fontWeight: 600, textTransform: 'capitalize' }}>{v}</span>
              <button type="button" aria-label={'Hear ' + v} onClick={function() { play(v); }} style={Object.assign(btn(false), { minHeight: 34, padding: '0 10px', fontSize: 13 })}>{playing === v ? '♪' : '▶'}</button>
              {on ? <span style={{ fontSize: 11, color: '#2E8B57', fontWeight: 700 }}>In use</span>
                : <button type="button" onClick={function() { choose(v); }} style={Object.assign(btn(true), { minHeight: 30, padding: '0 10px', fontSize: 12 })}>Use</button>}
            </div>
          );
        })}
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

  var [stamp, setStamp] = useState(0);
  var load = function() { api('/api/admin/server-keys').then(setData, function(e) { setErr(e.message); }); };
  useEffect(load, []);
  // Live: refresh what's set every 20 s while this page is open (another admin or a deploy may change it).
  useEffect(function() { var t = setInterval(function() { api('/api/admin/server-keys').then(setData, function() {}); }, 20000); return function() { clearInterval(t); }; }, []);
  var onSaved = function(keys) { setData(function(d) { return Object.assign({}, d, { keys: keys }); }); setSaved(true); setStamp(Date.now()); };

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
      <ConnectionsSummary stamp={stamp} />
      {['AI', 'Email', 'LiveKit', 'TURN'].map(function(g) {
        var rows = data.keys.filter(function(k) { return (k.group || 'AI') === g && !k.public; });
        if (!rows.length) return null;
        return (
          <div key={g} data-testid={'group-' + g} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 11, letterSpacing: 1.5, fontWeight: 700, color: 'var(--gold)', marginTop: 6 }}>{g.toUpperCase()}</div>
            {g === 'LiveKit' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Stored safely for a future LiveKit room server. Nothing uses them yet, but Check connections tells you if they work.</div>}
            {g === 'TURN' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Already set up automatically on every deploy. Only paste here to use a TURN server of your own; a wrong value stops viewers on strict networks from getting video.</div>}
            {rows.map(function(k) { return <KeyRow key={k.name} k={k} onSaved={onSaved} />; })}
          </div>
        );
      })}
      <VoicePicker value={(data.keys.filter(function(k) { return k.name === 'TTS_VOICE'; })[0] || {}).value} onSaved={onSaved} />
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
