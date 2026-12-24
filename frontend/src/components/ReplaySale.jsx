import React, { useState, useEffect } from 'react';

// Sellable replays in the live room.
//  - ReplayRecordCard (host): record the full-stage program on the server so it
//    can be sold later. Everyone in the room is told.
//  - ReplayConsentBar (people on stage): "Allow selling" for this show's
//    replay. Off by default; the server won't let it sell without everyone's yes.
var BORDER = 'rgba(var(--gold-rgb),.22)';
var RED = '#FF1A3C';
var GREEN = '#2E8B57';
var btn = function(on) {
  return { minHeight: 36, padding: '0 14px', borderRadius: 8, cursor: 'pointer', fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700,
    background: on ? 'rgba(255,26,60,.12)' : 'rgba(var(--gold-rgb),.14)', border: '1px solid ' + (on ? 'rgba(255,26,60,.45)' : 'rgba(var(--gold-rgb),.45)'), color: on ? RED : 'var(--gold-ink)' };
};
function clock(ms) {
  var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' : '') + (h && m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

export function ReplayRecordCard(props) {
  var socket = props.socket, addToast = props.addToast || function() {};
  var [st, setSt] = useState(props.state || { active: false });
  var [busy, setBusy] = useState(false);
  var [, tick] = useState(0);
  useEffect(function() { if (props.state) setSt(props.state); }, [props.state]);
  useEffect(function() {
    if (!st.active) return undefined;
    var iv = setInterval(function() { tick(function(n) { return n + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, [st.active]);
  var toggle = function() {
    if (!socket || busy) return;
    setBusy(true);
    socket.emit(st.active ? 'replay-record-stop' : 'replay-record-start', {}, function(r) {
      setBusy(false);
      if (!r || !r.ok) return addToast((r && r.error) || 'Could not change recording.', 'error');
      if (st.active) { setSt({ active: false }); addToast('Saved. Download the MP4 or sell it from Earn \u2192 Recordings & replays.', 'success'); }
      else setSt(r);
    });
  };
  return (
    <div data-testid="replay-record-card" style={{ borderTop: '1px solid ' + BORDER, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, letterSpacing: 1, color: 'var(--gold-ink)' }}>SELLABLE REPLAY</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)' }}>Record the full stage to sell as a replay</div>
        </div>
        <button data-testid="replay-record-toggle" disabled={busy} style={btn(st.active)} onClick={toggle}>
          {st.active ? '■ STOP · ' + clock(Date.now() - (st.startedAt || Date.now())) : '● RECORD'}
        </button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>
        Everyone in the room sees ● REC while it records. You can download the MP4 afterwards. It can only go on sale when every person who was on stage taps “Allow selling” (they can change their mind later; new sales then stop). 90% of each sale is yours.
      </div>
    </div>
  );
}

export function ReplayConsentBar(props) {
  var socket = props.socket, st = props.state || {};
  var [allow, setAllow] = useState(!!st.allow);
  var [hidden, setHidden] = useState(false);
  useEffect(function() { setAllow(!!st.allow); }, [st.replayId, st.allow]);
  if (!st.active || hidden) return null;
  var choose = function(v) {
    if (!socket) return;
    socket.emit('replay-consent', { allow: v }, function(r) {
      if (r && r.ok) { setAllow(!!r.allow); if (props.addToast) props.addToast(v ? 'You allowed this replay to be sold.' : 'This replay won\u2019t be sold while you\u2019re on it.', 'info'); }
    });
  };
  return (
    <div data-testid="replay-consent-bar" role="region" aria-label="Replay selling"
      style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px', margin: '6px 0', borderRadius: 10, background: 'var(--card)', border: '1px solid ' + BORDER, fontSize: 12, color: 'var(--text)' }}>
      <span style={{ flex: '1 1 220px', lineHeight: 1.4 }}>
        💲 The host is recording a replay they may <strong>sell</strong>. If you’re on stage, it can’t be sold without your OK.
      </span>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600, color: allow ? GREEN : 'var(--text)' }}>
        <input type="checkbox" data-testid="replay-allow-selling" checked={allow} onChange={function(e) { choose(e.target.checked); }} />
        Allow selling
      </label>
      <button aria-label="Hide" onClick={function() { setHidden(true); }} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }}>✕</button>
    </div>
  );
}
