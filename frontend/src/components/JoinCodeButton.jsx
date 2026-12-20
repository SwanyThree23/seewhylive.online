import React, { useState } from 'react';

// Host/co-host: get a short join code for this room (or its watch party)
// to read out or put on screen. Tap the code to copy it.
// Props: roomId, kind ('room' | 'party'), addToast, label

export default function JoinCodeButton(props) {
  var [code, setCode] = useState('');
  var [busy, setBusy] = useState(false);
  var kind = props.kind || 'room';

  var make = function() {
    if (busy) return;
    if (code) { copy(); return; }
    setBusy(true);
    var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
    fetch('/api/join-codes', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ kind: kind, target: props.roomId }) })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'Could not make a code'); return d; }); })
      .then(function(d) { setBusy(false); setCode(d.code); })
      .catch(function(e) { setBusy(false); if (props.addToast) props.addToast(e.message, 'error'); });
  };
  var copy = function() {
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(function() { if (props.addToast) props.addToast('Code ' + code + ' copied. People type it under "Got a code?"', 'success'); }).catch(function() {});
  };

  return (
    <button data-testid={'join-code-btn-' + kind} onClick={make} aria-label={code ? 'Join code ' + code.split('').join(' ') + ', tap to copy' : 'Get a join code'}
      title={code ? 'Tap to copy. Anyone can type it under “Got a code?”' : 'Get a short code people can type instead of a link'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: code ? 'rgba(46,204,113,.12)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (code ? 'rgba(46,204,113,.45)' : 'rgba(var(--gold-rgb),.4)'), borderRadius: 999, padding: '0 12px', minHeight: 32, color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 10, fontWeight: 700, letterSpacing: code ? 2 : .5, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
      {busy ? '…' : code ? '🔢 ' + code : '🔢 ' + (props.label || 'CODE')}
    </button>
  );
}
