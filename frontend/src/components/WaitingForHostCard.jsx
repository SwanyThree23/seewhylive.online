import React, { useEffect, useState } from 'react';

// Shown to viewers while the room is off air: counts down to the host's next
// scheduled show, or says it should start any minute once that time passes.
export function countdownParts(ms) {
  var s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

export function countdownText(ms) {
  if (ms <= 0) return '';
  var p = countdownParts(ms);
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  if (p.d > 0) return p.d + 'd ' + p.h + 'h ' + two(p.m) + 'm';
  if (p.h > 0) return p.h + ':' + two(p.m) + ':' + two(p.s);
  return two(p.m) + ':' + two(p.s);
}

export default function WaitingForHostCard(props) {
  var roomId = props.roomId;
  var [show, setShow] = useState(null);
  var [skew, setSkew] = useState(0);
  var [now, setNow] = useState(Date.now());

  useEffect(function () {
    if (!roomId) return undefined;
    var gone = false;
    fetch('/api/rooms/' + encodeURIComponent(roomId) + '/next-show')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (gone || !d) return;
        if (typeof d.now === 'number') setSkew(d.now - Date.now());
        setShow(d.show || null);
      })
      .catch(function () {});
    return function () { gone = true; };
  }, [roomId]);

  useEffect(function () {
    if (!show) return undefined;
    var t = setInterval(function () { setNow(Date.now()); }, 1000);
    return function () { clearInterval(t); };
  }, [show]);

  if (!show) return null;
  var left = show.startsAt - (now + skew);
  var when = new Date(show.startsAt);
  var whenText = when.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <div data-testid="waiting-for-host" role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: '10px 14px' }}>
      <div aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>⏳</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>WAITING FOR HOST</div>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{show.title || 'Next show'}</div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>{left > 0 ? 'Starts ' + whenText : 'Was due at ' + whenText + '. Stay here: it starts when the host goes live.'}</div>
      </div>
      <div data-testid="waiting-countdown" aria-live="off" style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: left > 0 ? 26 : 16, letterSpacing: 1, color: 'var(--gold-ink)', flexShrink: 0, textAlign: 'right' }}>
        {left > 0 ? countdownText(left) : 'Any minute'}
      </div>
    </div>
  );
}
