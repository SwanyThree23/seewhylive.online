import React, { useEffect, useState } from 'react';
import { API_BASE, authHeaders } from '@/lib/ingestApi';

var POLL_MS = 10000;

// The stage header's RTMP pill. The state comes from MediaMTX's publish hooks
// (via GET /api/ingest-status) and is never assumed — no publisher, no green.
export default function IngestStatusPill({ roomId }) {
  var [status, setStatus] = useState({ state: 'loading' });

  useEffect(function() {
    if (!roomId) return;
    var alive = true;
    function poll() {
      fetch(API_BASE + '/ingest-status?roomId=' + encodeURIComponent(roomId), { headers: authHeaders() })
        .then(function(r) {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then(function(d) {
          if (!alive) return;
          setStatus({
            state: d.connected ? 'live' : (d.stale ? 'stale' : 'off'),
            source: d.source
          });
        })
        .catch(function() {
          if (alive) setStatus({ state: 'unknown' });
        });
    }
    poll();
    var t = setInterval(poll, POLL_MS);
    return function() { alive = false; clearInterval(t); };
  }, [roomId]);

  if (!roomId) return null;

  var view = {
    live:    { label: 'RTMP live',          color: 'var(--em)', bg: 'rgba(0,255,136,0.14)', border: 'rgba(0,255,136,0.4)' },
    off:     { label: 'RTMP not connected', color: 'rgba(255,255,255,0.45)', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.12)' },
    stale:   { label: 'RTMP stale',         color: 'var(--or)', bg: 'rgba(255,140,0,0.14)', border: 'rgba(255,140,0,0.4)' },
    unknown: { label: 'Status unavailable', color: 'var(--or)', bg: 'rgba(255,140,0,0.12)', border: 'rgba(255,140,0,0.35)' },
    loading: { label: 'RTMP …',             color: 'rgba(255,255,255,0.35)', bg: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.1)' }
  }[status.state];

  return (
    <span className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md font-black text-[11px] uppercase"
      title={status.source === 'sfu' ? 'In-app broadcast' : 'External encoder (OBS, Streamlabs)'}
      style={{
        background: view.bg,
        border: '1px solid ' + view.border,
        color: view.color,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
      <span className="w-1.5 h-1.5 rounded-full"
        style={{ background: view.color, opacity: status.state === 'live' ? 1 : 0.5 }} />
      {view.label}
    </span>
  );
}