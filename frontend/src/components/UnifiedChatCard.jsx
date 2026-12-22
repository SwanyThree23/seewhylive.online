import React, { useState, useEffect } from 'react';
import { sourceInfo } from '../chatSources.js';
import SwSelect from './SwSelect.jsx';

// Host: unified chat (Twitch / YouTube / relays into the room's chat) and the
// OBS overlay links that read the room's chat, pinned message and alerts.
// Server: lib/chatBridge.js, lib/overlayFeed.js, docs/UNIFIED_CHAT.md.

var GOLD = 'var(--gold)', TEXT = 'var(--text)', MUTED = 'var(--muted)', RED = '#FF1A3C';
var lbl = { fontFamily: "'DM Mono',monospace", fontSize: 11, color: MUTED, letterSpacing: .4 };
var inp = { fontFamily: "'DM Mono',monospace", fontSize: 12, color: TEXT, background: 'rgba(0,0,0,.35)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 6, padding: '8px 10px', outline: 'none' };
var btn = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, letterSpacing: 1.2, border: 'none', borderRadius: 6, padding: '9px 16px', cursor: 'pointer' };
var gold = Object.assign({}, btn, { color: 'var(--bg)', background: GOLD });
var ghost = Object.assign({}, btn, { color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)' });
var danger = Object.assign({}, btn, { color: RED, background: 'transparent', border: '1px solid rgba(255,26,60,.4)' });

function auth(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  return Object.assign(tok ? { 'Authorization': 'Bearer ' + tok } : {}, extra || {});
}
function api(method, path, body) {
  return fetch(path, { method: method, headers: auth({ 'Content-Type': 'application/json' }), body: body ? JSON.stringify(body) : undefined })
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
}
function copy(text) { if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function() {}); }

var STATE_COLOR = { live: '#3DDC84', connecting: 'var(--gold-hi)', reconnecting: 'var(--gold-hi)', error: RED, stopped: MUTED };

function StateChip({ source, s, testid }) {
  if (!s) return null;
  var si = sourceInfo(source);
  var c = STATE_COLOR[s.state] || MUTED;
  return (
    <div data-testid={testid} style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: "'DM Mono',monospace", fontSize: 11, color: TEXT, marginTop: 6 }}>
      <span style={{ color: si.color, border: '1px solid ' + 'color-mix(in srgb,' + si.color + ' 40%,transparent)', borderRadius: 4, padding: '0 5px', fontSize: 9 }}>{si.label}</span>
      <span>{s.channel || s.videoId}</span>
      <span style={{ color: c }}>● {String(s.state || '').toUpperCase()}</span>
      {s.error && s.state !== 'live' && <span style={{ color: MUTED }}>{s.error}</span>}
    </div>
  );
}

function UrlRow({ label, url, testid }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
      <span style={Object.assign({}, lbl, { width: 120 })}>{label}</span>
      <input data-testid={testid} readOnly value={url} onFocus={function(e) { e.target.select(); }} style={Object.assign({}, inp, { flex: '1 1 260px' })} />
      <button onClick={function() { copy(url); }} style={Object.assign({}, ghost, { padding: '7px 12px', fontSize: 13 })}>COPY</button>
    </div>
  );
}

export default function UnifiedChatCard({ roomId }) {
  var twS = useState(''); var tw = twS[0], setTw = twS[1];
  var ytS = useState(''); var yt = ytS[0], setYt = ytS[1];
  var infoS = useState(null); var info = infoS[0], setInfo = infoS[1];
  var msgS = useState(''); var msg = msgS[0], setMsg = msgS[1];
  var busyS = useState(false); var busy = busyS[0], setBusy = busyS[1];
  var ovS = useState(null); var ov = ovS[0], setOv = ovS[1];
  var inS = useState(null); var relay = inS[0], setRelay = inS[1];
  var loadedS = useState(false); var loaded = loadedS[0], setLoaded = loadedS[1];
  var tkS = useState('tip'); var testKind = tkS[0], setTestKind = tkS[1];
  var minS = useState(''); var alertMin = minS[0], setAlertMin = minS[1];
  var ttsS = useState(false); var alertTts = ttsS[0], setAlertTts = ttsS[1];

  useEffect(function() {
    var alive = true;
    function load(first) {
      api('GET', '/api/chat-bridge/' + roomId).then(function(j) {
        if (!alive) return;
        setInfo(j);
        if (first) { setTw(j.cfg.twitch ? 'twitch.tv/' + j.cfg.twitch : ''); setYt(j.cfg.youtube ? 'https://youtu.be/' + j.cfg.youtube : ''); setLoaded(true); }
      }).catch(function(e) { if (alive && first) { setMsg(e.message === 'forbidden' ? 'Only the host of this room can set up unified chat.' : e.message); setLoaded(true); } });
    }
    load(true);
    var t = setInterval(function() { load(false); }, 5000);
    return function() { alive = false; clearInterval(t); };
  }, [roomId]);

  function save() {
    setBusy(true); setMsg('');
    api('PUT', '/api/chat-bridge/' + roomId, { twitch: tw.trim(), youtube: yt.trim() })
      .then(function(j) { setInfo(function(p) { return Object.assign({}, p || {}, { cfg: j.cfg, status: j.status }); }); setMsg(j.cfg.twitch || j.cfg.youtube ? 'Connecting…' : 'Unified chat is off.'); })
      .catch(function(e) { setMsg(e.message); })
      .then(function() { setBusy(false); });
  }
  function mint(purpose) {
    setMsg('');
    api('POST', '/api/feed-tokens/' + roomId, { purpose: purpose, hours: 720 })
      .then(function(j) { if (purpose === 'overlay') setOv(j); else setRelay(j); })
      .catch(function(e) { setMsg(e.message); });
  }
  function revoke(purpose) {
    var what = purpose === 'overlay' ? 'every OBS overlay link' : 'every relay token';
    if (!window.confirm('Stop ' + what + ' made for this room so far?')) return;
    api('POST', '/api/feed-tokens/' + roomId + '/revoke', { purpose: purpose })
      .then(function() { if (purpose === 'overlay') setOv(null); else setRelay(null); setMsg('Done: earlier ' + (purpose === 'overlay' ? 'overlay links' : 'relay tokens') + ' stopped working.'); })
      .catch(function(e) { setMsg(e.message); });
  }

  function testAlert() {
    setMsg('');
    api('POST', '/api/overlay/' + roomId + '/test-alert', { kind: testKind })
      .then(function(j) { setMsg(j.overlays ? 'Test alert sent to ' + j.overlays + ' open overlay' + (j.overlays === 1 ? '' : 's') + '.' : 'Test alert sent, but no overlay is open right now. Add the Alerts link in OBS first.'); })
      .catch(function(e) { setMsg(e.message); });
  }
  function alertsUrl() {
    if (!ov) return '';
    var u = ov.urls.alerts;
    var m = parseFloat(alertMin);
    if (m > 0) u += '&min=' + encodeURIComponent(String(m));
    if (alertTts) u += '&tts=1';
    return u;
  }

  var st = info && info.status;
  var counts = st && st.counts ? Object.keys(st.counts).map(function(k) { return sourceInfo(k).label + ' ' + st.counts[k]; }).join(' · ') : '';
  var h3 = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, color: TEXT, margin: '0 0 4px 0' };
  var h4 = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, letterSpacing: 1.5, color: 'var(--gold-ink)', margin: '16px 0 6px 0' };

  return (
    <div data-testid="unified-chat-card" style={{ marginBottom: 24, padding: 16, border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, background: 'rgba(var(--gold-rgb),.04)' }}>
      <h3 style={h3}>UNIFIED CHAT &amp; OBS OVERLAYS</h3>
      <div style={Object.assign({}, lbl, { marginBottom: 12 })}>Bring chat from the other places you stream to into this room, each message tagged with where it came from. Your word filter applies to it, and it is translated like room chat.</div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input data-testid="uc-twitch" placeholder="Twitch channel: twitch.tv/yourname" value={tw} onChange={function(e) { setTw(e.target.value); }} style={Object.assign({}, inp, { flex: '1 1 220px' })} />
        <input data-testid="uc-youtube" placeholder={info && !info.youtubeAvailable ? 'YouTube (server needs YOUTUBE_API_KEY)' : 'YouTube live link: https://youtu.be/…'} disabled={!!(info && !info.youtubeAvailable)} value={yt} onChange={function(e) { setYt(e.target.value); }} style={Object.assign({}, inp, { flex: '1 1 220px', opacity: info && !info.youtubeAvailable ? .5 : 1 })} />
        <button data-testid="uc-save" disabled={busy || !loaded} onClick={save} style={gold}>{busy ? 'SAVING…' : 'CONNECT'}</button>
      </div>
      {st && <StateChip source="twitch" s={st.twitch} testid="uc-status-twitch" />}
      {st && <StateChip source="youtube" s={st.youtube} testid="uc-status-youtube" />}
      {counts && <div data-testid="uc-counts" style={Object.assign({}, lbl, { marginTop: 6 })}>Messages this session: {counts}{st.dropped ? ' · ' + st.dropped + ' dropped (flood limit)' : ''}</div>}

      <h4 style={h4}>OBS OVERLAYS</h4>
      <div style={Object.assign({}, lbl, { marginBottom: 8 })}>Add as a Browser Source in OBS (transparent background). Chat shows the last messages, Featured shows the message you pin with 📌, Alerts shows gifts, Super Chats, subscriptions and follows from this room, plus tips, subs and raids from connected platforms.</div>
      {ov ? (
        <div>
          <UrlRow label="Chat" url={ov.urls.chat} testid="uc-overlay-chat" />
          <UrlRow label="Featured" url={ov.urls.featured} testid="uc-overlay-featured" />
          <UrlRow label="Alerts" url={alertsUrl()} testid="uc-overlay-alerts" />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '2px 0 8px 126px' }}>
            <label style={lbl}>Skip tips under $ <input data-testid="uc-alert-min" value={alertMin} onChange={function(e) { setAlertMin(e.target.value.replace(/[^0-9.]/g, '')); }} placeholder="0" style={Object.assign({}, inp, { width: 54, padding: '4px 6px' })} /></label>
            <label style={Object.assign({}, lbl, { cursor: 'pointer' })}><input data-testid="uc-alert-tts" type="checkbox" checked={alertTts} onChange={function(e) { setAlertTts(e.target.checked); }} /> Read Voice Super Chats aloud</label>
          </div>
          <div style={lbl}>Valid until {new Date(ov.expiresAt).toLocaleDateString()}. Anyone with a link can read this room's chat.</div>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button data-testid="uc-overlay-create" disabled={info && !info.tokensAvailable} onClick={function() { mint('overlay'); }} style={ghost}>{ov ? 'NEW OVERLAY LINKS' : 'CREATE OVERLAY LINKS'}</button>
        <button data-testid="uc-overlay-revoke" onClick={function() { revoke('overlay'); }} style={danger}>STOP ALL OVERLAY LINKS</button>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <span style={lbl}>Try your alerts in OBS:</span>
        <SwSelect data-testid="uc-test-kind" value={testKind} onChange={function(e) { setTestKind(e.target.value); }} style={Object.assign({}, inp, { padding: '6px 8px' })}>
          <option value="tip">Tip / Super Chat</option>
          <option value="gift">Gift</option>
          <option value="sub">Subscription</option>
          <option value="follow">Follow</option>
          <option value="raid">Raid</option>
        </SwSelect>
        <button data-testid="uc-test-alert" onClick={testAlert} style={Object.assign({}, ghost, { padding: '7px 12px', fontSize: 13 })}>SEND TEST ALERT</button>
      </div>

      <h4 style={h4}>RELAYS (KICK, TIKTOK, FACEBOOK …)</h4>
      <div style={Object.assign({}, lbl, { marginBottom: 8 })}>For platforms without a direct connection, a relay such as Social Stream Ninja or Streamer.bot can post each message here. Keep the token private: whoever has it can post into your chat.</div>
      {relay ? (
        <div>
          <UrlRow label="POST URL" url={relay.ingestUrl} testid="uc-relay-url" />
          <UrlRow label="Bearer token" url={relay.token} testid="uc-relay-token" />
          <div style={lbl}>Body: {'{ "source": "kick", "username": "…", "message": "…" }'} — Social Stream Ninja's webhook format works as is.</div>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button data-testid="uc-relay-create" disabled={info && !info.tokensAvailable} onClick={function() { mint('chatin'); }} style={ghost}>{relay ? 'NEW RELAY TOKEN' : 'CREATE RELAY TOKEN'}</button>
        <button data-testid="uc-relay-revoke" onClick={function() { revoke('chatin'); }} style={danger}>STOP ALL RELAY TOKENS</button>
      </div>

      {msg && <div data-testid="uc-msg" style={Object.assign({}, lbl, { marginTop: 10, color: 'var(--gold-hi)' })}>{msg}</div>}
    </div>
  );
}
