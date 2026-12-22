import React, { useState } from 'react';

// "Join with a code": type the short code a host reads out (K7M2QX), a panel
// name (friday-talk) or paste an invite link. No link needed.

var MONO = "'DM Mono',monospace";
var CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

// Exported for tests: what to do with what was typed.
export function parseJoinInput(raw, origin) {
  var s = String(raw || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      var u = new URL(s);
      var o = new URL(origin || 'https://seewhylive.online');
      if (u.host !== o.host) return { error: 'That link is not a SeeWhy LIVE invite.' };
      return { go: u.pathname + u.search };
    } catch (e) { return { error: 'That link does not look right.' }; }
  }
  var code = s.toUpperCase().replace(/[\s-]/g, '');
  if (CODE_RE.test(code)) return { code: code };
  var slug = s.toLowerCase().replace(/^\/?panel\//, '').replace(/\/+$/, '');
  if (/^[a-z0-9-]{1,80}$/.test(slug)) return { panel: slug };
  return { error: 'Codes are 6 letters and numbers, like K7M2QX.' };
}

export default function JoinWithCode(props) {
  var [val, setVal] = useState('');
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState(false);
  var go = function(path) { window.location.assign(path); };

  var submit = function() {
    if (busy) return;
    var p = parseJoinInput(val, window.location.origin);
    if (!p) return;
    if (p.error) { setErr(p.error); return; }
    if (p.go) { go(p.go); return; }
    setBusy(true); setErr('');
    var lookup = p.code
      ? fetch('/api/join-codes/' + encodeURIComponent(p.code)).then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'No room with that code.'); return d.path; }); })
      : fetch('/api/rooms/by-slug/' + encodeURIComponent(p.panel)).then(function(r) { if (!r.ok) throw new Error('No panel or code matches that.'); return '/panel/' + encodeURIComponent(p.panel); });
    lookup.then(function(path) { setBusy(false); go(path); }).catch(function(e) { setBusy(false); setErr(e.message); });
  };

  return (
    <div data-testid="join-with-code" style={Object.assign({ display: 'flex', flexDirection: 'column', gap: 6 }, props.style || {})}>
      {!props.compact && <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>Got a code?</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <input data-testid="join-code-input" value={val} aria-label="Room, panel or watch party code" placeholder="Enter code, e.g. K7M2QX" autoCapitalize="characters" autoCorrect="off"
          onChange={function(e) { setVal(e.target.value); if (err) setErr(''); }}
          onKeyDown={function(e) { if (e.key === 'Enter') submit(); }}
          style={{ flex: 1, minWidth: 0, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 9, padding: '10px 12px', minHeight: 44, color: 'var(--text)', fontFamily: MONO, fontSize: 15, letterSpacing: 1, outline: 'none', boxSizing: 'border-box' }} />
        <button data-testid="join-code-go" onClick={submit} disabled={busy || !val.trim()}
          style={{ minHeight: 44, padding: '0 16px', background: val.trim() ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (val.trim() ? '#C01838' : 'var(--muted)'), borderRadius: 9, color: val.trim() ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 17, letterSpacing: 1.2, cursor: val.trim() ? 'pointer' : 'default' }}>
          {busy ? '…' : 'JOIN'}
        </button>
      </div>
      {err ? <div role="alert" data-testid="join-code-error" style={{ fontFamily: MONO, fontSize: 11, color: '#C01838' }}>{err}</div> : null}
      {!props.compact && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)' }}>Works for rooms, watch parties and panels.</div>}
    </div>
  );
}
