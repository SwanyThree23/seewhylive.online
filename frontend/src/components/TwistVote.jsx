import React, { useEffect, useRef, useState } from 'react';

/* "What happens next?" — a creator's twist poll, opened from a share link
   (/?twist=<episodeId>). Voting needs a signed-in account (no anonymous
   votes); counts refresh every few seconds while voting is open. */

var CONFETTI_CSS = '@keyframes swTwistFall{0%{transform:translateY(-10vh) rotate(0)}100%{transform:translateY(105vh) rotate(600deg)}}' +
  '@media (prefers-reduced-motion: reduce){.sw-twist-confetti{display:none}}';
var COLORS = ['var(--gold)', '#FF1A3C', '#60A5FA', '#22C55E', 'var(--text)'];

function request(method, path, body) {
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return fetch('/api/episodes' + path, {
    method: method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
    body: body ? JSON.stringify(body) : undefined,
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
      return j;
    });
  });
}

function Confetti() {
  var bits = useRef(Array.from({ length: 60 }, function (_, i) {
    return { left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.4, size: 6 + Math.random() * 6, color: COLORS[i % COLORS.length] };
  })).current;
  return (
    <div className="sw-twist-confetti" aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 5 }}>
      {bits.map(function (b, i) {
        return <span key={i} style={{ position: 'absolute', top: 0, left: b.left + '%', width: b.size, height: b.size * 0.45, background: b.color, borderRadius: 2, animation: 'swTwistFall ' + b.dur + 's ' + b.delay + 's ease-in forwards' }} />;
      })}
    </div>
  );
}

export default function TwistVote(props) {
  var episodeId = props.episodeId;
  var signedIn = !!props.signedIn;
  var [poll, setPoll] = useState(null);
  var [error, setError] = useState('');
  var [busy, setBusy] = useState(false);
  var [party, setParty] = useState(false);
  var lastWinner = useRef(null);

  useEffect(function () {
    if (!signedIn) return undefined;
    var stop = false;
    function load() {
      request('GET', '/' + encodeURIComponent(episodeId) + '/twist').then(function (v) {
        if (stop) return;
        setPoll(v); setError('');
        if (v.winnerId && lastWinner.current !== v.winnerId) {
          if (lastWinner.current !== null || v.myVote) { setParty(true); setTimeout(function () { setParty(false); }, 3500); }
          lastWinner.current = v.winnerId;
        } else if (!v.winnerId) lastWinner.current = '';
      }, function (e) { if (!stop) setError(e.status === 404 ? 'This twist poll is not open.' : e.message); });
    }
    load();
    var t = setInterval(load, 4000);
    return function () { stop = true; clearInterval(t); };
  }, [episodeId, signedIn]);

  function vote(id) {
    if (busy || !poll || !poll.open) return;
    setBusy(true);
    request('POST', '/' + encodeURIComponent(episodeId) + '/twist/vote', { optionId: id }).then(function (v) {
      setBusy(false); setPoll(v);
    }, function (e) { setBusy(false); setError(e.message); });
  }

  var card = { width: '100%', maxWidth: 440, background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 18, padding: 22, boxShadow: 'var(--shadow)' };
  var ep = poll && poll.episode;

  return (
    <div data-testid="twist-vote" style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'Inter','DM Sans',system-ui,sans-serif" }}>
      <style>{CONFETTI_CSS}</style>
      {party && <Confetti />}
      <div style={card}>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1.2, color: 'var(--gold-ink)', textTransform: 'uppercase' }}>🗳 What happens next?</div>
        {ep && <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>{(ep.series ? ep.series + ' · ' : '') + 'S' + ep.season + 'E' + ep.ep + (ep.title ? ' · ' + ep.title : '')}</div>}

        {!signedIn ? (
          <div style={{ marginTop: 18 }}>
            <p style={{ fontSize: 15, lineHeight: 1.5, margin: '0 0 14px' }}>Sign in with your username to vote on the next twist.</p>
            <button data-testid="twist-signin" onClick={props.onSignIn} style={{ width: '100%', padding: '13px', borderRadius: 12, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>Sign in to vote</button>
          </div>
        ) : !poll ? (
          <p style={{ marginTop: 18, color: error ? '#C2410C' : 'var(--muted)' }}>{error || 'Loading…'}</p>
        ) : (
          <div style={{ marginTop: 14 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 14px', lineHeight: 1.25 }}>{poll.question || 'Pick the next twist'}</h1>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {poll.options.map(function (o) {
                var pct = poll.total ? Math.round(o.votes * 100 / poll.total) : 0;
                var mine = poll.myVote === o.id;
                var won = poll.winnerId === o.id;
                var canVote = poll.open && !poll.isOwner;
                return (
                  <button key={o.id} data-testid={won ? 'twist-won' : 'twist-choice'} disabled={!canVote || busy} onClick={function () { vote(o.id); }}
                    style={{ position: 'relative', overflow: 'hidden', textAlign: 'left', padding: '14px 16px', borderRadius: 12, cursor: canVote ? 'pointer' : 'default', fontSize: 15, color: 'var(--text)',
                      background: 'var(--card2)', border: '2px solid ' + (won ? 'var(--gold)' : mine ? 'color-mix(in srgb, var(--gold) 55%, transparent)' : 'transparent'), opacity: poll.winnerId && !won ? 0.65 : 1 }}>
                    <span style={{ position: 'absolute', inset: 0, width: pct + '%', background: won ? 'color-mix(in srgb, var(--gold) 28%, transparent)' : 'rgba(var(--ink-rgb),.06)', transition: 'width .4s' }} />
                    <span style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ flex: 1, fontWeight: won || mine ? 700 : 500 }}>{won ? '🏆 ' : mine ? '✓ ' : ''}{o.text}</span>
                      <span style={{ fontSize: 13, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 14, fontSize: 13, color: 'var(--muted)' }}>
              {poll.winnerId ? 'The creator picked the twist. Watch for the next episode!'
                : poll.isOwner ? 'This is your poll. Pick the winner from Episode Studio.'
                : poll.myVote ? poll.total + ' vote' + (poll.total === 1 ? '' : 's') + ' so far. You can change your vote until the creator picks.'
                : poll.total + ' vote' + (poll.total === 1 ? '' : 's') + ' so far. Tap a twist to vote.'}
            </div>
            {error && <p style={{ marginTop: 8, fontSize: 13, color: '#C2410C' }}>{error}</p>}
          </div>
        )}
        <button onClick={props.onClose} style={{ marginTop: 18, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 13, cursor: 'pointer', padding: 0 }}>← Back to SeeWhy LIVE</button>
      </div>
    </div>
  );
}
