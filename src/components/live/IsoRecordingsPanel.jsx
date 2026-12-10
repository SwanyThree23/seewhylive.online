import React, { useState, useEffect } from 'react';
import { API_BASE, API_ORIGIN, authHeaders, ensureMediaToken } from '@/lib/ingestApi';
import { Download, RefreshCw, Mic } from 'lucide-react';

var POLL_MS = 20000;

function bytes(n) {
  if (!n) return '0 KB';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

// Host's per-guest (ISO) recordings for this room: GET /api/recordings/iso/:roomId.
// Each row's link is a signed, one-hour download URL, so it works as a plain
// <a href> without an Authorization header.
export default function IsoRecordingsPanel({ roomId }) {
  var [data, setData] = useState(null);
  var [error, setError] = useState('');
  var [loading, setLoading] = useState(true);

  useEffect(function() {
    if (!roomId) return;
    var alive = true;
    function load() {
      ensureMediaToken()
        .then(function() {
          return fetch(API_BASE + '/recordings/iso/' + encodeURIComponent(roomId), { headers: authHeaders() });
        })
        .then(function(r) {
          if (r.status === 403) throw new Error('host-only');
          if (!r.ok) throw new Error('recordings: ' + r.status);
          return r.json();
        })
        .then(function(d) {
          if (!alive) return;
          setData(d);
          setError('');
          setLoading(false);
        })
        .catch(function(e) {
          if (!alive) return;
          setError(e.message === 'host-only' ? 'Only the host can see these recordings' : 'Recordings unavailable');
          setLoading(false);
        });
    }
    load();
    var t = setInterval(load, POLL_MS);
    return function() { alive = false; clearInterval(t); };
  }, [roomId]);

  if (!roomId) return null;

  var files = (data && data.files) || [];
  var active = !!(data && data.status && data.status.active);

  return (
    <div className="mt-3 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,184,0,0.18)' }}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Mic className="w-4 h-4 shrink-0" style={{ color: '#FFB800' }} />
          <p className="text-sm font-black uppercase truncate" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: '#FFB800', letterSpacing: '0.06em' }}>
            Per-guest recordings
          </p>
        </div>
        {active && (
          <span className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black uppercase"
            style={{ background: 'rgba(255,32,64,0.14)', border: '1px solid rgba(255,32,64,0.4)', color: 'var(--bl)' }}>
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--bl)' }} />
            Recording
          </span>
        )}
      </div>

      {loading && <p className="text-xs mt-2" style={{ color: 'rgba(255,255,255,0.4)' }}>Checking recordings…</p>}

      {error && <p className="text-xs mt-2" style={{ color: 'var(--or)' }}>{error}</p>}

      {!loading && !error && files.length === 0 && (
        <p className="text-xs mt-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
          {active ? 'Each guest is recorded separately — the first chunk lands after 5 minutes.' : 'No per-guest recordings for this room yet.'}
        </p>
      )}

      {files.length > 0 && (
        <div className="mt-2 space-y-1.5 max-h-56 overflow-y-auto">
          {files.slice(0, 60).map(function(f, i) {
            return (
              <div key={f.sessionId + '-' + f.guestId + '-' + f.take + '-' + f.seq + '-' + i}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg"
                style={{ background: 'rgba(255,255,255,0.03)' }}>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.85)' }}>
                    {f.name}
                  </p>
                  <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'DM Mono, monospace' }}>
                    take {f.take} · part {f.seq} · {bytes(f.bytes)} · {f.status}
                  </p>
                </div>
                {f.url ? (
                  <a href={API_ORIGIN + f.url} target="_blank" rel="noreferrer" download
                    className="shrink-0 flex items-center justify-center rounded-lg"
                    style={{ width: 44, height: 44, background: 'rgba(255,184,0,0.12)', border: '1px solid rgba(255,184,0,0.3)' }}
                    aria-label={'Download ' + f.name + ' part ' + f.seq}>
                    <Download className="w-4 h-4" style={{ color: '#FFB800' }} />
                  </a>
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" style={{ color: 'rgba(255,255,255,0.3)' }} />
                )}
              </div>
            );
          })}
          {files.length > 60 && (
            <p className="text-[11px] px-2" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Showing the 60 newest of {files.length} chunks.
            </p>
          )}
        </div>
      )}
    </div>
  );
}