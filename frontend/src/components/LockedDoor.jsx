import React, { useEffect, useState } from 'react';
import { inviteFromUrl } from '../roomInvite.js';

// Shown instead of the room when it is invite-only and this person isn't on
// the list. They can knock (the host and co-hosts see it and let them in),
// paste an invite link, or go and find another room.
var GOLD = 'var(--gold-ink)';

function Door({ knocking, open }) {
  return (
    <svg viewBox="0 0 120 150" width="120" height="150" aria-hidden="true"
      style={{ display: 'block', margin: '0 auto', animation: knocking ? 'swDoorKnock .45s ease-in-out 2' : 'none' }}>
      <rect x="10" y="8" width="100" height="140" rx="6" fill="rgba(var(--ink-rgb),.08)" />
      <g style={{ transformOrigin: '20px 78px', transform: open ? 'perspective(300px) rotateY(-55deg)' : 'none', transition: 'transform .6s ease' }}>
        <rect x="20" y="16" width="80" height="132" rx="4" fill="var(--gold, #C9A227)" opacity=".9" />
        <rect x="30" y="28" width="60" height="44" rx="3" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="2" />
        <rect x="30" y="84" width="60" height="52" rx="3" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="2" />
        <circle cx="86" cy="80" r="4.5" fill="rgba(0,0,0,.45)" />
        {!open && <g transform="translate(60 50)"><rect x="-9" y="-2" width="18" height="15" rx="3" fill="rgba(0,0,0,.55)" />
          <path d="M-5 -2 v-5 a5 5 0 0 1 10 0 v5" fill="none" stroke="rgba(0,0,0,.55)" strokeWidth="2.5" /></g>}
      </g>
    </svg>
  );
}

export default function LockedDoor({ socket, canKnock, onIn, onFindRooms }) {
  var [stage, setStage] = useState('door'); // door | waiting | notnow | in
  var [problem, setProblem] = useState('');
  var [knocking, setKnocking] = useState(false);
  var [pasteOpen, setPasteOpen] = useState(false);
  var [paste, setPaste] = useState('');

  useEffect(function() {
    if (!socket) return undefined;
    var onResult = function(d) {
      if (!d) return;
      if (d.allow) { setStage('in'); setTimeout(function() { if (onIn) onIn(); }, 700); }
      else setStage('notnow');
    };
    socket.on('room-knock-result', onResult);
    return function() { socket.off('room-knock-result', onResult); };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  // A knock is forgotten after 10 minutes on the server: offer to knock again.
  useEffect(function() {
    if (stage !== 'waiting') return undefined;
    var t = setTimeout(function() { setStage('notnow'); setProblem('No answer yet. The host may be busy: knock again.'); }, 9.5 * 60 * 1000);
    return function() { clearTimeout(t); };
  }, [stage]);

  var knock = function() {
    if (!socket) return;
    setProblem(''); setKnocking(true); setTimeout(function() { setKnocking(false); }, 950);
    var name = ''; try { name = localStorage.getItem('sw_username') || ''; } catch (e) { name = ''; }
    socket.emit('room-knock', { name: name }, function(r) {
      if (r && r.ok) { setStage('waiting'); return; }
      if (r && r.open) { if (onIn) onIn(); return; }
      setProblem((r && r.error) || 'Could not knock right now. Try again.');
    });
  };

  var usePaste = function() {
    var key = inviteFromUrl(paste.indexOf('?') >= 0 ? paste.slice(paste.indexOf('?')) : '?invite=' + paste.trim());
    if (!key) { setProblem('That doesn\u2019t look like an invite link. Ask the host to send it again.'); return; }
    var u = new URL(window.location.href);
    u.searchParams.set('invite', key);
    window.location.href = u.pathname + u.search;
  };

  var title = stage === 'waiting' ? 'You knocked' : stage === 'notnow' ? 'Not right now' : stage === 'in' ? 'Come in!' : 'This room is invite-only';
  var line = stage === 'waiting' ? 'The host can see you\u2019re waiting. This page lets you in as soon as they say yes.'
    : stage === 'notnow' ? 'The host isn\u2019t letting new people in right now. You can knock again later.'
    : stage === 'in' ? 'The host let you in. Joining\u2026'
    : 'The host locked the door. Knock to ask them to let you in, or use an invite link they sent you.';

  var btn = { width: '100%', padding: 13, border: 'none', borderRadius: 10, fontSize: 16, fontWeight: 700, cursor: 'pointer' };
  return (
    <div data-testid="locked-door" style={{ flex: 1, minHeight: '70dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <style>{'@keyframes swDoorKnock{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}'}</style>
      <div style={{ width: '100%', maxWidth: 360, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Door knocking={knocking} open={stage === 'in'} />
        <h2 data-testid="locked-door-title" style={{ margin: 0, fontSize: 22, color: 'var(--text)' }}>{title}</h2>
        <div style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--muted)' }}>{line}</div>
        {stage === 'waiting' && (
          <div aria-live="polite" style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
            {[0, 1, 2].map(function(i) { return <span key={i} style={{ width: 8, height: 8, borderRadius: 4, background: GOLD, opacity: .7, animation: 'speakBar .6s ease-in-out ' + (i * .2) + 's infinite alternate' }} />; })}
          </div>
        )}
        {(stage === 'door' || stage === 'notnow') && canKnock && (
          <button type="button" data-testid="locked-door-knock" onClick={knock} style={Object.assign({}, btn, { background: 'var(--gold, #C9A227)', color: '#1a1408' })}>
            ✊ {stage === 'notnow' ? 'Knock again' : 'Knock'}
          </button>
        )}
        {stage !== 'in' && !pasteOpen && (
          <button type="button" data-testid="locked-door-have-link" onClick={function() { setPasteOpen(true); }}
            style={Object.assign({}, btn, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.18)' })}>
            I have an invite link
          </button>
        )}
        {pasteOpen && stage !== 'in' && (
          <div style={{ display: 'flex', gap: 8 }}>
            <input data-testid="locked-door-paste" value={paste} onChange={function(e) { setPaste(e.target.value); }} placeholder="Paste the invite link"
              aria-label="Invite link" style={{ flex: 1, minWidth: 0, padding: '12px 10px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'var(--bg)', color: 'var(--text)', fontSize: 15 }} />
            <button type="button" onClick={usePaste} disabled={!paste.trim()} style={Object.assign({}, btn, { width: 'auto', padding: '12px 16px', background: 'var(--text)', color: 'var(--bg)' })}>Go</button>
          </div>
        )}
        {problem ? <div data-testid="locked-door-problem" role="alert" style={{ color: '#C2334D', fontSize: 14 }}>{problem}</div> : null}
        {stage !== 'in' && onFindRooms && (
          <button type="button" onClick={onFindRooms} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 14, textDecoration: 'underline', cursor: 'pointer' }}>
            Find another live room
          </button>
        )}
      </div>
    </div>
  );
}
