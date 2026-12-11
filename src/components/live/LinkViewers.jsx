import React, { useEffect, useState } from 'react';
import { API_BASE as INGEST_API, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import { viewerTint, viewerLines, viewerCountText, sparkPath } from '@/lib/watchLink';

// Who is watching through the viewer link, polled every 10 s while the
// studio is open. Viewers are anonymous ("Viewer 3"): the link needs no
// sign-in, so we never know or show who they are.

var COND = 'Barlow Condensed, sans-serif';
var PINK = '#FF2D78';

export function useLinkViewers(roomId) {
  var [data, setData] = useState({ count: 0, viewers: [] });
  useEffect(function () {
    if (!roomId) return undefined;
    var stop = false;
    var timer = null;
    function poll() {
      ensureMediaToken()
        .then(function () { return fetch(INGEST_API + '/embed/viewers/' + encodeURIComponent(roomId), { headers: authHeaders() }); })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (!stop && j && typeof j.count === 'number') setData(j); })
        .catch(function () {})
        .finally(function () { if (!stop) timer = setTimeout(poll, document.hidden ? 30000 : 10000); });
    }
    poll();
    return function () { stop = true; clearTimeout(timer); };
  }, [roomId]);
  return data;
}

// Viewers through the link over the last 10 minutes (30 s buckets).
export function Sparkline(props) {
  var h = props.history || [];
  if (!h.some(Boolean)) return null;
  var d = sparkPath(h, 48, 14);
  var peak = Math.max.apply(null, h);
  return (
    <svg width="48" height="14" viewBox="0 0 48 14" data-testid="link-viewer-spark" role="img"
      aria-label={'Link viewers, last 10 minutes: peak ' + peak + ', now ' + h[h.length - 1]}
      style={{ marginLeft: 6, verticalAlign: 'middle', overflow: 'visible' }}>
      <title>{'Last 10 min · peak ' + peak}</title>
      <path d={d} fill="none" stroke={PINK} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function ViewerCountBadge(props) {
  if (!props.count) return <Sparkline history={props.history} />;
  return (<>
    <span data-testid="link-viewer-count" aria-live="polite"
      style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 10, background: 'rgba(255,45,120,0.14)', color: PINK, fontWeight: 700, letterSpacing: '0.06em' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: PINK }} />
      {viewerCountText(props.count).toUpperCase()}
    </span>
    <Sparkline history={props.history} />
  </>);
}

function Avatar(props) {
  var v = props.v;
  var [open, setOpen] = useState(false);
  var tint = viewerTint(v.n);
  var lines = viewerLines(v);
  return (
    <span style={{ position: 'relative', marginLeft: props.first ? 0 : -8 }}
      onMouseEnter={function () { setOpen(true); }} onMouseLeave={function () { setOpen(false); }}>
      <button type="button" aria-label={v.label + ': ' + lines.join(', ')} data-testid="link-viewer-avatar"
        onFocus={function () { setOpen(true); }} onBlur={function () { setOpen(false); }}
        style={{ width: 26, height: 26, borderRadius: 13, border: '2px solid #07050A', background: tint + '33', color: tint, fontFamily: COND, fontWeight: 800, fontSize: 11, cursor: 'default', padding: 0, position: 'relative', zIndex: open ? 2 : 1 }}>
        {v.n}
      </button>
      {open && (
        <span role="tooltip" data-testid="link-viewer-card"
          style={{ position: 'absolute', bottom: 32, left: 0, zIndex: 20, minWidth: 170, padding: '8px 10px', borderRadius: 8, background: '#17121C', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 6px 20px rgba(0,0,0,0.5)', fontFamily: COND, textAlign: 'left', whiteSpace: 'nowrap' }}>
          <span style={{ display: 'block', color: tint, fontWeight: 800, fontSize: 13, marginBottom: 2 }}>{v.label}</span>
          {lines.map(function (l) { return <span key={l} style={{ display: 'block', color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{l}</span>; })}
        </span>
      )}
    </span>
  );
}

export function ViewerStack(props) {
  var viewers = props.viewers || [];
  if (!viewers.length) return null;
  var more = props.count - viewers.length;
  return (
    <div data-testid="link-viewer-stack" style={{ display: 'flex', alignItems: 'center', marginTop: 8, gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {viewers.slice(0, 8).map(function (v, i) { return <Avatar key={v.n} v={v} first={i === 0} />; })}
      </div>
      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', fontFamily: COND }}>
        {more > 0 ? '+' + more + ' more · ' : ''}watching through your link
      </span>
    </div>
  );
}
