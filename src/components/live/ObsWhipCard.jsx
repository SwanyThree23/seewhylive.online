import React, { useState, useEffect, useCallback } from 'react';
import { Copy, Eye, EyeOff, CheckCircle2, AlertCircle, Monitor, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

// Same base the rest of the app's API calls use (see ControlRoom, GoLive).
var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
var API_ORIGIN = API_BASE.replace(/\/api$/, '');

function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}
function authHeaders() {
  return { Authorization: 'Bearer ' + getToken() };
}

var fieldStyle = {
  width: '100%',
  padding: '9px 12px',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid var(--bd)',
  borderRadius: 8,
  color: 'var(--tx)',
  fontSize: 13,
  fontFamily: 'DM Mono, monospace',
  outline: 'none',
  boxSizing: 'border-box',
};

function CopyField({ label, value, secret, copied, onCopy }) {
  var [revealed, setRevealed] = useState(false);
  var shown = secret && !revealed ? '•'.repeat(Math.min(value.length, 28)) : value;
  var isCopied = copied === label;
  return (
    <div>
      <label className="text-xs block mb-1" style={{ color: 'var(--mu)', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.04em' }}>
        {label}
      </label>
      <div className="flex gap-1.5 items-center">
        <input readOnly value={shown} style={fieldStyle} aria-label={label} />
        {secret && (
          <button
            type="button"
            onClick={function() { setRevealed(function(v) { return !v; }); }}
            aria-label={revealed ? 'Hide key' : 'Show key'}
            className="tap-44 flex items-center justify-center rounded-lg shrink-0"
            style={{ width: 40, height: 40, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--bd)' }}>
            {revealed ? <EyeOff className="w-4 h-4" style={{ color: 'var(--mu)' }} /> : <Eye className="w-4 h-4" style={{ color: 'var(--mu)' }} />}
          </button>
        )}
        <button
          type="button"
          onClick={function() { onCopy(value, label); }}
          aria-label={'Copy ' + label}
          className="tap-44 flex items-center justify-center rounded-lg shrink-0"
          style={{ width: 40, height: 40, background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.3)' }}>
          {isCopied
            ? <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--em)' }} />
            : <Copy className="w-4 h-4" style={{ color: 'var(--go)' }} />}
        </button>
      </div>
    </div>
  );
}

export default function ObsWhipCard({ roomId }) {
  var [info, setInfo] = useState(null);
  var [key, setKey] = useState('');
  var [error, setError] = useState('');
  var [copied, setCopied] = useState('');
  var [rotating, setRotating] = useState(false);

  var load = useCallback(function() {
    if (!roomId) return;
    fetch(API_BASE + '/whip/info/' + encodeURIComponent(roomId), { headers: authHeaders() })
      .then(function(r) {
        if (r.status === 403) throw new Error('Only the host can set up OBS for this room.');
        if (!r.ok) throw new Error('Could not reach the streaming server.');
        return r.json();
      })
      .then(function(d) { setInfo(d); setError(''); })
      .catch(function(e) { setError(e.message || 'Could not load WHIP endpoints.'); });

    fetch(API_BASE + '/ingest-credentials', { headers: authHeaders() })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && d.key) setKey(d.key); })
      .catch(function() {});
  }, [roomId]);

  useEffect(function() { load(); }, [load]);

  // Keep the publish/watch counts live while the host is setting up.
  useEffect(function() {
    if (!roomId) return;
    var t = setInterval(function() {
      fetch(API_BASE + '/whip/info/' + encodeURIComponent(roomId), { headers: authHeaders() })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) { if (d) setInfo(d); })
        .catch(function() {});
    }, 15000);
    return function() { clearInterval(t); };
  }, [roomId]);

  function copy(value, label) {
    if (!value) return;
    navigator.clipboard.writeText(value).then(
      function() {
        setCopied(label);
        toast.success(label + ' copied');
        setTimeout(function() { setCopied(''); }, 1600);
      },
      function() { toast.error('Could not copy'); }
    );
  }

  function rotateKey() {
    if (!window.confirm('Rotate your ingest key? Anything publishing with the old key will be disconnected.')) return;
    setRotating(true);
    fetch(API_BASE + '/ingest-credentials/rotate', { method: 'POST', headers: authHeaders() })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.key) { setKey(d.key); toast.success('New ingest key generated'); }
        else toast.error('Could not rotate the key');
      })
      .catch(function() { toast.error('Could not rotate the key'); })
      .then(function() { setRotating(false); });
  }

  if (error) {
    return (
      <div className="rounded-xl p-3 flex gap-2" style={{ background: 'rgba(255,32,64,0.08)', border: '1px solid rgba(255,32,64,0.28)' }}>
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--bl)' }} />
        <p className="text-xs" style={{ color: 'var(--tx)' }}>{error}</p>
      </div>
    );
  }

  var publishUrl = info ? API_ORIGIN + info.whipPath : '';
  var watchUrl = info ? API_ORIGIN + info.whepPath : '';

  return (
    <div className="space-y-3">
      <div className="rounded-xl p-3" style={{ background: 'var(--cd)', border: '1px solid var(--bd)' }}>
        <div className="flex items-center gap-2 mb-1">
          <Monitor className="w-4 h-4" style={{ color: 'var(--go)' }} />
          <h4 className="text-sm font-bold" style={{ color: 'var(--tx)', fontFamily: 'Barlow Condensed, sans-serif' }}>
            OBS &amp; outside players
          </h4>
          {info && info.publishing > 0 && (
            <span className="ml-auto text-xs font-bold px-2 py-0.5 rounded-full"
              style={{ background: 'rgba(0,255,136,0.14)', color: 'var(--em)', border: '1px solid rgba(0,255,136,0.35)' }}>
              LIVE
            </span>
          )}
        </div>
        <p className="text-xs mb-3" style={{ color: 'var(--mu)' }}>
          Publish from OBS 30+ straight into this room over WebRTC — no transcoding, under a second of latency.
        </p>

        <div className="space-y-2.5">
          <CopyField label="WHIP server" value={publishUrl} copied={copied} onCopy={copy} />
          <CopyField label="Bearer token" value={key ? 'Bearer ' + key : ''} secret copied={copied} onCopy={copy} />
          <CopyField label="Watch link (WHEP)" value={watchUrl} copied={copied} onCopy={copy} />
        </div>

        <button
          type="button"
          onClick={rotateKey}
          disabled={rotating}
          className="mt-3 flex items-center gap-1.5 text-xs font-bold px-3 rounded-lg"
          style={{ height: 40, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--bd)', color: 'var(--mu)', cursor: rotating ? 'wait' : 'pointer' }}>
          <RefreshCw className={'w-3.5 h-3.5 ' + (rotating ? 'animate-spin' : '')} />
          {rotating ? 'Rotating…' : 'Rotate ingest key'}
        </button>
      </div>

      <div className="rounded-xl p-3" style={{ background: 'rgba(255,184,0,0.06)', border: '1px solid rgba(255,184,0,0.2)' }}>
        <p className="text-xs font-bold mb-1.5" style={{ color: 'var(--go)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          In OBS
        </p>
        <ol className="text-xs space-y-1 list-decimal pl-4" style={{ color: 'var(--mu)' }}>
          <li>Settings → Stream → Service: <strong style={{ color: 'var(--tx)' }}>WHIP</strong></li>
          <li>Paste the server URL above, then the Bearer token.</li>
          <li>Output: H.264 or VP8, keyframe interval 1–2 s, no B-frames.</li>
          <li>Start streaming — it appears on stage as its own tile.</li>
        </ol>
      </div>

      <div className="flex gap-2 text-xs" style={{ color: 'var(--mu)' }}>
        <span className="flex-1 rounded-lg px-3 py-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--bd)' }}>
          Publishing: <strong style={{ color: 'var(--tx)' }}>{info ? info.publishing : '—'}</strong>
        </span>
        <span className="flex-1 rounded-lg px-3 py-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--bd)' }}>
          Watching: <strong style={{ color: 'var(--tx)' }}>{info ? info.watching : '—'}</strong>
        </span>
      </div>
    </div>
  );
}