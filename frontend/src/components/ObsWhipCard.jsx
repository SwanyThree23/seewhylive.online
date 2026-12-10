import React, { useState, useEffect } from 'react';

// Host-only: connect OBS (WHIP) and outside players (WHEP) to this room.
// The ingest key is fetched only when copied and is never rendered.
var GOLD = 'var(--gold)';
var CARD2 = 'var(--card)';
var BORDER = 'rgba(var(--gold-rgb),.22)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';
var GREEN = '#2ECC71';
var RED = '#FF1A3C';

function authHeaders() {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return t ? { Authorization: 'Bearer ' + t } : {};
}

export default function ObsWhipCard(props) {
  var roomId = props.roomId;
  var addToast = props.addToast || function() {};
  var infoState = useState(null);
  var info = infoState[0];
  var setInfo = infoState[1];
  var errState = useState('');
  var err = errState[0];
  var setErr = errState[1];

  useEffect(function() {
    if (!roomId) return;
    var alive = true;
    var load = function() {
      fetch('/api/whip/info/' + encodeURIComponent(roomId), { headers: authHeaders() })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) { if (alive) { setInfo(d); setErr(d ? '' : 'Only the room host can set up OBS.'); } })
        .catch(function() { if (alive) setErr('Could not load OBS setup.'); });
    };
    load();
    var iv = setInterval(load, 10000);
    return function() { alive = false; clearInterval(iv); };
  }, [roomId]);

  var origin = typeof window !== 'undefined' ? window.location.origin : '';
  var whipUrl = info ? origin + info.whipPath : '';
  var whepUrl = info ? origin + info.whepPath : '';

  var copy = function(text, label) {
    try {
      navigator.clipboard.writeText(text);
      addToast(label + ' copied', 'success');
    } catch (e) { addToast('Copy failed', 'error'); }
  };

  var copyKey = function() {
    fetch('/api/ingest-credentials', { headers: authHeaders() })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        if (!d || !d.key) { addToast('Could not load your key', 'error'); return; }
        copy(d.key, 'Bearer token');
      })
      .catch(function() { addToast('Could not load your key', 'error'); });
  };

  var rowBtn = { minHeight: 36, padding: '0 10px', background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 8, color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' };
  var mono = { flex: 1, minWidth: 0, fontFamily: "'DM Mono',monospace", fontSize: 11, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  var label = { fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1 };

  return (
    <div data-testid="obs-whip-card" style={{ borderTop: '1px solid ' + BORDER, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>OBS &amp; OUTSIDE PLAYERS</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>Publish from OBS (WHIP) · watch from any WebRTC player (WHEP)</div>
        </div>
        {info && (
          <div data-testid="obs-whip-counts" style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: info.publishing ? GREEN : MUTED, textAlign: 'right' }}>
            {info.publishing ? '● ' + info.publishing + ' OBS feed' + (info.publishing > 1 ? 's' : '') : 'no OBS feed'}
            <br />
            <span style={{ color: MUTED }}>{info.watching} watching</span>
          </div>
        )}
      </div>
      {err && <div role="alert" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: RED }}>{err}</div>}
      {info && (
        <div style={{ background: CARD2, border: '1px solid ' + BORDER, borderRadius: 10, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={label}>OBS → SETTINGS → STREAM → SERVICE: WHIP</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={mono} title={whipUrl}>{whipUrl}</span>
            <button data-testid="obs-whip-copy-url" style={rowBtn} onClick={function() { copy(whipUrl, 'Server URL'); }}>COPY SERVER</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={Object.assign({}, mono, { color: MUTED })}>Bearer token: your ingest key (hidden)</span>
            <button data-testid="obs-whip-copy-key" style={rowBtn} onClick={copyKey}>COPY TOKEN</button>
          </div>
          <div style={Object.assign({}, label, { marginTop: 4 })}>WHEP PLAYBACK URL (PUBLIC ROOMS)</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={mono} title={whepUrl}>{whepUrl}</span>
            <button data-testid="obs-whep-copy-url" style={rowBtn} onClick={function() { copy(whepUrl, 'Player URL'); }}>COPY</button>
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, lineHeight: 1.5 }}>
            The OBS feed joins the stage as its own tile. With no camera in the studio it is what goes out when you go live. Use H.264 or VP8 video and Opus audio, single bitrate. Keep the token secret: anyone with it can publish into your rooms.
          </div>
        </div>
      )}
    </div>
  );
}
