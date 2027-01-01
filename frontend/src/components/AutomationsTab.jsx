import React, { useEffect, useState } from 'react';

// ⚡ Automations: send your show's events (went live, tip, clip ready, ticket
// sold…) to an automation tool: Zapier, Make, n8n or your own server.
// Server: /api/outbound-webhooks (services/webhookService.js). Each delivery is
// signed with the link's secret (x-seewhy-signature: sha256=<HMAC of the body>).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };
var primary = Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800 });
var card = { background: 'var(--card)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
var field = { minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontFamily: FONT, fontSize: 16, boxSizing: 'border-box', width: '100%' };

export var EVENT_LABELS = {
  'room.started': '🔴 You went live',
  'room.ended': '⏹ Your show ended',
  'user.joined': '👋 Someone joined your room',
  'hand.raised': '✋ Someone raised their hand',
  'tip.received': '💸 You got a tip',
  'clip.ready': '🎞 A clip is ready',
  'ticket.purchased': '🎟 Someone bought a ticket',
  'battle.result': '⚔️ A battle ended',
};
var DEFAULT_EVENTS = ['room.started', 'room.ended', 'tip.received', 'clip.ready', 'ticket.purchased'];

function api(path, opts) {
  var o = opts || {};
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/outbound-webhooks' + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}

// "ok 200" → { ok, text } for people.
export function resultText(status, at) {
  if (!status) return { ok: null, text: 'Nothing sent yet' };
  var ago = '';
  if (at) {
    var s = Math.max(0, Math.floor(Date.now() / 1000) - at);
    ago = ' · ' + (s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago');
  }
  if (/^ok /.test(status)) return { ok: true, text: 'Delivered' + ago };
  if (/^http /.test(status)) return { ok: false, text: 'Your tool answered with an error (' + status.slice(5) + ')' + ago };
  if (status === 'timeout') return { ok: false, text: 'Your tool didn\u2019t answer in time' + ago };
  if (status === 'blocked') return { ok: false, text: 'That address points to a private network' + ago };
  return { ok: false, text: 'Couldn\u2019t reach that address' + ago };
}

var STEPS = [
  ['Make a flow in your automation tool that starts with a webhook', 'Zapier: "Webhooks by Zapier" → "Catch Hook". Make: "Webhooks" → "Custom webhook". n8n: a "Webhook" node. Copy the https address it gives you.'],
  ['Paste it below and pick what to send', 'For example "You went live", then Save.'],
  ['Tap Test', 'Your tool should show a test event. Then add what happens next: post to Discord, add a row to a sheet, send a text…'],
];

export default function AutomationsTab(props) {
  var toast = props.addToast || function () {};
  var [hooks, setHooks] = useState(null);
  var [url, setUrl] = useState('');
  var [events, setEvents] = useState(DEFAULT_EVENTS);
  var [busy, setBusy] = useState(false);
  var [secret, setSecret] = useState(null); // shown once after adding
  var [testing, setTesting] = useState('');
  var [open, setOpen] = useState(false);
  var [err, setErr] = useState('');

  var load = function () { return api('/').then(function (j) { setHooks(j.webhooks || []); setErr(''); }).catch(function (e) { setHooks([]); setErr(e.message); }); };
  useEffect(function () { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  var toggleEvent = function (ev) { setEvents(function (x) { return x.indexOf(ev) === -1 ? x.concat([ev]) : x.filter(function (y) { return y !== ev; }); }); };
  var add = function () {
    setBusy(true);
    api('/', { method: 'POST', body: { url: url.trim(), events: events } })
      .then(function (h) { setSecret({ id: h.id, value: h.secret }); setUrl(''); toast('Automation link added', 'success'); return load(); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var test = function (h) {
    setTesting(h.id);
    api('/' + h.id + '/test', { method: 'POST' })
      .then(function (r) { var t = resultText(r.status); toast(r.ok ? 'Test delivered. Check your tool.' : t.text, r.ok ? 'success' : 'error'); return load(); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setTesting(''); });
  };
  var setActive = function (h, on) { api('/' + h.id, { method: 'PATCH', body: { active: on } }).then(load).catch(function (e) { toast(e.message, 'error'); }); };
  var remove = function (h) {
    if (!window.confirm('Stop sending events to ' + host(h.url) + '?')) return;
    api('/' + h.id, { method: 'DELETE' }).then(load).catch(function (e) { toast(e.message, 'error'); });
  };
  var copy = function (t) { try { navigator.clipboard.writeText(t); toast('Copied', 'success'); } catch (e) { /* none */ } };

  return (
    <div data-testid="automations" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 560, margin: '0 auto', fontFamily: FONT, color: 'var(--text)' }}>
      <div>
        <div style={{ fontSize: 20, fontWeight: 800 }}>⚡ Automations</div>
        <div style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5, marginTop: 4 }}>
          Send what happens on your shows to Zapier, Make, n8n or your own tool, and let it do the rest: post when you go live, thank tippers, log ticket sales.
        </div>
      </div>

      <div style={card}>
        <button type="button" data-testid="auto-steps-toggle" aria-expanded={open} onClick={function () { setOpen(!open); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 40 })}>{open ? '▾' : '▸'} How to set it up (about 5 minutes)</button>
        {open && (
          <ol data-testid="auto-steps" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, lineHeight: 1.5 }}>
            {STEPS.map(function (s) { return <li key={s[0]}><strong>{s[0]}.</strong> {s[1]}</li>; })}
          </ol>
        )}
        <input data-testid="auto-url" value={url} onChange={function (e) { setUrl(e.target.value); }} placeholder="https://hooks.example.com/…" aria-label="Automation link (https)" inputMode="url" autoCapitalize="off" autoCorrect="off" style={field} />
        <div style={{ fontWeight: 700, fontSize: 14 }}>Send when…</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 6 }}>
          {Object.keys(EVENT_LABELS).map(function (ev) {
            return (
              <label key={ev} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, fontSize: 14, cursor: 'pointer' }}>
                <input type="checkbox" data-testid={'auto-ev-' + ev} checked={events.indexOf(ev) !== -1} onChange={function () { toggleEvent(ev); }} style={{ width: 20, height: 20 }} />
                {EVENT_LABELS[ev]}
              </label>
            );
          })}
        </div>
        <button type="button" data-testid="auto-add" onClick={add} disabled={busy || !/^https:\/\//i.test(url.trim()) || !events.length} style={Object.assign({}, primary, { opacity: busy || !/^https:\/\//i.test(url.trim()) || !events.length ? 0.5 : 1 })}>{busy ? 'Adding…' : 'Save'}</button>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>Only https addresses on the public internet. Up to 10 links.</div>
      </div>

      {secret && (
        <div data-testid="auto-secret" role="status" style={Object.assign({}, card, { border: '1px solid var(--gold)' })}>
          <strong style={{ fontSize: 14 }}>🔑 Signing secret (shown once)</strong>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>Optional: your tool can check each event is really from us. The <code>x-seewhy-signature</code> header is <code>sha256=</code> plus an HMAC-SHA256 of the body made with this secret. Keep it private.</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <code style={{ flex: 1, fontSize: 12, background: 'var(--bg)', borderRadius: 8, padding: 8, wordBreak: 'break-all' }}>{secret.value}</code>
            <button type="button" onClick={function () { copy(secret.value); }} style={Object.assign({}, btn, { minHeight: 36 })}>Copy</button>
          </div>
          <button type="button" onClick={function () { setSecret(null); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 36 })}>Done</button>
        </div>
      )}

      {err && <div role="alert" style={{ fontSize: 14, color: '#FF1A3C' }}>{err}</div>}
      {hooks === null && <div role="status" style={{ fontSize: 14, color: 'var(--muted)' }}>Loading…</div>}
      {hooks && hooks.length === 0 && !err && <div data-testid="auto-empty" style={{ fontSize: 14, color: 'var(--muted)' }}>No automations yet.</div>}
      {(hooks || []).map(function (h) {
        var r = resultText(h.last_status, h.last_at);
        return (
          <div key={h.id} data-testid="auto-hook" style={Object.assign({}, card, { opacity: h.active ? 1 : 0.6 })}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ flex: 1, fontSize: 14, wordBreak: 'break-all' }}>{host(h.url)}</strong>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input type="checkbox" data-testid="auto-active" checked={h.active} onChange={function (e) { setActive(h, e.target.checked); }} style={{ width: 20, height: 20 }} /> On
              </label>
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{h.events.map(function (ev) { return EVENT_LABELS[ev] || ev; }).join(' · ')}</div>
            <div data-testid="auto-result" style={{ fontSize: 13, color: r.ok === true ? '#0f7a4a' : r.ok === false ? '#FF1A3C' : 'var(--muted)' }}>{r.ok === true ? '✅ ' : r.ok === false ? '⚠️ ' : ''}{r.text}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" data-testid="auto-test" onClick={function () { test(h); }} disabled={testing === h.id} style={btn}>{testing === h.id ? 'Sending…' : '▶ Test'}</button>
              <button type="button" onClick={function () { remove(h); }} style={Object.assign({}, btn, { color: '#FF1A3C', borderColor: 'rgba(255,26,60,.35)' })}>Delete</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function host(u) { try { var x = new URL(u); return x.host + (x.pathname.length > 1 ? x.pathname.slice(0, 18) + (x.pathname.length > 18 ? '…' : '') : ''); } catch (e) { return u; } }
