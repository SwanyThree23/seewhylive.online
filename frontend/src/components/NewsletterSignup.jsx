import React, { useEffect, useState } from 'react';
import { ensureMotion } from '../motion.js';

// A fan's "Get their newsletter" switch, for one creator (named by id or by a
// room they host). Its own sign-up, separate from go-live emails. The creator
// sees a count, never who. API: /api/newsletter/status, /subscribe.

function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }

export default function NewsletterSignup(props) {
  var q = props.roomId ? 'roomId=' + encodeURIComponent(props.roomId) : 'creatorId=' + encodeURIComponent(props.creatorId || '');
  var [st, setSt] = useState(null);
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState('');
  useEffect(ensureMotion, []);
  useEffect(function () {
    if (!props.roomId && !props.creatorId) return;
    var t = token();
    fetch('/api/newsletter/status?' + q, { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      .then(function (r) { return r.ok ? r.json() : null; }).then(setSt, function () { setSt(null); });
  }, [q]);
  if (!st || st.self || !st.known) return null;
  var toggle = function () {
    if (!st.signedIn) { setMsg('Sign in to get their newsletter.'); return; }
    setBusy(true); setMsg('');
    var body = props.roomId ? { roomId: props.roomId, on: !st.on } : { creatorId: props.creatorId, on: !st.on };
    fetch('/api/newsletter/subscribe', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not save'); return j; }); })
      .then(function (j) { setSt(Object.assign({}, st, { on: j.on })); setMsg(j.on ? 'You\u2019re signed up. Every issue has an unsubscribe link.' : 'You won\u2019t get their newsletter.'); })
      .catch(function (e) { setMsg(e.message); })
      .finally(function () { setBusy(false); });
  };
  return (
    <div data-testid="newsletter-signup" style={Object.assign({ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }, props.style || {})}>
      <button type="button" data-testid="newsletter-toggle" onClick={toggle} disabled={busy} aria-pressed={!!st.on}
        style={{ minHeight: 36, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.45)', background: st.on ? 'rgba(var(--gold-rgb),.14)' : 'transparent', color: 'var(--text)', fontFamily: "Inter,system-ui,sans-serif", fontWeight: 600, fontSize: 13, cursor: busy ? 'wait' : 'pointer' }}>
        {st.on ? <span><span className="sw-okmark sm">✓</span> Getting their newsletter</span> : '✉ Get their newsletter'}
      </button>
      {msg && <span role="status" style={{ fontSize: 12, color: 'var(--muted)', fontFamily: "Inter,system-ui,sans-serif" }}>{msg}</span>}
    </div>
  );
}
