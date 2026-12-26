import React, { useEffect, useState } from 'react';

// Panel mode (server/lib/panelMode.js): a few panelists on camera, the
// audience watches and raises a hand to ask. PanelSetup is the host's
// control; PanelBanner is what everyone in the room sees while it is on.

var MONO = "'DM Mono',monospace";
var SEAT_CHOICES = [2, 3, 4, 5, 6, 8, 10, 12];
var ASK_CHOICES = [[60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min']];

function fmt(ms) {
  var s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function PanelSetup({ socket, panel, addToast, autoOpen }) {
  var [open, setOpen] = useState(!!autoOpen);
  var [seats, setSeats] = useState((panel && panel.seats) || 4);
  var [ask, setAsk] = useState((panel && panel.askSeconds) || 120);
  var on = !!(panel && panel.on);
  useEffect(function() {
    if (panel && panel.on) { setSeats(panel.seats); setAsk(panel.askSeconds); }
  }, [panel && panel.seats, panel && panel.askSeconds, panel && panel.on]);

  var send = function(next) {
    if (!socket) return;
    socket.timeout(5000).emit('panel-mode:set', next, function(err, res) {
      if (err || !res || !res.ok) { if (addToast) addToast('Could not change panel mode', 'error'); return; }
      if (addToast) addToast(next.on ? 'Panel mode on: ' + next.seats + ' seats on camera. The audience raises a hand to ask.' : 'Panel mode off', 'info');
      setOpen(false);
    });
  };

  var btn = { fontFamily: MONO, fontSize: 9, borderRadius: 6, padding: '3px 8px', cursor: 'pointer', letterSpacing: .5 };
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button data-testid="panel-toggle" onClick={function() { setOpen(!open); }}
        aria-expanded={open} title={on ? 'Panel mode is on: change or turn off' : 'Panel mode: a few panelists on camera, the audience asks by raising a hand'}
        style={Object.assign({}, btn, { background: on ? 'rgba(var(--gold-rgb),.18)' : 'rgba(var(--ink-rgb),.06)', border: '1px solid ' + (on ? 'rgba(var(--gold-rgb),.45)' : 'rgba(var(--ink-rgb),.1)'), color: on ? 'var(--gold-ink)' : 'var(--muted, #888)' })}>
        PANEL{on ? ' ON' : ''}
      </button>
      {open && (
        <div data-testid="panel-sheet" role="dialog" aria-label="Panel mode"
          style={{ position: 'absolute', top: '120%', right: 0, zIndex: 50, width: 240, background: 'var(--surface, #fff)', color: 'var(--text, #111)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 10, padding: 12, boxShadow: '0 8px 24px rgba(0,0,0,.18)' }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, letterSpacing: 1, marginBottom: 4 }}>PANEL MODE</div>
          <div style={{ fontSize: 11, lineHeight: 1.4, marginBottom: 10, opacity: .8 }}>
            The stage locks, up to the seats below are on camera (you included), and you bring audience questions up one at a time.
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginBottom: 8 }}>
            Seats on camera
            <select data-testid="panel-seats" value={seats} onChange={function(e) { setSeats(parseInt(e.target.value, 10)); }}>
              {SEAT_CHOICES.map(function(n) { return <option key={n} value={n}>{n}</option>; })}
            </select>
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginBottom: 12 }}>
            Time per question
            <select data-testid="panel-ask" value={ask} onChange={function(e) { setAsk(parseInt(e.target.value, 10)); }}>
              {ASK_CHOICES.map(function(c) { return <option key={c[0]} value={c[0]}>{c[1]}</option>; })}
            </select>
          </label>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            {on && <button data-testid="panel-off" onClick={function() { send({ on: false }); }} style={Object.assign({}, btn, { background: 'none', border: '1px solid rgba(var(--ink-rgb),.2)', color: 'inherit' })}>TURN OFF</button>}
            <button data-testid="panel-on" onClick={function() { send({ on: true, seats: seats, askSeconds: ask }); }}
              style={Object.assign({}, btn, { background: 'var(--gold, #d4af37)', border: 'none', color: 'var(--on-gold, #111)', fontWeight: 700 })}>{on ? 'UPDATE' : 'TURN ON'}</button>
          </div>
        </div>
      )}
    </span>
  );
}

export function PanelBanner({ socket, panel, role, userId, handRaised, onRaiseHand }) {
  var [now, setNow] = useState(Date.now());
  var asker = panel && panel.asker;
  useEffect(function() {
    if (!asker) return undefined;
    var t = setInterval(function() { setNow(Date.now()); }, 1000);
    return function() { clearInterval(t); };
  }, [asker && asker.until]);
  if (!panel || !panel.on) return null;
  var crew = role === 'host' || role === 'cohost';
  var mine = asker && asker.userId === userId;
  var watching = role === 'viewer';
  var small = { fontFamily: MONO, fontSize: 9, borderRadius: 6, padding: '4px 10px', cursor: 'pointer', letterSpacing: .5, minHeight: 30 };
  return (
    <div data-testid="panel-banner" role="status"
      style={{ margin: '0 14px 10px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)' }}>
      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, color: 'var(--gold-ink)' }}>PANEL</span>
      <span data-testid="panel-seats-used" style={{ fontFamily: MONO, fontSize: 10, opacity: .75 }}>{panel.onStage}/{panel.seats + (asker ? 1 : 0)} on camera</span>
      {watching && !asker && (
        <button data-testid="panel-raise" onClick={onRaiseHand}
          style={Object.assign({}, small, { background: handRaised ? 'rgba(var(--ink-rgb),.08)' : 'var(--gold, #d4af37)', border: 'none', color: handRaised ? 'inherit' : 'var(--on-gold, #111)', fontWeight: 700 })}>
          {handRaised ? 'LOWER HAND' : 'RAISE HAND'}
        </button>
      )}
      {asker && (crew || mine) && (
        <button data-testid="panel-end-ask" onClick={function() { if (socket) socket.emit('panel:end-ask'); }}
          style={Object.assign({}, small, { background: 'none', border: '1px solid rgba(var(--ink-rgb),.25)', color: 'inherit' })}>
          {mine ? 'DONE' : 'END QUESTION'}
        </button>
      )}
      {asker ? (
        <span data-testid="panel-asker" style={{ fontSize: 13, flex: 1, minWidth: 140 }}>
          {mine ? 'Your question: you have ' : 'Asking now: ' + asker.username + ' \u00b7 '}
          <b style={{ fontFamily: MONO }}>{fmt(asker.until - now)}</b>{mine ? ' left' : ''}
        </span>
      ) : (
        <span style={{ fontSize: 13, flex: 1, minWidth: 140 }}>
          {watching ? 'Have a question? Raise your hand and the host can bring you up.' : crew ? 'Raised hands show below: tap ASK to bring one up.' : 'You\u2019re on the panel.'}
        </span>
      )}
    </div>
  );
}
