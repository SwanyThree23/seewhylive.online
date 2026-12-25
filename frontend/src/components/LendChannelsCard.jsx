import React, { useState, useEffect, useRef } from 'react';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

// Channel lending (server/lib/channelLend.js), for the host, co-hosts and
// room/panel admins: put your own channel in the show's combined channel list.
// The show then also goes out on it while it's live, even if you leave.
// Your key stays sealed in your own vault: the rest of the crew sees your
// name, the platform and a status, never the key or the server. You can take
// it back at any time; any crew member can remove it from the show.

var PLATFORMS = [
  { id: 'youtube', label: 'YouTube', icon: '▶️' }, { id: 'twitch', label: 'Twitch', icon: '🟣' },
  { id: 'tiktok', label: 'TikTok', icon: '🎵' }, { id: 'facebook', label: 'Facebook', icon: '📘' },
  { id: 'kick', label: 'Kick', icon: '🟢' }, { id: 'rumble', label: 'Rumble', icon: '🔴' }, { id: 'custom', label: 'Custom', icon: '⚙️' }
];
var pf = function(id) { return PLATFORMS.filter(function(p) { return p.id === id; })[0] || PLATFORMS[6]; };
var ERR = {
  'crew-only': 'Only the host, co-hosts and room admins can lend channels.',
  'disabled-by-host': 'Co-streaming is turned off for this show.',
  'no-saved-key': 'Add the key once below; it is sealed in your vault.',
  'bad-key': "That stream key doesn't look right.",
  'bad-url': 'Use a public rtmp:// or rtmps:// server URL.',
  'lender-limit': 'You can lend up to 3 channels to a show.',
  'room-limit': 'This show already has the most channels it can send to.',
  'already-streaming': "You're already sending that channel from the stage.",
  'rate': 'One moment, then try again.',
  'vault': "Couldn't seal the key. Try again."
};
var STATE = function(l) {
  if (l.status === 'approved') {
    var s = l.sending && l.sending.status;
    if (s === 'live') return { t: 'ON AIR', c: '#FF1A3C' };
    if (s === 'restarting') return { t: 'RECONNECTING', c: '#00C3FF' };
    if (s === 'starting') return { t: 'CONNECTING', c: 'var(--gold-ink)' };
    return { t: 'READY · STARTS WHEN LIVE', c: 'var(--muted)' };
  }
  return { t: ({ failed: 'NOT SENDING', revoked: 'TAKEN BACK', declined: 'REMOVED', ended: 'ENDED' })[l.status] || l.status.toUpperCase(), c: 'var(--muted)' };
};

export default function LendChannelsCard(props) {
  var socket = props.socket;
  var addToast = props.addToast || function() {};
  var [info, setInfo] = useState(null);
  var [loans, setLoans] = useState([]);
  var [platform, setPlatform] = useState('youtube');
  var [key, setKey] = useState('');
  var [url, setUrl] = useState('');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState('');
  var keyRef = useRef(null);

  var refresh = function() {
    if (!socket) return;
    socket.timeout(5000).emit('lend:list', {}, function(err, res) {
      if (err || !res || !res.ok) return;
      setInfo(res); setLoans(res.loans || []);
    });
  };
  useEffect(function() {
    if (!socket) return undefined;
    refresh();
    var on = function(d) { if (d && d.loans) setLoans(d.loans); };
    socket.on('lend:room', on);
    var t = setInterval(refresh, 15000);
    return function() { socket.off('lend:room', on); clearInterval(t); };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  var saved = (info && info.saved) || [];
  var hasSaved = saved.indexOf(platform) !== -1;
  var open = loans.filter(function(l) { return l.status === 'approved'; });
  var myOpen = open.filter(function(l) { return l.mine; });

  var lend = function() {
    if (busy || !socket) return;
    setError('');
    var d = { platform: platform, useSaved: hasSaved && !key };
    if (!d.useSaved) {
      d.streamKey = key.trim();
      if (platform === 'custom') d.rtmpUrl = url.trim();
      if (d.streamKey.length < 4) { setError(ERR['bad-key']); if (keyRef.current) keyRef.current.focus(); return; }
    }
    setBusy(true);
    socket.timeout(15000).emit('lend:offer', d, function(err, res) {
      setBusy(false);
      if (err) { setError("The server didn't answer. Try again."); return; }
      if (!res || !res.ok) { setError(ERR[res && res.error] || "Couldn't lend that channel."); return; }
      setKey(''); setUrl('');
      addToast(pf(platform).label + ' added to the show’s channels', 'success');
      refresh();
    });
  };
  var end = function(l) {
    if (!socket) return;
    socket.timeout(5000).emit('lend:end', { id: l.id }, function(err, res) {
      if (!err && res && res.ok) { addToast(l.mine ? 'Channel taken back' : 'Channel removed from this show', 'info'); refresh(); }
    });
  };

  var box = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 10, padding: '8px 10px' };
  var input = { width: '100%', boxSizing: 'border-box', minHeight: 44, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 8, color: 'var(--text)', padding: '0 12px', fontFamily: "'DM Mono',monospace", fontSize: 13 };
  var small = { minHeight: 36, padding: '0 10px', background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 8, color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700, cursor: 'pointer' };

  return (
    <div data-testid="lend-card" style={{ borderTop: '1px solid rgba(var(--gold-rgb),.22)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>🤝 SHOW CHANNELS · {open.length}</div>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
          Hosts, co-hosts and admins can each lend their own channels to this show. It goes out on all of them while it's live, even if you leave.
          Keys stay sealed in each person's vault. Nobody sees anyone else's key, server or account.
        </div>
      </div>

      {loans.length === 0 && <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: 'var(--muted)' }}>No channels lent yet.</div>}
      {loans.map(function(l) {
        var st = STATE(l);
        return (
          <div key={l.id} data-testid="lend-row" data-mine={l.mine ? '1' : '0'} data-status={l.status} style={Object.assign({}, box, { display: 'flex', alignItems: 'center', gap: 8 })}>
            <span style={{ fontSize: 18 }}>{pf(l.platform).icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {l.mine ? 'Your ' : l.lenderName + '’s '}{pf(l.platform).label}
              </div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: st.c }}>{st.t}{l.note && l.status !== 'approved' ? ' · ' + l.note : ''}</div>
            </div>
            <span title="Key sealed in the owner's vault. Never shown, never logged." style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#2E8B57' }}>🔒</span>
            {l.status === 'approved' && <button data-testid="lend-end" style={small} onClick={function() { end(l); }}>{l.mine ? 'TAKE BACK' : 'REMOVE'}</button>}
          </div>
        );
      })}

      {props.allowed !== false && myOpen.length < ((info && info.limits && info.limits.perLender) || 3) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PLATFORMS.map(function(p) {
              var on = platform === p.id;
              return (
                <button key={p.id} data-testid={'lend-platform-' + p.id} aria-pressed={on} onClick={function() { setPlatform(p.id); setError(''); }}
                  style={{ minHeight: 36, padding: '0 10px', borderRadius: 999, cursor: 'pointer', background: on ? 'rgba(var(--gold-rgb),.18)' : 'transparent', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.22)'), color: 'var(--text)', fontSize: 13 }}>
                  {p.icon} {p.label}{saved.indexOf(p.id) !== -1 ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
          {hasSaved
            ? <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)' }}>Uses your saved {pf(platform).label} key (sealed). Paste a new one below only to replace it.</div>
            : <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)' }}>Paste your key once. It's sealed in your vault for next time.</div>}
          {platform === 'custom' && !hasSaved && (
            <input data-testid="lend-url" style={input} type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="rtmp://ingest.example.com/live" value={url} onChange={function(e) { setUrl(e.target.value); }} />
          )}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input data-testid="lend-key" ref={keyRef} style={Object.assign({}, input, { flex: 1, minWidth: 0 })} type="password" autoComplete="off" spellCheck={false}
              placeholder={hasSaved ? 'Saved key will be used' : 'Stream key'} value={key} onChange={function(e) { setKey(cleanKey(e.target.value)); }} />
            <PasteKeyButton inputRef={keyRef} testid="lend-paste" onPaste={function(v) { setKey(v); }} />
          </div>
          {error && <div data-testid="lend-error" role="alert" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: '#FF1A3C' }}>{error}</div>}
          <button data-testid="lend-offer" onClick={lend} disabled={busy}
            style={{ minHeight: 44, background: 'transparent', border: '1px solid var(--gold)', borderRadius: 10, color: 'var(--gold-ink)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: 'pointer', opacity: busy ? .5 : 1 }}>
            {busy ? 'SEALING…' : '🤝 LEND MY ' + pf(platform).label.toUpperCase() + ' TO THIS SHOW'}
          </button>
        </div>
      )}
    </div>
  );
}
