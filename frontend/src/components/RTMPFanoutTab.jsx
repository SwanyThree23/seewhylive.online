import React, { useState, useEffect, useRef } from 'react';
import { watchRelay } from '../relayStatus.js';
import { keyTestView, testIngestKey, studioUrl, TONE_COLOR } from '../keyTest.js';
import LiveDestinations from './LiveDestinations.jsx';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

var CUSTOM_DEST_TEMPLATE = { name: '', url: '', key: '' };

var PLATFORMS = [
  { id: 'seewhy',   name: 'SeeWhy LIVE', color: 'var(--gold-ink)', icon: '📡', rtmp: 'rtmp://ingest.seewhylive.online/live',                          locked: true  },
  { id: 'youtube',  name: 'YouTube',     color: '#FF0000', icon: '▶',  rtmp: 'rtmp://a.rtmp.youtube.com/live2',                        locked: false },
  { id: 'twitch',   name: 'Twitch',      color: '#9146FF', icon: '⬡',  rtmp: 'rtmp://live.twitch.tv/app',                              locked: false },
  { id: 'facebook', name: 'Facebook',    color: '#1877F2', icon: 'f',  rtmp: 'rtmps://live-api-s.facebook.com:443/rtmp',              locked: false },
  { id: 'tiktok',   name: 'TikTok',      color: '#69C9D0', icon: '♪',  rtmp: 'rtmp://push.rtmp.tiktok.com/live',                       locked: false },
  { id: 'kick',     name: 'Kick',        color: '#53FC18', icon: 'K',  rtmp: 'rtmp://fa723fc1b171.global-contribute.live-video.net/app', locked: false },
  { id: 'rumble',   name: 'Rumble',      color: '#85C742', icon: 'R',  rtmp: 'rtmp://p.contribute.live-video.net/live',                locked: false },
];

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

export default function RTMPFanoutTab({ isLive, addToast, socket, roomId }) {
  var [enabled, setEnabled]         = useState({ seewhy: true });
  var [keys, setKeys]               = useState({});
  var [revealed, setRevealed]       = useState({});
  var [bitrates, setBitrates]       = useState({});
  var [fanoutActive, setFanoutActive] = useState(false);
  var [pingMs, setPingMs]           = useState(null);
  var [lastPinged, setLastPinged]   = useState(null);
  var [pingingServer, setPingingServer] = useState(false);
  var [copiedRtmp, setCopiedRtmp]   = useState(false);
  var [customDests,   setCustomDests]   = useState([]);
  var [showAddCustom, setShowAddCustom] = useState(false);
  var [newCustom,     setNewCustom]     = useState({ name: '', url: '', key: '' });
  var [customRevealed, setCustomRevealed] = useState({});
  var [customEnabled,  setCustomEnabled]  = useState({});
  var [ingestInfo,    setIngestInfo]    = useState(null);
  var [keyRevealed,   setKeyRevealed]   = useState(false);
  var [rotatingKey,   setRotatingKey]   = useState(false);
  var [fanoutStatus,  setFanoutStatus]  = useState(null);
  var [uptimeSec,     setUptimeSec]     = useState(0);
  var [keyTesting,    setKeyTesting]    = useState(false);
  var [keyResult,     setKeyResult]     = useState(null);
  var addToastRef      = useRef(addToast);
  addToastRef.current  = addToast;

  useEffect(function() {
    if (!socket) return;
    // Status messages come from relayStatus.js (shared with the room page).
    var onFanoutFailed = function() { setFanoutActive(false); };
    socket.on('fanout-failed', onFanoutFailed);
    var unwatch = watchRelay(socket, function(text, type) { if (addToastRef.current) addToastRef.current(text, type); });
    return function() {
      socket.off('fanout-failed', onFanoutFailed);
      unwatch();
    };
  }, [socket]);

  useEffect(function() {
    if (!fanoutActive) setBitrates({});
  }, [fanoutActive]);

  var toggle = function(id) {
    if (id === 'seewhy') return;
    setEnabled(function(prev) {
      var next = Object.assign({}, prev);
      next[id] = !prev[id];
      return next;
    });
  }

  var testConnection = function(p) {
    if (!keys[p.id] && !p.locked) { addToast('Enter a stream key for ' + p.name, 'error'); return; }
    addToast(p.name + ' key saved — will connect when fanout starts', 'success');
  }

  var startFanout = function() {
    var missingKeys = PLATFORMS.filter(function(p) {
      return enabled[p.id] && !p.locked && !keys[p.id];
    });
    var missingCustom = customDests.filter(function(dest, idx) {
      return customEnabled['custom_' + idx] && !dest.key;
    });
    if (missingKeys.length > 0 || missingCustom.length > 0) {
      var names = missingKeys.map(function(p) { return p.name; }).concat(missingCustom.map(function(d) { return d.name; }));
      addToast('Missing key for: ' + names.join(', '), 'error');
      return;
    }
    var dests = PLATFORMS
      .filter(function(p) { return enabled[p.id] && !p.locked; })
      .map(function(p) { return { url: p.rtmp, key: keys[p.id], enabled: true, label: p.name, platform: p.id }; });
    customDests.forEach(function(dest, idx) {
      if (customEnabled['custom_' + idx]) {
        dests.push({ url: dest.url, key: dest.key, enabled: true, label: dest.name });
      }
    });
    var streamId = roomId || 'default';
    fetch('/api/fanout-start', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ stream_id: streamId, room_id: streamId, destinations: dests })
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.ok) {
          var destCount = d.destinations || dests.length;
          var destLabels = dests.map(function(x) { return x.label || ''; });
          setFanoutActive(true);
          setFanoutStatus({ stream_id: streamId, started_at: Date.now(), dest_count: destCount, destinations: destLabels, running: true });
          addToast('🔴 RTMP Fanout started — ' + destCount + ' destinations', 'success');
        } else {
          addToast('Fanout error: ' + ((d && d.error) || 'unknown'), 'error');
        }
      })
      .catch(function(e) { addToast('Fanout error: ' + e.message, 'error'); });
  }

  var stopAll = function() {
    var streamId = roomId || 'default';
    fetch('/api/fanout-stop', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ stream_id: streamId })
    })
      .then(function(r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function() {
        setFanoutActive(false);
        setBitrates({});
        setFanoutStatus(null);
        addToast('⏹ Fanout stopped', 'info');
      })
      .catch(function(e) {
        setFanoutActive(false);
        setBitrates({});
        setFanoutStatus(null);
        addToast('Fanout stop error: ' + e.message, 'error');
      });
  }

  useEffect(function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    if (!tok) return;
    fetch('/api/streams/' + roomId + '/ingest', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { return r.json(); })
      .then(function(d) { if (d && d.ok) setIngestInfo(d); })
      .catch(function() {});
  }, [roomId]);

  // Sync fanout active state on mount — restores live indicator after page reload
  useEffect(function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    if (!tok) return;
    fetch('/api/fanout-active', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (!d || !d.ok || !d.fanouts) return;
        var mine = d.fanouts.filter(function(f) { return f.stream_id === roomId && f.running; });
        if (mine.length > 0) {
          setFanoutActive(true);
          setFanoutStatus(mine[0]);
        }
      })
      .catch(function() {});
  }, [roomId]);

  // Uptime ticker
  useEffect(function() {
    if (!fanoutActive || !fanoutStatus || !fanoutStatus.started_at) {
      setUptimeSec(0);
      return;
    }
    var tick = function() { setUptimeSec(Math.floor((Date.now() - fanoutStatus.started_at) / 1000)); };
    tick();
    var iv = setInterval(tick, 1000);
    return function() { clearInterval(iv); };
  }, [fanoutActive, fanoutStatus]);

  var formatUptime = function(sec) {
    if (!sec) return '';
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var mm = m < 10 ? '0' + m : '' + m;
    var ss = s < 10 ? '0' + s : '' + s;
    if (h > 0) { var hh = h < 10 ? '0' + h : '' + h; return hh + ':' + mm + ':' + ss; }
    return mm + ':' + ss;
  }

  var rotateKey = function() {
    if (!roomId || rotatingKey) return;
    setRotatingKey(true);
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/streams/' + roomId + '/rotate-key', {
      method: 'POST',
      headers: tok ? { 'Authorization': 'Bearer ' + tok } : {},
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setRotatingKey(false);
        if (d && d.ok) {
          setIngestInfo(d);
          setKeyRevealed(false);
          addToast(d.encoder_disconnected
            ? 'Stream key rotated. The encoder using the old key was disconnected: paste the new key to go live again.'
            : 'Stream key rotated — old key is now invalid', 'success');
        } else {
          addToast('Rotate failed: ' + ((d && d.error) || 'unknown'), 'error');
        }
      })
      .catch(function() { setRotatingKey(false); addToast('Rotate failed', 'error'); });
  }

  var pingServer = function() {
    setPingingServer(true);
    var t0 = Date.now();
    fetch('/api/health').then(function() {
      var ms = Date.now() - t0;
      setPingMs(ms);
      setLastPinged(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setPingingServer(false);
      addToast('Server ping: ' + ms + 'ms', 'success');
    }, function() {
      var ms = Date.now() - t0;
      setPingMs(ms);
      setLastPinged(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setPingingServer(false);
      addToast('Ping failed — server unreachable', 'error');
    });
  }

  var copyRtmpUrl = function() {
    navigator.clipboard.writeText((ingestInfo && (ingestInfo.obs_server || ingestInfo.ingest_url)) || 'rtmp://ingest.seewhylive.online/live');
    setCopiedRtmp(true);
    addToast('RTMP URL copied to clipboard', 'success');
    setTimeout(function() { setCopiedRtmp(false); }, 1500);
  }

  var enabledCount = Object.values(enabled).filter(Boolean).length + Object.values(customEnabled).filter(Boolean).length;
  var totalDests   = PLATFORMS.length + customDests.length;
  var liveCount    = fanoutActive ? enabledCount : 0;

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Header stats */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {[
          [enabledCount, 'ENABLED', 'var(--gold)'],
          [liveCount,    'LIVE',    '#FF1A3C'],
          [totalDests, 'TOTAL', 'var(--muted)'],
        ].map(function(s) {
          return (
            <div key={s[1]} style={{ flex: 1, background: 'color-mix(in srgb,' + s[2] + ' 7%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + s[2] + ' 20%,transparent)', borderRadius: 8, padding: '8px', textAlign: 'center' }}>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: s[2], lineHeight: 1 }}>{s[0]}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1 }}>{s[1]}</div>
            </div>
          );
        })}
      </div>

      {/* Master controls */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={startFanout}
          disabled={fanoutActive}
          style={{ flex: 1, padding: '10px', background: fanoutActive ? 'rgba(128,0,32,.3)' : 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: fanoutActive ? 'not-allowed' : 'pointer', opacity: fanoutActive ? 0.5 : 1 }}>
          🔴 START FANOUT
        </button>
        <button
          onClick={stopAll}
          disabled={!fanoutActive}
          style={{ flex: 1, padding: '10px', background: 'rgba(230,57,70,.12)', border: '1px solid rgba(230,57,70,.4)', borderRadius: 8, color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: !fanoutActive ? 'not-allowed' : 'pointer', opacity: !fanoutActive ? 0.5 : 1 }}>
          ⏹ STOP ALL
        </button>
      </div>

      {/* Live uptime strip */}
      {fanoutActive && fanoutStatus && fanoutStatus.started_at && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,26,60,.06)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 8, padding: '6px 12px' }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 6px #FF1A3C', flexShrink: 0 }} />
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: '#FF6B81', flex: 1 }}>
            FANOUT LIVE
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: '#FF1A3C', letterSpacing: 1 }}>
            {formatUptime(uptimeSec)}
          </div>
          {fanoutStatus.dest_count > 0 && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', flexShrink: 0 }}>
              {fanoutStatus.dest_count + ' DEST'}
            </div>
          )}
        </div>
      )}

      {/* Server status row: PING SERVER + COPY RTMP URL */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          onClick={pingServer}
          disabled={pingingServer}
          style={{ background: pingingServer ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),' + (pingingServer ? '.25' : '.45') + ')', borderRadius: 8, padding: '7px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: pingingServer ? 'not-allowed' : 'pointer', opacity: pingingServer ? 0.7 : 1, flexShrink: 0 }}>
          {pingingServer ? '⟳ PINGING...' : '📡 PING SERVER'}
        </button>
        {pingMs !== null && (
          <div style={{ background: pingMs < 150 ? 'rgba(var(--gold-rgb),.12)' : 'rgba(255,107,0,.12)', border: '1px solid ' + (pingMs < 150 ? 'rgba(var(--gold-rgb),.4)' : 'rgba(255,107,0,.4)'), borderRadius: 6, padding: '4px 10px', fontFamily: "'DM Mono',monospace", fontSize: 10, color: pingMs < 150 ? 'var(--gold)' : '#12897C', flexShrink: 0 }}>
            {'● ' + pingMs + 'ms'}
          </div>
        )}
        {lastPinged && (
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', flexShrink: 0 }}>
            {lastPinged}
          </div>
        )}
        <button
          onClick={copyRtmpUrl}
          style={{ marginLeft: 'auto', background: copiedRtmp ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),' + (copiedRtmp ? '.6' : '.3') + ')', borderRadius: 8, padding: '7px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', flexShrink: 0 }}>
          {copiedRtmp ? '✓ COPIED' : '📋 COPY RTMP URL'}
        </button>
      </div>

      {/* Ingest URL / stream key card */}
      {ingestInfo && (
        <div style={{ background: 'rgba(var(--gold-rgb),.05)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>INGEST SETUP</div>
            <button
              onClick={rotateKey}
              disabled={rotatingKey}
              style={{ background: rotatingKey ? 'rgba(255,26,60,.05)' : 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,' + (rotatingKey ? '.2' : '.35') + ')', borderRadius: 6, padding: '3px 10px', color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: rotatingKey ? 'not-allowed' : 'pointer', opacity: rotatingKey ? 0.6 : 1 }}>
              {rotatingKey ? '⟳ ROTATING...' : '🔄 ROTATE KEY'}
            </button>
          </div>
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginBottom: 4 }}>SERVER (OBS → Custom)</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '6px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ingestInfo.obs_server || ingestInfo.ingest_url}
              </div>
              <button
                onClick={function() { if (navigator.clipboard) { navigator.clipboard.writeText(ingestInfo.obs_server || ingestInfo.ingest_url).catch(function() {}); } addToast('Server URL copied', 'success'); }}
                style={{ background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '5px 10px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', flexShrink: 0 }}>
                📋
              </button>
            </div>
          </div>
          <div>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>STREAM KEY</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 9, color: keyRevealed ? 'var(--gold)' : '#555', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 6, padding: '6px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: keyRevealed ? 1 : 2 }}>
                {keyRevealed ? (ingestInfo.obs_stream_key || ingestInfo.stream_key) : '••••••••••••••••'}
              </div>
              <button
                onClick={function() { setKeyRevealed(function(v) { return !v; }); }}
                style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '5px 10px', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', flexShrink: 0 }}>
                {keyRevealed ? '🙈' : '👁'}
              </button>
              {keyRevealed && (
                <button
                  onClick={function() { if (navigator.clipboard) { navigator.clipboard.writeText(ingestInfo.obs_stream_key || ingestInfo.stream_key).catch(function() {}); } addToast('Stream key copied · paste it into OBS → Stream key', 'success'); }}
                  style={{ background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '5px 10px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', flexShrink: 0 }}>
                  📋
                </button>
              )}
            </div>
          </div>
          {(function() {
            var view = keyTestView(keyResult, keyTesting);
            var currentKey = ingestInfo.obs_stream_key || ingestInfo.stream_key;
            return (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    data-testid="fanout-key-test"
                    disabled={keyTesting || !currentKey}
                    onClick={function() {
                      setKeyTesting(true);
                      testIngestKey('/api', _authHeaders(), currentKey)
                        .then(function(r) { setKeyResult(r); })
                        .finally(function() { setKeyTesting(false); });
                    }}
                    style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '5px 10px', color: 'var(--text, #fff)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: keyTesting ? 'not-allowed' : 'pointer' }}>
                    {keyTesting ? 'Testing…' : 'Test my key'}
                  </button>
                  {view.tone !== 'idle' && view.tone !== 'testing' && (
                    <span data-tone={view.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: TONE_COLOR[view.tone] }}>
                      {view.tone === 'ok' && <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: '50%', background: '#6DBF7E', color: '#07050A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 9 }}>✓</span>}
                      {view.text}
                    </span>
                  )}
                </div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)' }}>
                  {ingestInfo.personal ? '🔗 Same key as your Go Live studio · ' : '🔑 This room has its own key. Your Go Live studio uses your personal key · '}
                  <a href={studioUrl(window.location.hostname)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold)', fontWeight: 700, textDecoration: 'none' }}>Open studio ↗</a>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Single destinations you can add or stop mid-stream */}
      <LiveDestinations roomId={roomId} socket={socket} headers={function() { return _authHeaders(); }} addToast={addToast} />

      {/* Platform rows */}
      {PLATFORMS.map(function(p) {
        var isOn   = Boolean(enabled[p.id]);

        return (
          <div key={p.id} style={{ background: isOn ? 'color-mix(in srgb,' + p.color + ' 4%,transparent)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (isOn ? 'color-mix(in srgb,' + p.color + ' 27%,transparent)' : 'rgba(var(--surf-rgb),1)'), borderRadius: 10, padding: '10px 12px' }}>
            {/* Top row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: 'color-mix(in srgb,' + p.color + ' 13%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + p.color + ' 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, flexShrink: 0, color: p.color }}>
                {p.icon}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: isOn ? 'var(--text)' : 'var(--muted)' }}>
                  {p.name}
                  {p.locked && <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', marginLeft: 4 }}>PRIMARY</span>}
                </div>
              </div>
              {/* Toggle */}
              <div
                onClick={function() { toggle(p.id); }}
                style={{ width: 32, height: 18, borderRadius: 999, background: isOn ? '#800020' : 'var(--dim)', position: 'relative', cursor: p.locked ? 'not-allowed' : 'pointer', transition: 'background .2s', flexShrink: 0, boxShadow: isOn ? '0 0 10px #FF1A3C44' : 'none' }}>
                <div style={{ position: 'absolute', top: 3, left: isOn ? 16 : 3, width: 12, height: 12, borderRadius: '50%', background: isOn ? 'var(--gold)' : 'var(--muted)', transition: 'left .18s' }} />
              </div>
            </div>

            {/* Key input */}
            {!p.locked && (
              <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input
                  type={revealed[p.id] ? 'text' : 'password'}
                  value={keys[p.id] || ''}
                  onChange={function(e) { var v = cleanKey(e.target.value); setKeys(function(prev) { return Object.assign({}, prev, { [p.id]: v }); }); }}
                  placeholder="Stream key..."
                  style={{ flex: 1, minWidth: 0, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '5px 8px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 10 }}
                />
                <PasteKeyButton onPaste={function(v) { setKeys(function(prev) { return Object.assign({}, prev, { [p.id]: v }); }); }} />
                <button
                  onClick={function() { setRevealed(function(prev) { return Object.assign({}, prev, { [p.id]: !prev[p.id] }); }); }}
                  style={{ background: 'rgba(var(--ink-rgb),.05)', border: '1px solid var(--dim)', borderRadius: 6, padding: '4px 8px', color: 'var(--muted)', fontSize: 10, cursor: 'pointer' }}>
                  {revealed[p.id] ? '🙈' : '👁'}
                </button>
                <button
                  onClick={function() { testConnection(p); }}
                  style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '4px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                  TEST
                </button>
              </div>
            )}

            {fanoutActive && isOn && (
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: p.color }}>● LIVE</div>
            )}
          </div>
        );
      })}

      {/* Custom RTMP destinations */}
      {customDests.map(function(dest, idx) {
        var cid     = 'custom_' + idx;
        var isOn    = Boolean(customEnabled[cid]);
        var stableKey = dest.id || cid;
        return (
          <div key={stableKey} style={{ background: isOn ? 'rgba(18,137,124,.06)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (isOn ? 'rgba(18,137,124,.4)' : 'rgba(var(--surf-rgb),1)'), borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: 'rgba(18,137,124,.15)', border: '1px solid rgba(18,137,124,.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0, color: 'var(--gold)' }}>
                📡
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: isOn ? 'var(--text)' : 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dest.name}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dest.url}</div>
              </div>
              <div
                onClick={function() {
                  setCustomEnabled(function(prev) {
                    var next = Object.assign({}, prev);
                    next[cid] = !prev[cid];
                    return next;
                  });
                }}
                style={{ width: 32, height: 18, borderRadius: 999, background: isOn ? '#800020' : 'var(--dim)', position: 'relative', cursor: 'pointer', transition: 'background .2s', flexShrink: 0, boxShadow: isOn ? '0 0 10px #FF1A3C44' : 'none' }}>
                <div style={{ position: 'absolute', top: 3, left: isOn ? 16 : 3, width: 12, height: 12, borderRadius: '50%', background: isOn ? 'var(--gold)' : 'var(--muted)', transition: 'left .18s' }} />
              </div>
              <button
                onClick={function() {
                  setCustomDests(function(prev) { return prev.filter(function(_, i) { return i !== idx; }); });
                  addToast('Custom destination removed', 'info');
                }}
                style={{ background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.25)', borderRadius: 5, padding: '3px 6px', color: '#FF6B81', fontSize: 9, cursor: 'pointer', flexShrink: 0, fontFamily: "'DM Mono',monospace" }}>✕</button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
              <input
                type={customRevealed[cid] ? 'text' : 'password'}
                value={dest.key}
                onChange={function(e) {
                  var val = cleanKey(e.target.value);
                  setCustomDests(function(prev) {
                    var next = prev.slice();
                    next[idx] = Object.assign({}, next[idx], { key: val });
                    return next;
                  });
                }}
                placeholder="Stream key..."
                style={{ flex: 1, minWidth: 0, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '5px 8px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 10 }}
              />
              <PasteKeyButton onPaste={function(v) { setCustomDests(function(prev) { var next = prev.slice(); next[idx] = Object.assign({}, next[idx], { key: v }); return next; }); }} />
              <button
                onClick={function() { setCustomRevealed(function(prev) { return Object.assign({}, prev, { [cid]: !prev[cid] }); }); }}
                style={{ background: 'rgba(var(--ink-rgb),.05)', border: '1px solid var(--dim)', borderRadius: 6, padding: '4px 8px', color: 'var(--muted)', fontSize: 10, cursor: 'pointer' }}>
                {customRevealed[cid] ? '🙈' : '👁'}
              </button>
              <button
                onClick={function() {
                  if (!dest.key) { addToast('Enter a stream key for ' + dest.name, 'error'); return; }
                  addToast(dest.name + ' key saved — will connect when fanout starts', 'success');
                }}
                style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '4px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                TEST
              </button>
            </div>
            {fanoutActive && isOn && (
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)' }}>● LIVE</div>
            )}
          </div>
        );
      })}

      {/* ADD CUSTOM RTMP button + form */}
      <div>
        <button
          onClick={function() { setShowAddCustom(function(v) { return !v; }); }}
          style={{ width: '100%', padding: '9px', background: showAddCustom ? 'rgba(18,137,124,.12)' : 'rgba(var(--surf-rgb),.7)', border: '1px dashed ' + (showAddCustom ? 'rgba(18,137,124,.5)' : 'rgba(18,137,124,.25)'), borderRadius: 8, color: showAddCustom ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer', letterSpacing: 1 }}>
          {showAddCustom ? '✕ CANCEL' : '+ ADD CUSTOM RTMP'}
        </button>

        {showAddCustom && (
          <div style={{ marginTop: 8, background: 'rgba(18,137,124,.05)', border: '1px solid rgba(18,137,124,.2)', borderRadius: 10, padding: '12px' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 10 }}>CUSTOM RTMP DESTINATION</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>NAME</div>
                <input
                  value={newCustom.name}
                  onChange={function(e) { setNewCustom(function(prev) { return Object.assign({}, prev, { name: e.target.value }); }); }}
                  placeholder="My RTMP Server"
                  style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13 }}
                />
              </div>
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>RTMP URL</div>
                <input
                  value={newCustom.url}
                  onChange={function(e) { setNewCustom(function(prev) { return Object.assign({}, prev, { url: e.target.value }); }); }}
                  placeholder="rtmp://your-server.com/live"
                  style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 10 }}
                />
              </div>
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>STREAM KEY</div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="password"
                  value={newCustom.key}
                  onChange={function(e) { var v = cleanKey(e.target.value); setNewCustom(function(prev) { return Object.assign({}, prev, { key: v }); }); }}
                  placeholder="your-stream-key"
                  style={{ flex: 1, minWidth: 0, background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 10 }}
                />
                <PasteKeyButton onPaste={function(v) { setNewCustom(function(prev) { return Object.assign({}, prev, { key: v }); }); }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={function() {
                    if (!newCustom.name.trim()) { addToast('Enter a destination name', 'error'); return; }
                    if (!newCustom.url.trim()) { addToast('Enter an RTMP URL', 'error'); return; }
                    var _trimUrl = newCustom.url.trim();
                    if (!_trimUrl.startsWith('rtmp://') && !_trimUrl.startsWith('rtmps://')) { addToast('URL must start with rtmp:// or rtmps://', 'error'); return; }
                    setCustomDests(function(prev) { return prev.concat([{ name: newCustom.name.trim(), url: _trimUrl, key: newCustom.key, id: 'cdest_' + Date.now() }]); });
                    setNewCustom({ name: '', url: '', key: '' });
                    setShowAddCustom(false);
                    addToast('Custom RTMP destination added', 'success');
                  }}
                  style={{ flex: 2, padding: '8px', background: 'rgba(18,137,124,.15)', border: '1px solid rgba(18,137,124,.4)', borderRadius: 7, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  ✓ ADD DESTINATION
                </button>
                <button
                  onClick={function() { setShowAddCustom(false); setNewCustom({ name: '', url: '', key: '' }); }}
                  style={{ flex: 1, padding: '8px', background: 'transparent', border: '1px solid var(--dim)', borderRadius: 7, color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  CANCEL
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
