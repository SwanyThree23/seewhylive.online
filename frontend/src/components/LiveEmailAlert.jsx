import React, { useEffect, useState } from 'react';

// "Email me when they go live": a fan's opt-in for one creator.
// Every email has a one-click unsubscribe link. API: /api/fans/email-alert.

function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }

export default function LiveEmailAlert(props) {
  var creatorId = props.creatorId;
  var [state, setState] = useState(null);   // { signedIn, on, self }
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState('');

  useEffect(function() {
    if (!creatorId) return;
    var t = token();
    fetch('/api/fans/email-alert?creatorId=' + encodeURIComponent(creatorId), { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      .then(function(r) { return r.ok ? r.json() : null; }).then(setState).catch(function() { setState(null); });
  }, [creatorId]);

  if (!state || state.self) return null;

  var toggle = function() {
    if (!state.signedIn) { setMsg('Sign in to get an email when they go live.'); return; }
    setBusy(true); setMsg('');
    fetch('/api/fans/email-alert', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ creatorId: creatorId, on: !state.on }) })
      .then(function(r) { return r.json().then(function(j) { if (!r.ok) throw new Error(j.error || 'Could not save'); return j; }); })
      .then(function(j) { setState(Object.assign({}, state, { on: j.on })); setMsg(j.on ? 'We\u2019ll email you when they go live. Every email has an unsubscribe link.' : 'Going-live emails are off.'); })
      .catch(function(e) { setMsg(e.message); })
      .finally(function() { setBusy(false); });
  };

  var on = state.on;
  return (
    <div style={{ marginTop: 8 }}>
      <button data-testid="live-email-alert" aria-pressed={on} onClick={toggle} disabled={busy}
        style={{ width: '100%', minHeight: 40, borderRadius: 6, cursor: busy ? 'default' : 'pointer', letterSpacing: 1,
          fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13,
          background: on ? 'rgba(var(--gold-rgb),.18)' : 'transparent', color: on ? 'var(--gold-ink, var(--gold))' : 'var(--text)',
          border: '1px solid ' + (on ? 'rgba(var(--gold-rgb),.5)' : 'rgba(var(--ink-rgb),.15)') }}>
        {on ? '✉ GOING-LIVE EMAILS ON' : '✉ EMAIL ME WHEN THEY GO LIVE'}
      </button>
      {msg && <div role="status" style={{ marginTop: 4, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--muted)' }}>{msg}</div>}
    </div>
  );
}
