import React, { useState, useEffect, useRef } from 'react';
import { copyText as copyToClipboard } from '../clipboard';
import ObsWhipCard from './ObsWhipCard.jsx';

var RTMP_URL = 'rtmp://seewhylive.online/live';
var STREAM_KEY_PLACEHOLDER = '— not loaded —';

var QUALITY_PRESETS = [
  { id: '4k',  label: '4K',     res: '3840x2160', fps: 60, bitrate: '20000 kbps', encoder: 'x264 / NVENC' },
  { id: '1080',label: '1080p',  res: '1920x1080', fps: 60, bitrate: '8000 kbps',  encoder: 'x264 / NVENC' },
  { id: '720', label: '720p',   res: '1280x720',  fps: 30, bitrate: '4500 kbps',  encoder: 'x264'         },
  { id: 'mob', label: 'Mobile', res: '854x480',   fps: 30, bitrate: '2000 kbps',  encoder: 'x264'         },
];

var SETUP_TABS = [
  { id: 'obs',        label: 'OBS' },
  { id: 'streamlabs', label: 'Streamlabs' },
  { id: 'vmix',       label: 'vMix' },
  { id: 'mobile',     label: 'Mobile' },
];

// Stream key format is <streamId>?key=<secret>: the path stays the public
// stream id and the secret only travels in the query (see server/lib/ingestAuth.js).
var buildSteps = function(server) {
  return {
    obs: [
      'Open OBS Studio → Settings → Stream',
      'Service: Custom… | Server: ' + server,
      'Stream Key: paste the full key above (it includes ?key=)',
      'Settings → Output → Streaming: set Bitrate & Encoder below',
      'Click Start Streaming — OBS pushes to SeeWhy LIVE',
    ],
    streamlabs: [
      'Open Streamlabs Desktop → Settings (gear icon)',
      'Stream tab → Custom RTMP Server',
      'Server URL: ' + server,
      'Stream Key: paste the full key above (it includes ?key=)',
      'Output tab → set Video Bitrate & Encoder',
      'Click Go Live',
    ],
    vmix: [
      'Add Input → Camera / NDI / Virtual Camera',
      'Click Stream button at bottom toolbar',
      'Destination: Custom RTMP',
      'URL: ' + server + '  |  Stream Key: the full key above',
      'Set Quality and click Start Streaming',
    ],
    mobile: [
      'Install Larix Broadcaster (iOS / Android)',
      'Settings → Connections → New Connection',
      'URL: ' + server + '/<your-full-stream-key>',
      'Set Resolution to 720p or 1080p',
      'Tap the Record button to go live',
    ],
  };
}

export default function PushStreamTab({ isLive, addToast, roomId }) {
  var [activeSetup, setActiveSetup] = useState('obs');
  // 720p30 at 4500 kbps: what most home uploads hold steadily.
  var [selectedPreset, setSelectedPreset] = useState('720');
  var [keyVisible, setKeyVisible] = useState(false);
  var [copied, setCopied] = useState('');
  var [streamKey, setStreamKey] = useState('');
  var [serverUrl, setServerUrl] = useState(RTMP_URL);
  var [keyError, setKeyError] = useState('');
  // When a phone refuses to copy: the text in a box that selects itself on tap.
  var [manual, setManual] = useState(null);

  useEffect(function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/streams/' + encodeURIComponent(roomId) + '/ingest', {
      headers: tok ? { 'Authorization': 'Bearer ' + tok } : {}
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.ok && d.stream_key) {
          setKeyError('');
          setStreamKey(d.obs_stream_key || ((d.stream_id || roomId) + '?key=' + d.stream_key));
          if (d.obs_server) setServerUrl(d.obs_server);
        } else {
          setKeyError((d && d.error) || 'No stream key for this room yet');
        }
      })
      .catch(function() {});
  }, [roomId]);

  var copyText = function(text, label) {
    copyToClipboard(text).then(function(ok) {
      if (ok) {
        setManual(null);
        setCopied(label);
        addToast(label + ' copied', 'success');
        setTimeout(function() { setCopied(''); }, 1800);
        return;
      }
      setManual({ label: label, text: text });
    });
  }
  // One address for phone apps (Larix, Prism, Streamlabs mobile) that ask for a single URL.
  var fullUrl = streamKey ? serverUrl.replace(/\/+$/, '') + '/' + streamKey : '';

  var preset = QUALITY_PRESETS.find(function(p) { return p.id === selectedPreset; }) || QUALITY_PRESETS[1];
  var steps = buildSteps(serverUrl)[activeSetup] || [];

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Status banner */}
      <div style={{ background: isLive ? 'rgba(128,0,32,.18)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (isLive ? '#FF1A3C44' : 'var(--dim)'), borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 10, height: 10, borderRadius: '50%', background: isLive ? '#FF1A3C' : 'var(--muted)', boxShadow: isLive ? '0 0 8px #FF1A3C' : 'none', flexShrink: 0 }} />
        <div>
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: isLive ? 'var(--text)' : 'var(--muted)' }}>
            {isLive ? '🔴 INGEST ACTIVE' : 'INGEST READY'}
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{serverUrl}</div>
        </div>
      </div>

      {/* RTMP endpoint card */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>SERVER / RTMP URL</div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '6px 8px', fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--gold)', wordBreak: 'break-all' }}>
            {serverUrl}
          </div>
          <button
            onClick={function() { copyText(serverUrl, 'RTMP URL'); }}
            style={{ background: copied === 'RTMP URL' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (copied === 'RTMP URL' ? 'var(--gold)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 6, padding: '6px 10px', color: copied === 'RTMP URL' ? 'var(--gold)' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0, minHeight: 36, minWidth: 60 }}>
            {copied === 'RTMP URL' ? '✓' : 'COPY'}
          </button>
        </div>

        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginTop: 4 }}>STREAM KEY</div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '6px 8px', fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--text)' }}>
            {keyVisible ? (streamKey || STREAM_KEY_PLACEHOLDER) : '••••••••••••••••••••'}
          </div>
          <button
            onClick={function() { setKeyVisible(function(v) { return !v; }); }}
            style={{ background: 'rgba(var(--ink-rgb),.05)', border: '1px solid var(--dim)', borderRadius: 6, padding: '6px 8px', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', flexShrink: 0 }}>
            {keyVisible ? '🙈' : '👁'}
          </button>
          <button
            onClick={function() { if (!streamKey) { addToast(keyError || 'Stream key not loaded yet', 'error'); return; } copyText(streamKey, 'Stream Key'); }}
            style={{ background: copied === 'Stream Key' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (copied === 'Stream Key' ? 'var(--gold)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 6, padding: '6px 10px', color: copied === 'Stream Key' ? 'var(--gold)' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0, minHeight: 36, minWidth: 60 }}>
            {copied === 'Stream Key' ? '✓' : 'COPY'}
          </button>
        </div>

        {fullUrl && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
            <div style={{ flex: 1, fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 11, color: 'var(--muted)', lineHeight: 1.4 }}>
              Phone app that asks for one address? Copy server and key together.
            </div>
            <button
              data-testid="copy-full-url"
              onClick={function() { copyText(fullUrl, 'Full address'); }}
              style={{ background: copied === 'Full address' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (copied === 'Full address' ? 'var(--gold)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 6, padding: '6px 10px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', flexShrink: 0, minHeight: 36 }}>
              {copied === 'Full address' ? '✓ COPIED' : 'COPY ALL-IN-ONE'}
            </button>
          </div>
        )}

        {manual && (
          <div data-testid="copy-manual" style={{ marginTop: 4, background: 'rgba(var(--bg-rgb),.9)', border: '1px solid var(--gold)', borderRadius: 8, padding: 8 }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 11, color: 'var(--text)', marginBottom: 6 }}>
              This phone blocked copying. Tap the box, then tap Copy:
            </div>
            <input readOnly autoFocus value={manual.text} aria-label={manual.label}
              onFocus={function(e) { try { e.target.setSelectionRange(0, e.target.value.length); } catch (er) { e.target.select(); } }}
              onClick={function(e) { try { e.target.setSelectionRange(0, e.target.value.length); } catch (er) { e.target.select(); } }}
              style={{ width: '100%', boxSizing: 'border-box', fontFamily: "'DM Mono',monospace", fontSize: 16, padding: '8px', borderRadius: 6, border: '1px solid var(--dim)', background: 'var(--bg)', color: 'var(--text)' }} />
            <button onClick={function() { setManual(null); }} style={{ marginTop: 6, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', padding: 4 }}>Done</button>
          </div>
        )}
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>
          {keyError ? keyError + ' — sign in as the room owner to load it.' : 'Paste the whole key, including ?key=. Treat it like a password; rotate it in FANOUT if it leaks.'}
        </div>
      </div>

      {/* Quality presets */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginBottom: 8 }}>QUALITY PRESET</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {QUALITY_PRESETS.map(function(pr) {
            var active = selectedPreset === pr.id;
            return (
              <button
                key={pr.id}
                onClick={function() { setSelectedPreset(pr.id); }}
                style={{ flex: 1, padding: '6px 0', background: active ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (active ? 'color-mix(in srgb,var(--gold) 33%,transparent)' : 'var(--dim)'), borderRadius: 6, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                {pr.label}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px' }}>
          {[
            ['Resolution', preset.res],
            ['FPS',        String(preset.fps)],
            ['Bitrate',    preset.bitrate],
            ['Encoder',    preset.encoder],
            ['Keyframe',   '2 s'],
          ].map(function(row) {
            return (
              <div key={row[0]}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{row[0]}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)' }}>{row[1]}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Setup guide tabs */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ display: 'flex', borderBottom: '1px solid var(--dim)' }}>
          {SETUP_TABS.map(function(t) {
            var active = activeSetup === t.id;
            return (
              <button
                key={t.id}
                onClick={function() { setActiveSetup(t.id); }}
                style={{ flex: 1, padding: '8px 0', background: active ? 'rgba(128,0,32,.25)' : 'transparent', border: 'none', borderBottom: active ? '2px solid var(--gold)' : '2px solid transparent', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
                {t.label}
              </button>
            );
          })}
        </div>
        <div style={{ padding: '12px' }}>
          {steps.map(function(step, i) {
            return (
              <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8 }}>
                <div style={{ width: 20, height: 20, borderRadius: '50%', background: 'rgba(128,0,32,.4)', border: '1px solid color-mix(in srgb,var(--gold) 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold)', flexShrink: 0 }}>
                  {i + 1}
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', lineHeight: 1.5, flex: 1, wordBreak: 'break-all' }}>
                  {step}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* When OBS can't connect over RTMP */}
      <details data-testid="obs-trouble" style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
        <summary style={{ cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
          OBS says “Failed to connect”?
        </summary>
        <ol style={{ margin: '8px 0 0', paddingLeft: 20, fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
          <li>Check the Stream Key is the <b style={{ color: 'var(--text)' }}>whole</b> key, including <code>?key=</code>. Copy it again with the button above.</li>
          <li>Some networks (and the server’s firewall) block the RTMP port, 1935. Server owner: open TCP 1935 in the hosting firewall (hPanel → VPS → Firewall).</li>
          <li><b style={{ color: 'var(--text)' }}>Easiest: use WHIP instead.</b> It goes over the normal web port, so firewalls don’t block it. Needs OBS 30 or newer: Settings → Stream → Service: <b style={{ color: 'var(--text)' }}>WHIP</b>, then paste the Server and Bearer Token below.</li>
        </ol>
        {roomId
          ? <div style={{ marginTop: 10 }}><ObsWhipCard roomId={roomId} addToast={addToast} /></div>
          : <div style={{ marginTop: 8, fontSize: 13, color: 'var(--muted)' }}>Open your room first to get the WHIP address.</div>}
      </details>

    </div>
  );
}
