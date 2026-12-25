import ObsWhipCard from './ObsWhipCard.jsx';
import { ReplayRecordCard } from './ReplaySale.jsx';
import IsoRecordCard from './IsoRecordCard.jsx';
import LendChannelsCard from './LendChannelsCard.jsx';
import AiKeysCard from './AiKeysCard.jsx';
import React, { useState, useEffect, useRef } from 'react';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

// Guest Destinations (Phase 3): every panelist can carry the show to their
// own YouTube / Twitch / TikTok / Facebook / Kick / Rumble / custom RTMP.
// Keys go to the server once (optionally saved to the encrypted vault) and
// are never sent back: this sheet only ever sees labels and statuses.

var GOLD = 'var(--gold)';
var BG = 'var(--bg)';
var SURF = 'var(--surf)';
var CARD2 = 'var(--card)';
var BORDER = 'rgba(var(--gold-rgb),.22)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';
var RED = '#FF1A3C';
var GREEN = '#2ECC71';
var TEAL = '#00C3FF';

var PLATFORMS = [
  { id: 'youtube',  label: 'YouTube',  icon: '▶️', hint: 'YouTube Studio → Go live → Stream key' },
  { id: 'twitch',   label: 'Twitch',   icon: '🟣', hint: 'Creator Dashboard → Settings → Stream → Primary stream key' },
  { id: 'tiktok',   label: 'TikTok',   icon: '🎵', hint: 'LIVE Studio / LIVE Center → Server URL + Stream key' },
  { id: 'facebook', label: 'Facebook', icon: '📘', hint: 'Live Producer → Streaming software → Stream key' },
  { id: 'kick',     label: 'Kick',     icon: '🟢', hint: 'Dashboard → Settings → Stream URL & key' },
  { id: 'rumble',   label: 'Rumble',   icon: '🔴', hint: 'Go Live → RTMP stream key' },
  { id: 'custom',   label: 'Custom',   icon: '⚙️', hint: 'Any rtmp:// or rtmps:// server' }
];

var ERRORS = {
  'not-live': 'The show is not live yet.',
  'not-on-stage': 'Join the stage to co-stream.',
  'sign-in-required': 'Sign in to co-stream.',
  'disabled-by-host': 'The host has turned co-streaming off.',
  'no-program-feed': 'The program feed is starting — try again in a few seconds.',
  'guest-limit': 'You can push to up to 3 channels at once.',
  'room-limit': 'This room is at its co-stream limit.',
  'already-streaming': 'Already streaming to that channel.',
  'bad-key': 'That stream key does not look right.',
  'bad-url': 'Use a public rtmp:// or rtmps:// server URL.',
  'unknown-platform': 'Pick a platform.',
  'no-saved-key': 'No saved key for that platform.',
  'rate': 'One moment — try again in a few seconds.',
  'timeout': 'The server did not answer. Try again.'
};

var STATUS = {
  starting:   { label: 'CONNECTING', color: 'var(--gold-ink)' },
  live:       { label: 'LIVE',       color: RED },
  restarting: { label: 'RECONNECTING', color: TEAL },
  failed:     { label: 'FAILED',     color: MUTED },
  ended:      { label: 'ENDED',      color: MUTED }
};

var platformOf = function(id) {
  for (var i = 0; i < PLATFORMS.length; i++) if (PLATFORMS[i].id === id) return PLATFORMS[i];
  return PLATFORMS[PLATFORMS.length - 1];
};

var since = function(ts) {
  if (!ts) return '';
  var s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  var m = Math.floor(s / 60);
  var h = Math.floor(m / 60);
  return h ? h + 'h ' + (m % 60) + 'm' : m ? m + 'm ' + (s % 60) + 's' : s + 's';
};

var StatusChip = function(props) {
  var st = STATUS[props.status] || STATUS.ended;
  return (
    <span data-testid={'costream-status-' + props.status} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'DM Mono',monospace", fontSize: 10, fontWeight: 700, letterSpacing: .6, color: st.color, border: '1px solid ' + st.color, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>
      {props.status === 'live' && <span style={{ width: 6, height: 6, borderRadius: '50%', background: RED, animation: 'livePulse 1.2s infinite' }} />}
      {st.label}
    </span>
  );
};

// Per-row seal: the stream key never comes back to the browser. "Vault" = kept
// encrypted for next time; "This show" = held in server memory for this show only.
export function SealBadge(props) {
  var v = !!props.sealed;
  var tip = v ? 'Key sealed in your encrypted vault. Never shown, never logged.' : 'Key held in server memory for this show only. Never shown, never logged.';
  return (
    <span data-testid="costream-seal" data-sealed={v ? 'vault' : 'show'} title={tip} aria-label={tip}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 999, whiteSpace: 'nowrap', fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700, letterSpacing: .4,
        color: v ? '#2E8B57' : 'var(--muted)', background: v ? 'rgba(46,139,87,.12)' : 'rgba(var(--ink-rgb),.06)', border: '1px solid ' + (v ? 'rgba(46,139,87,.4)' : 'rgba(var(--ink-rgb),.15)') }}>
      🔒 {v ? 'VAULT' : 'THIS SHOW'}
    </span>
  );
}

export default function CoStreamSheet(props) {
  var socket = props.socket;
  var isHost = !!props.isHost;
  var myUserId = props.userId;
  var addToast = props.addToast || function() {};

  var [info, setInfo] = useState(null);           // costream:list answer
  var [mine, setMine] = useState([]);
  var [room, setRoom] = useState([]);             // host: everyone's sessions
  var [platform, setPlatform] = useState('youtube');
  var [key, setKey] = useState('');
  var [url, setUrl] = useState('');
  var [remember, setRemember] = useState(true);
  var [useSaved, setUseSaved] = useState(false);
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState('');
  var [check, setCheck] = useState(null);         // { state: 'checking'|'ok'|'warn'|'bad', text }
  var [, setTick] = useState(0);
  var keyRef = useRef(null);

  var refresh = function() {
    if (!socket) return;
    socket.timeout(5000).emit('costream:list', {}, function(err, res) {
      if (err || !res || !res.ok) return;
      setInfo(res);
      var all = res.sessions || [];
      setMine(all.filter(function(s) { return s.userId === myUserId; }));
      if (isHost) setRoom(all);
    });
  };

  useEffect(function() {
    if (!socket) return undefined;
    refresh();
    var onMine = function(d) { if (d && d.sessions) setMine(d.sessions); };
    var onRoom = function(d) { if (d && d.sessions) setRoom(d.sessions); };
    var onFeed = function() { refresh(); };
    socket.on('costream:update', onMine);
    socket.on('costream:room', onRoom);
    socket.on('program-feed', onFeed);
    var poll = setInterval(refresh, 10000);
    var clock = setInterval(function() { setTick(function(t) { return t + 1; }); }, 1000);
    return function() {
      socket.off('costream:update', onMine);
      socket.off('costream:room', onRoom);
      socket.off('program-feed', onFeed);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  var saved = (info && info.saved) || [];
  var hasSaved = saved.indexOf(platform) !== -1;
  useEffect(function() { setUseSaved(hasSaved); setError(''); setCheck(null); }, [platform, hasSaved]);

  var allowed = props.allowed !== false && !(info && info.allowed === false);
  var activeMine = mine.filter(function(s) { return s.status !== 'ended' && s.status !== 'failed'; });
  var perGuest = info && info.limits ? info.limits.perGuest : 3;

  var start = function() {
    if (busy || !socket) return;
    setError('');
    var d = { platform: platform, remember: remember && !useSaved, useSaved: useSaved };
    if (!useSaved) {
      d.streamKey = key.trim();
      if (platform === 'custom') d.rtmpUrl = url.trim();
      if (d.streamKey.length < 4) { setError(ERRORS['bad-key']); if (keyRef.current) keyRef.current.focus(); return; }
    }
    setBusy(true);
    socket.timeout(15000).emit('costream:start', { destinations: [d] }, function(err, res) {
      setBusy(false);
      if (err) { setError(ERRORS.timeout); return; }
      if (!res || !res.ok) { setError(ERRORS[res && res.error] || 'Could not start (' + ((res && res.error) || 'error') + ')'); return; }
      setKey('');
      setUrl('');
      addToast('Co-streaming to ' + platformOf(platform).label, 'success');
      refresh();
    });
  };

  // Pre-flight: key shape, server URL, and that the platform's server answers.
  // Nothing is broadcast, so it can't post a surprise "live" on the channel.
  var runCheck = function() {
    if (!socket || (check && check.state === 'checking')) return;
    setError('');
    var d = { platform: platform, useSaved: useSaved };
    if (!useSaved) {
      d.streamKey = key.trim();
      if (platform === 'custom') d.rtmpUrl = url.trim();
      if (d.streamKey.length < 4) { setError(ERRORS['bad-key']); if (keyRef.current) keyRef.current.focus(); return; }
    }
    setCheck({ state: 'checking', text: 'Checking…' });
    socket.timeout(10000).emit('costream:check', d, function(err, res) {
      if (err) { setCheck({ state: 'bad', text: ERRORS.timeout }); return; }
      if (!res || !res.ok) { setCheck({ state: 'bad', text: ERRORS[res && res.error] || 'Could not check that channel.' }); return; }
      if (!res.reachable) { setCheck({ state: 'warn', text: platformOf(platform).label + "'s server didn't answer. Check the server URL, or try again in a minute." }); return; }
      setCheck({ state: 'ok', text: 'Ready: key looks right and ' + platformOf(platform).label + ' answered' + (res.ms ? ' in ' + res.ms + ' ms' : '') + '. The key itself is confirmed when you go live.' });
    });
  };

  var stop = function(s, asHost) {
    if (!socket) return;
    var payload = { id: s.id };
    if (asHost && s.userId !== myUserId) payload.userId = s.userId;
    socket.timeout(5000).emit('costream:stop', payload, function() { refresh(); });
  };

  var forget = function(p) {
    if (!socket) return;
    socket.timeout(5000).emit('costream:forget', { platform: p }, function(err, res) {
      if (!err && res && res.ok) { addToast('Saved key removed', 'info'); refresh(); }
    });
  };

  var input = { width: '100%', boxSizing: 'border-box', minHeight: 44, background: BG, border: '1px solid ' + BORDER, borderRadius: 8, color: TEXT, padding: '0 12px', fontFamily: "'DM Mono',monospace", fontSize: 13, outline: 'none' };
  var bigBtn = { minHeight: 48, width: '100%', background: GOLD, border: 'none', borderRadius: 10, color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.2, cursor: 'pointer' };
  var copyIngest = function(u) {
    try { navigator.clipboard.writeText(u).then(function() { addToast('Ingest URL copied (no key)', 'success'); }, function() { addToast('Could not copy', 'error'); }); }
    catch (e) { addToast('Could not copy', 'error'); }
  };
  var smallBtn = { minHeight: 36, minWidth: 44, padding: '0 10px', background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 8, color: RED, fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700, cursor: 'pointer' };

  var feedLine = (function() {
    if (!info) return { text: 'Checking the program feed…', color: MUTED };
    if (!info.live) return { text: 'Co-streaming opens when the show goes live.', color: MUTED };
    if (!info.programFeed) return { text: 'Program feed starting…', color: 'var(--gold-ink)' };
    if (info.programSource === 'program') return { text: 'Sending the full stage — every guest, graphics and mixed audio.', color: GREEN };
    if (info.programSource === 'encoder') return { text: "Sending the host's broadcast software feed (OBS) — exactly what the host's viewers see.", color: GREEN };
    return { text: "Sending the host's camera (full-stage mix not running).", color: 'var(--gold-ink)' };
  })();

  var canStart = info && info.live && info.programFeed && allowed && activeMine.length < perGuest;

  var grouped = {};
  room.forEach(function(s) {
    if (String(s.userId).indexOf('loan:') === 0) return; // lent channels are listed under SHOW CHANNELS
    if (!grouped[s.userId]) grouped[s.userId] = { name: s.username || 'Guest', list: [], since: 0 };
    grouped[s.userId].list.push(s);
    // Sending since: the earliest channel that is on air right now.
    if (s.status === 'live' && s.liveAt && (!grouped[s.userId].since || s.liveAt < grouped[s.userId].since)) grouped[s.userId].since = s.liveAt;
  });


  return (
    <div role="dialog" aria-modal="true" aria-label="My channels" onClick={props.onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div data-testid="costream-sheet" onClick={function(e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto', background: SURF, borderTop: '1px solid ' + BORDER, borderRadius: '16px 16px 0 0', padding: '16px 16px calc(env(safe-area-inset-bottom, 0px) + 18px)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>📡 MY CHANNELS</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: MUTED }}>Bring this show to your own audience — at the same time.</div>
          </div>
          <button aria-label="Close" onClick={props.onClose} style={{ background: 'none', border: 'none', color: MUTED, fontSize: 22, cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>

        <div data-testid="costream-feed" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: feedLine.color, background: CARD2, border: '1px solid ' + BORDER, borderRadius: 8, padding: '8px 10px' }}>{feedLine.text}</div>

        {!allowed && (
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, color: 'var(--gold-ink)' }}>The host has turned co-streaming off for this show.</div>
        )}

        {/* My live destinations */}
        {mine.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {mine.map(function(s) {
              var p = platformOf(s.platform);
              return (
                <div key={s.id} data-testid="costream-mine" style={{ display: 'flex', alignItems: 'center', gap: 10, background: CARD2, border: '1px solid ' + BORDER, borderRadius: 10, padding: '8px 10px' }}>
                  <span style={{ fontSize: 20 }}>{p.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>
                      {s.status === 'live' ? 'on air ' + since(s.liveAt) : s.status === 'restarting' ? 'retry ' + s.restarts + '/5' : s.status === 'failed' ? (s.lastError || 'could not connect') : 'connecting…'}
                    </div>
                  </div>
                  <SealBadge sealed={s.sealed} />
                  <StatusChip status={s.status} />
                  {s.ingest && <button data-testid="costream-copy-ingest" title={'Copy the server address (not your key): ' + s.ingest} aria-label="Copy ingest URL"
                    style={Object.assign({}, smallBtn, { background: 'transparent', border: '1px solid ' + BORDER, color: TEXT })}
                    onClick={function() { copyIngest(s.ingest); }}>⧉ URL</button>}
                  <button data-testid="costream-stop" style={smallBtn} onClick={function() { stop(s, false); }}>{s.status === 'failed' ? 'CLEAR' : 'STOP'}</button>
                </div>
              );
            })}
          </div>
        )}

        {/* Add a destination */}
        {allowed && activeMine.length < perGuest && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {PLATFORMS.map(function(p) {
                var on = platform === p.id;
                return (
                  <button key={p.id} data-testid={'costream-platform-' + p.id} onClick={function() { setPlatform(p.id); }} aria-pressed={on}
                    style={{ minHeight: 40, padding: '0 12px', borderRadius: 999, cursor: 'pointer', background: on ? 'rgba(var(--gold-rgb),.18)' : 'transparent', border: '1px solid ' + (on ? GOLD : BORDER), color: on ? GOLD : TEXT, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15 }}>
                    {p.icon} {p.label}{saved.indexOf(p.id) !== -1 ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>{platformOf(platform).hint}</div>

            {hasSaved && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, color: TEXT, minHeight: 36 }}>
                <input type="checkbox" checked={useSaved} onChange={function(e) { setUseSaved(e.target.checked); }} />
                Use my saved {platformOf(platform).label} key
                <button onClick={function() { forget(platform); }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: MUTED, textDecoration: 'underline', cursor: 'pointer', fontSize: 12, minHeight: 36 }}>forget</button>
              </label>
            )}

            {!useSaved && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {platform === 'custom' && (
                  <input data-testid="costream-url" style={input} type="url" inputMode="url" autoComplete="off" spellCheck={false}
                    placeholder="rtmp://ingest.example.com/live" value={url} onChange={function(e) { setUrl(e.target.value); setCheck(null); }} />
                )}
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input data-testid="costream-key" ref={keyRef} style={Object.assign({}, input, { flex: 1, minWidth: 0 })} type="password" autoComplete="off" spellCheck={false}
                  placeholder="Stream key" value={key} onChange={function(e) { setKey(cleanKey(e.target.value)); setCheck(null); }}
                  onKeyDown={function(e) { if (e.key === 'Enter') start(); }} />
                <PasteKeyButton inputRef={keyRef} testid="costream-paste" onPaste={function(v) { setKey(v); setCheck(null); }} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: MUTED, minHeight: 32 }}>
                  <input type="checkbox" checked={remember} onChange={function(e) { setRemember(e.target.checked); }} />
                  Remember this key (encrypted) for next time
                </label>
              </div>
            )}

            {error && <div data-testid="costream-error" role="alert" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: RED }}>{error}</div>}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" data-testid="costream-check" onClick={runCheck} disabled={!!check && check.state === 'checking'}
                style={{ minHeight: 40, padding: '0 14px', background: 'transparent', border: '1px solid ' + BORDER, borderRadius: 8, color: TEXT, fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                {check && check.state === 'checking' ? 'Checking…' : 'Check channel'}
              </button>
              {check && check.state !== 'checking' && (
                <div data-testid={'costream-check-' + check.state} role="status" style={{ flex: '1 1 200px', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 12, lineHeight: 1.4, color: check.state === 'ok' ? GREEN : check.state === 'warn' ? 'var(--gold-ink)' : RED }}>
                  {check.state === 'ok' ? '✓ ' : check.state === 'warn' ? '! ' : '✗ '}{check.text}
                </div>
              )}
            </div>

            <button data-testid="costream-start" onClick={start} disabled={!canStart || busy}
              style={Object.assign({}, bigBtn, (!canStart || busy) ? { opacity: .45, cursor: 'not-allowed' } : null)}>
              {busy ? 'CONNECTING…' : '📡 GO LIVE ON ' + platformOf(platform).label.toUpperCase()}
            </button>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, lineHeight: 1.5 }}>
              Your key is sent once over TLS and never shown again. Up to {perGuest} channels at a time. Streams stop automatically when you leave the stage or the show ends.
            </div>
          </div>
        )}

        {/* Host overview */}
        {isHost && (
          <div style={{ borderTop: '1px solid ' + BORDER, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>GUEST CO-STREAMS · {room.filter(function(s) { return s.status !== 'failed' && s.status !== 'ended'; }).length}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>Panelists pushing this show to their own channels</div>
              </div>
              <button data-testid="costream-allow-toggle" onClick={function() { if (props.onToggleAllowed) props.onToggleAllowed(!allowed); }} aria-pressed={allowed}
                style={{ minHeight: 40, padding: '0 12px', borderRadius: 999, cursor: 'pointer', background: allowed ? 'rgba(46,204,113,.15)' : 'transparent', border: '1px solid ' + (allowed ? GREEN : BORDER), color: allowed ? GREEN : MUTED, fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700 }}>
                {allowed ? 'ALLOWED' : 'OFF'}
              </button>
            </div>
            {Object.keys(grouped).length === 0 && (
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: MUTED }}>No one is co-streaming yet. Guests on stage can tap 📡 to go live on their channels.</div>
            )}
            {Object.keys(grouped).map(function(uid) {
              var g = grouped[uid];
              return (
                <div key={uid} data-testid="costream-host-row" style={{ background: CARD2, border: '1px solid ' + BORDER, borderRadius: 10, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ flex: 1, minWidth: 0, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}{uid === myUserId ? ' (you)' : ''}</span>
                    {g.since ? (
                      <span data-testid="costream-sending-since" title={'Sending since ' + new Date(g.since).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                        style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: '#2E8B57', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        ● sending {since(g.since)}
                      </span>
                    ) : null}
                  </div>
                  {g.list.map(function(s) {
                    return (
                      <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 16 }}>{platformOf(s.platform).icon}</span>
                        <span style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 11, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}{s.status === 'live' ? ' · ' + since(s.liveAt) : ''}</span>
                        <SealBadge sealed={s.sealed} />
                        <StatusChip status={s.status} />
                        {s.status !== 'failed' && <button data-testid="costream-host-stop" style={smallBtn} onClick={function() { stop(s, true); }}>STOP</button>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {isHost && <LendChannelsCard socket={socket} addToast={addToast} allowed={allowed} />}
        {isHost && <AiKeysCard socket={socket} addToast={addToast} />}

        {isHost && props.roomId && <ObsWhipCard roomId={props.roomId} addToast={addToast} />}
        {isHost && props.roomId && <IsoRecordCard socket={socket} roomId={props.roomId} addToast={addToast} recording={props.isoRecording} />}
        {isHost && props.roomId && <ReplayRecordCard socket={socket} addToast={addToast} state={props.replayRecording} />}
      </div>
    </div>
  );
}
