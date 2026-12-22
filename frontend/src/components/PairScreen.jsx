import React, { useState, useRef, useEffect } from 'react';

// /?pair — TV / projector pairing. The host makes a 6-digit code on their phone
// (remote → BIG SCREEN → PAIR A TV); the TV claims it once and opens the stage
// view. No sign-in on the TV; works with a remote's number pad.

var GOLD = 'var(--gold)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';

var ERRORS = { invalid: 'That code is wrong or has expired.', used: 'That code was already used — make a new one.', rate: 'Too many tries. Wait a few minutes.', timeout: 'No answer from the server. Check the connection.' };

export default function PairScreen({ socket }) {
  var [code, setCode] = useState('');
  var [busy, setBusy] = useState(false);
  var [err, setErr] = useState('');
  var inputRef = useRef(null);

  useEffect(function() { if (inputRef.current) inputRef.current.focus(); }, []);

  var submit = function(e) {
    if (e) e.preventDefault();
    var c = code.replace(/\D/g, '');
    if (c.length !== 6 || busy || !socket) return;
    setBusy(true);
    setErr('');
    socket.timeout(8000).emit('display:pair-claim', { code: c }, function(timeoutErr, res) {
      setBusy(false);
      if (timeoutErr || !res || !res.ok) {
        setErr(ERRORS[timeoutErr ? 'timeout' : (res && res.error)] || 'Could not pair.');
        setCode('');
        return;
      }
      window.location.replace(window.location.origin + '/?view=' + encodeURIComponent(res.view || 'stage'));
    });
  };

  return (
    <div data-testid="pair-screen" style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, boxSizing: 'border-box' }}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, maxWidth: 640, width: '100%', textAlign: 'center' }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 'clamp(32px, 6vw, 64px)', color: 'var(--gold-ink)', letterSpacing: 2 }}>📺 PAIR THIS SCREEN</div>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 'clamp(16px, 2.4vw, 24px)', color: TEXT, lineHeight: 1.35 }}>
          On your phone: open the room remote → <b>BIG SCREEN</b> → <b>PAIR A TV</b>, then type the 6-digit code here.
        </div>
        <label htmlFor="pair-code" style={{ position: 'absolute', left: -9999 }}>Pairing code</label>
        <input
          id="pair-code"
          ref={inputRef}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          value={code}
          onChange={function(e) { setCode(e.target.value.replace(/[^\d ]/g, '')); setErr(''); }}
          placeholder="000 000"
          style={{ width: '100%', maxWidth: 420, textAlign: 'center', fontFamily: "'Bebas Neue',sans-serif", fontSize: 'clamp(48px, 9vw, 96px)', letterSpacing: 12, color: '#F3D27A', background: 'rgba(var(--surf-rgb),.9)', border: '2px solid ' + (err ? '#FF1A3C' : 'rgba(var(--gold-rgb),.4)'), borderRadius: 16, padding: '8px 16px', outline: 'none', boxSizing: 'border-box' }}
        />
        <button type="submit" disabled={busy || code.replace(/\D/g, '').length !== 6}
          style={{ minHeight: 56, padding: '0 36px', background: GOLD, color: 'var(--on-gold)', border: 'none', borderRadius: 12, fontFamily: "'Bebas Neue',sans-serif", fontSize: 26, letterSpacing: 1.5, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'PAIRING…' : 'SHOW THE STAGE'}
        </button>
        <div role="alert" style={{ minHeight: 24, fontFamily: "'DM Mono',monospace", fontSize: 14, color: err ? '#FF6B81' : MUTED }}>
          {err || 'Codes last 10 minutes and work once.'}
        </div>
      </form>
    </div>
  );
}
