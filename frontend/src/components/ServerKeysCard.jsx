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
      setBusy(false); setVal(''); setMsg({ text: k.restart ? 'Saved ✓ It starts working after a restart (button at the bottom).' : 'Saved ✓' }); props.onSaved(j.keys, k, j.warnings);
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
        {k.mode && <span data-testid="key-mode" style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, padding: '2px 8px', borderRadius: 999, color: k.mode === 'live' ? '#fff' : 'var(--text)', background: k.mode === 'live' ? '#C0392B' : 'rgba(var(--gold-rgb),.18)' }}>{k.mode === 'live' ? 'LIVE: REAL MONEY' : 'TEST MODE'}</span>}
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

// ── Activity: every call this server made to a provider (server/lib/keyActivity.js).
// Result and timing only: what was sent and what came back are never stored.
var RESULT = {
  ok: { c: '#2E8B57', t: '✓ OK' },
  refused: { c: '#C0392B', t: '✕ Refused' },
  failed: { c: '#C0392B', t: '✕ Provider error' },
  'no-answer': { c: '#D4A017', t: '… No answer' },
};
function ago(ts) {
  var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  return Math.round(s / 86400) + 'd ago';
}
function secs(ms) { return ms == null ? '–' : (ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s'); }
function chip(on) {
  return { minHeight: 36, padding: '0 12px', borderRadius: 18, cursor: 'pointer', fontSize: 13, fontWeight: 600, flexShrink: 0,
    background: on ? 'rgba(var(--gold-rgb),.2)' : 'transparent', color: 'var(--text)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)') };
}
function KeyActivity() {
  var [provider, setProvider] = useState('');
  var [range, setRange] = useState('7d');
  var [problems, setProblems] = useState(false);
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var load = function() {
    var q = '?range=' + range + (provider ? '&provider=' + provider : '') + (problems ? '&result=problems' : '');
    api('/api/admin/server-keys/activity' + q).then(function(j) { setErr(''); setData(j); }, function(e) { setErr(e.message); });
  };
  useEffect(function() {
    load();
    var t = setInterval(load, 20000);
    return function() { clearInterval(t); };
  }, [provider, range, problems]); // eslint-disable-line react-hooks/exhaustive-deps
  var row = { display: 'flex', gap: 8, overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 2 };
  return (
    <div data-testid="key-activity" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
      <strong style={{ fontSize: 15 }}>Activity</strong>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Every call this server made to a provider: when, for what, how long it took and how it went. What was sent and what came back are never stored. Kept 180 days.</div>
      <div style={row}>
        <button style={chip(!provider)} onClick={function() { setProvider(''); }}>All</button>
        {['openrouter', 'openai', 'elevenlabs', 'resend'].map(function(id) {
          var label = { openrouter: 'OpenRouter', openai: 'OpenAI', elevenlabs: 'ElevenLabs', resend: 'Resend' }[id];
          return <button key={id} data-testid={'act-p-' + id} style={chip(provider === id)} onClick={function() { setProvider(id); }}>{label}</button>;
        })}
      </div>
      <div style={row}>
        {['24h', '7d', '30d', '180d'].map(function(r) { return <button key={r} style={chip(range === r)} onClick={function() { setRange(r); }}>{r}</button>; })}
        <button data-testid="act-problems" style={chip(problems)} onClick={function() { setProblems(!problems); }}>Problems only</button>
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{err}</div>}
      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
          {data.providers.filter(function(p) { return !provider || p.id === provider; }).map(function(p) {
            return (
              <div key={p.id} data-testid={'act-sum-' + p.id} style={{ border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{p.label}</span>
                <span>{p.calls} {p.calls === 1 ? 'call' : 'calls'}{p.problems ? <span style={{ color: '#C0392B', fontWeight: 700 }}>{' · ' + p.problems + ' failed'}</span> : null}</span>
                <span style={{ color: 'var(--muted)' }}>{p.calls ? 'avg ' + secs(p.avgMs) + ' · last ' + ago(p.lastTs) : 'No calls'}</span>
              </div>
            );
          })}
        </div>
      )}
      {data && data.rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>No calls in this period.</div>}
      {data && data.rows.map(function(r, i) {
        var d = RESULT[r.result] || RESULT['no-answer'];
        return (
          <div key={r.ts + '-' + i} data-testid="act-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 8px', alignItems: 'baseline', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(var(--gold-rgb),.08)' }}>
            <span style={{ fontWeight: 600 }}>{r.label}</span>
            <span>{r.feature}</span>
            <span style={{ color: d.c, fontWeight: 700, fontSize: 12 }}>{d.t}{r.status && r.result !== 'ok' ? ' (' + r.status + ')' : ''}</span>
            <span style={{ color: 'var(--muted)', fontSize: 12, marginLeft: 'auto' }}>{secs(r.ms)} · {ago(r.ts)}{r.whose === 'creator' ? ' · creator’s key' : ''}</span>
          </div>
        );
      })}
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
  var [needsRestart, setNeedsRestart] = useState(false);
  var onSaved = function(keys, k, warnings) {
    setData(function(d) { return Object.assign({}, d, { keys: keys }, warnings ? { warnings: warnings } : {}); });
    setSaved(true); setStamp(Date.now());
    if (k && k.restart) setNeedsRestart(true);
  };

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
      {(data.warnings || []).map(function(w) {
        return <div key={w.id} role="alert" data-testid={'keys-warning-' + w.id} style={{ fontSize: 13, lineHeight: 1.5, color: '#C0392B', fontWeight: 600, border: '1px solid rgba(192,57,43,.5)', borderRadius: 10, padding: 10 }}>⚠️ {w.text}</div>;
      })}
      <ConnectionsSummary stamp={stamp} />
      {['AI', 'Email', 'Payments', 'Storage', 'Alerts', 'Telegram', 'LiveKit', 'TURN'].map(function(g) {
        var rows = data.keys.filter(function(k) { return (k.group || 'AI') === g && !k.public; });
        if (!rows.length) return null;
        return (
          <div key={g} data-testid={'group-' + g} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 11, letterSpacing: 1.5, fontWeight: 700, color: 'var(--gold)', marginTop: 6 }}>{g.toUpperCase()}</div>
            {g === 'Payments' && <div data-testid="payments-help" style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
              Paste all three from the <b>same Stripe mode</b>: test keys for practice, live keys for real money. For live: in Stripe, turn off <b>Test mode</b> first.
              Then in Stripe → Developers → Webhooks, add an endpoint for <b>https://api.seewhylive.online/api/stripe/webhook</b> with these events: checkout.session.completed, payment_intent.succeeded, invoice.paid, customer.subscription.updated, customer.subscription.deleted, charge.refunded, charge.dispute.created, charge.dispute.closed, identity.verification_session.verified. Paste that endpoint’s signing secret below.
              Only the webhook records payments, so check it with <b>Check connections</b> after a restart.
            </div>}
            {g === 'Storage' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Any S3-compatible storage (Backblaze B2, Cloudflare R2, Wasabi, AWS). Replays, recordings and backups go there instead of only this server’s disk.</div>}
            {g === 'Alerts' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>A short message to your Discord or Slack when the server hits an error. Starts right away.</div>}
            {g === 'LiveKit' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Stored safely for a future LiveKit room server. Nothing uses them yet, but Check connections tells you if they work.</div>}
            {g === 'TURN' && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Already set up automatically on every deploy. Only paste here to use a TURN server of your own; a wrong value stops viewers on strict networks from getting video.</div>}
            {rows.map(function(k) { return <KeyRow key={k.name} k={k} onSaved={onSaved} />; })}
          </div>
        );
      })}
      <VoicePicker value={(data.keys.filter(function(k) { return k.name === 'TTS_VOICE'; })[0] || {}).value} onSaved={onSaved} />
      <KeyActivity />
      {saved && (
        <div data-testid="keys-apply" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.15)' }}>
          <div data-testid="keys-apply-text" style={{ fontSize: 13, lineHeight: 1.5, fontWeight: needsRestart ? 700 : 400 }}>{needsRestart
            ? 'Stripe and storage keys start working after a restart. Tap the button below (live shows drop for about 20 seconds), then tap Check connections.'
            : 'New keys work right away. Restart only if something still says it isn’t switched on.'}</div>
          {data.canRestart
            ? <button data-testid="keys-restart" disabled={restarting} style={btn(true)} onClick={function() { restart(false); }}>{restarting ? 'Restarting…' : 'Apply now (restart server)'}</button>
            : <div style={{ fontSize: 12, color: 'var(--muted)' }}>They’ll start after the next deploy.</div>}
        </div>
      )}
    </div>
  );
}
