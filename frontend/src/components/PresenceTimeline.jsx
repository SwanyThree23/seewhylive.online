import React, { useEffect, useState } from 'react';

// Crew-only strip: joins (up) and leaves (down) in 5-minute buckets over the
// last hour. Server: socket 'presence:timeline' (counts only, no names).
var JOIN = '#3F9A55';
var LEAVE = '#C8524A';
var H = 22; // px per half (joins above the line, leaves below)

function hhmm(ms) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function PresenceTimeline({ socket }) {
  var [buckets, setBuckets] = useState(null);
  var [hover, setHover] = useState(-1);

  useEffect(function () {
    if (!socket) return undefined;
    var gone = false;
    var load = function () {
      socket.timeout(5000).emit('presence:timeline', null, function (err, res) {
        if (gone || err || !res || !res.ok) return;
        setBuckets(res.buckets || []);
      });
    };
    load();
    var iv = setInterval(load, 30000);
    return function () { gone = true; clearInterval(iv); };
  }, [socket]);

  if (!buckets || !buckets.length) return null;
  var max = 1;
  buckets.forEach(function (b) { max = Math.max(max, b.joins, b.leaves); });
  var totJ = 0, totL = 0;
  buckets.forEach(function (b) { totJ += b.joins; totL += b.leaves; });
  var cur = hover >= 0 ? buckets[hover] : null;

  return (
    <div data-testid="presence-timeline" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.5 }}>LAST HOUR</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--text)' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: JOIN }} />joined {totJ}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--text)' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: LEAVE }} />left {totL}
        </span>
        <span data-testid="presence-timeline-readout" aria-live="polite" style={{ marginLeft: 'auto', fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)', minHeight: 12 }}>
          {cur ? hhmm(cur.start) + ': +' + cur.joins + ' / −' + cur.leaves : 'now →'}
        </span>
      </div>
      <div role="img" aria-label={'Last hour: ' + totJ + ' joined, ' + totL + ' left'}
        onMouseLeave={function () { setHover(-1); }}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(' + buckets.length + ', 1fr)', gap: 2, height: H * 2 + 1, position: 'relative' }}>
        <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: H, height: 1, background: 'rgba(var(--ink-rgb),.18)' }} />
        {buckets.map(function (b, i) {
          var jh = b.joins ? Math.max(2, Math.round((b.joins / max) * H)) : 0;
          var lh = b.leaves ? Math.max(2, Math.round((b.leaves / max) * H)) : 0;
          return (
            <div key={b.start} data-testid="presence-timeline-bar"
              title={hhmm(b.start) + ' · ' + b.joins + ' joined · ' + b.leaves + ' left'}
              onMouseEnter={function () { setHover(i); }} onClick={function () { setHover(i); }}
              style={{ position: 'relative', height: '100%', cursor: 'default', background: hover === i ? 'rgba(var(--ink-rgb),.05)' : 'transparent', borderRadius: 3 }}>
              {jh > 0 && <div style={{ position: 'absolute', left: '20%', right: '20%', bottom: H + 2, height: jh - 1, background: JOIN, borderRadius: '3px 3px 0 0' }} />}
              {lh > 0 && <div style={{ position: 'absolute', left: '20%', right: '20%', top: H + 2, height: lh - 1, background: LEAVE, borderRadius: '0 0 3px 3px' }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
