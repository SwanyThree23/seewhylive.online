import React, { useEffect, useRef, useState } from 'react';
import BottomSheet from './BottomSheet.jsx';
import SwSelect from './SwSelect.jsx';

// Lounge tables: small breakout groups inside a room (server: lib/loungeTables.js).
// The crew sets tables up; anyone signed in sits at one and chats with it.

var MONO = "'DM Mono',monospace";
var LINE = '1px solid rgba(var(--ink-rgb),.1)';
var MUTED = 'var(--muted)';
var GOLD = 'var(--gold-ink)';

function ack(socket, ev, data) {
  return new Promise(function(resolve) {
    if (!socket) return resolve({ ok: false, error: 'Not connected' });
    var done = false;
    var t = setTimeout(function() { if (!done) { done = true; resolve({ ok: false, error: 'No answer. Try again.' }); } }, 6000);
    socket.emit(ev, data || {}, function(r) { if (!done) { done = true; clearTimeout(t); resolve(r || { ok: false }); } });
  });
}

function SeatDots(props) {
  var out = [];
  for (var i = 0; i < props.seats; i++) {
    out.push(<span key={i} style={{ width: 8, height: 8, borderRadius: 4, background: i < props.taken ? 'var(--gold)' : 'transparent', border: '1px solid rgba(var(--gold-rgb),.55)', display: 'inline-block' }} />);
  }
  return <span aria-hidden="true" style={{ display: 'inline-flex', gap: 3, flexWrap: 'wrap' }}>{out}</span>;
}

export default function LoungeSheet(props) {
  var socket = props.socket;
  var [state, setState] = useState(null); // { tables, announce, canManage, canSit }
  var [mine, setMine] = useState(null);
  var [log, setLog] = useState([]);
  var [text, setText] = useState('');
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState(false);
  var [newName, setNewName] = useState('');
  var [newSeats, setNewSeats] = useState('6');
  var [annText, setAnnText] = useState('');
  var logRef = useRef(null);
  var mineRef = useRef(null);
  mineRef.current = mine;

  useEffect(function() {
    if (!socket) return undefined;
    var alive = true;
    ack(socket, 'lounge:get').then(function(r) {
      if (!alive) return;
      if (!r.ok) { setErr(r.error || 'Could not load the lounge'); return; }
      setState({ tables: r.tables, announce: r.announce, canManage: r.canManage, canSit: r.canSit });
      setMine(r.mine || null);
      setLog(r.history || []);
    });
    var onUpdate = function(l) { setState(function(s) { return Object.assign({}, s || {}, { tables: l.tables, announce: l.announce }); }); };
    var onMsg = function(m) { if (m && m.tableId === mineRef.current) setLog(function(x) { return x.concat([m]).slice(-50); }); };
    var onStood = function(d) { if (d && d.tableId === mineRef.current) { setMine(null); setLog([]); setErr('That table was closed.'); } };
    var onAnn = function(a) { setState(function(s) { return Object.assign({}, s || {}, { announce: a }); }); };
    socket.on('lounge:update', onUpdate);
    socket.on('lounge:msg', onMsg);
    socket.on('lounge:stood', onStood);
    socket.on('lounge:announce', onAnn);
    return function() {
      alive = false;
      socket.off('lounge:update', onUpdate);
      socket.off('lounge:msg', onMsg);
      socket.off('lounge:stood', onStood);
      socket.off('lounge:announce', onAnn);
    };
  }, [socket]);

  useEffect(function() {
    var el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, mine]);

  function run(ev, data, then) {
    setBusy(true); setErr('');
    return ack(socket, ev, data).then(function(r) {
      setBusy(false);
      if (!r.ok) { setErr(r.error || 'That did not work'); return r; }
      if (then) then(r);
      return r;
    });
  }

  var sit = function(id) { run('lounge:sit', { tableId: id }, function(r) { setMine(r.tableId); setLog(r.history || []); }); };
  var stand = function() { run('lounge:stand', {}, function() { setMine(null); setLog([]); }); };
  var send = function(e) {
    e.preventDefault();
    if (!text.trim()) return;
    run('lounge:say', { text: text }, function() { setText(''); });
  };
  var add = function(e) {
    e.preventDefault();
    run('lounge:add', { name: newName, seats: Number(newSeats) }, function() { setNewName(''); });
  };
  var announce = function(e, clear) {
    if (e) e.preventDefault();
    run('lounge:announce', { text: clear ? '' : annText }, function() { setAnnText(''); });
  };

  var tables = (state && state.tables) || [];
  var at = mine && tables.filter(function(t) { return t.id === mine; })[0];
  var canManage = !!(state && state.canManage);
  var canSit = !!(state && state.canSit);
  var seated = tables.reduce(function(n, t) { return n + t.taken; }, 0);

  var inp = { background: 'rgba(var(--ink-rgb),.05)', border: LINE, borderRadius: 8, color: 'var(--text)', fontSize: 15, padding: '10px 12px', boxSizing: 'border-box', minHeight: 44 };
  var btn = { fontFamily: MONO, fontSize: 12, letterSpacing: .5, borderRadius: 8, padding: '0 14px', minHeight: 44, cursor: 'pointer', border: '1px solid rgba(var(--gold-rgb),.4)', background: 'rgba(var(--gold-rgb),.12)', color: GOLD };
  var solid = Object.assign({}, btn, { background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', fontWeight: 700 });

  return (
    <BottomSheet open={true} onClose={props.onClose} title={'🛋 LOUNGE' + (seated ? ' · ' + seated + ' seated' : '')} maxHeight="82vh">
      <div data-testid="lounge-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
        {state && state.announce && (
          <div data-testid="lounge-announce" role="status" style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)', fontSize: 14 }}>
            📣 <b>{state.announce.by}:</b> {state.announce.text}
          </div>
        )}
        {err && <div data-testid="lounge-err" role="alert" style={{ fontSize: 13, color: 'var(--red, #FF1A3C)' }}>{err}</div>}
        {!state && !err && <div style={{ fontSize: 13, color: MUTED }}>Loading…</div>}

        {at && (
          <div data-testid="lounge-at" style={{ display: 'flex', flexDirection: 'column', gap: 8, border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{at.name}</div>
                <div style={{ fontFamily: MONO, fontSize: 11, color: MUTED }}>{at.taken}/{at.seats} SEATED</div>
              </div>
              <button data-testid="lounge-stand" disabled={busy} onClick={stand} style={btn}>LEAVE TABLE</button>
            </div>
            <div data-testid="lounge-people" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {at.people.map(function(p, i) {
                return <span key={i} style={{ fontSize: 12, padding: '3px 9px', borderRadius: 12, background: 'rgba(var(--ink-rgb),.06)', border: LINE }}>{p.name}</span>;
              })}
            </div>
            <div ref={logRef} data-testid="lounge-log" role="log" aria-label={'Chat at ' + at.name} style={{ maxHeight: 220, minHeight: 80, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0' }}>
              {!log.length && <div style={{ fontSize: 13, color: MUTED }}>Say hi to your table.</div>}
              {log.map(function(m) {
                return (
                  <div key={m.id} data-testid="lounge-msg" style={{ fontSize: 14, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                    <b style={{ color: GOLD }}>{m.name}</b> {m.text}
                  </div>
                );
              })}
            </div>
            <form onSubmit={send} style={{ display: 'flex', gap: 8 }}>
              <input data-testid="lounge-input" aria-label={'Message ' + at.name} value={text} maxLength={300} onChange={function(e) { setText(e.target.value); }} placeholder="Message your table" style={Object.assign({}, inp, { flex: 1, minWidth: 0 })} />
              <button data-testid="lounge-send" type="submit" disabled={busy || !text.trim()} style={solid}>SEND</button>
            </form>
          </div>
        )}

        {state && !tables.length && (
          <div style={{ fontSize: 14, color: MUTED, lineHeight: 1.4 }}>
            {canManage ? 'Open a few tables so people can hang out in small groups, during the show or after it.' : 'No tables are open yet. The host can open some.'}
          </div>
        )}

        {tables.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
            {tables.map(function(t) {
              var here = t.id === mine;
              var full = t.taken >= t.seats;
              return (
                <div key={t.id} data-testid="lounge-table" data-here={here ? '1' : '0'} style={{ border: here ? '1px solid var(--gold)' : LINE, borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, background: here ? 'rgba(var(--gold-rgb),.06)' : 'transparent' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
                    <div style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 14, overflowWrap: 'anywhere' }}>{t.name}</div>
                    {canManage && (
                      <button data-testid="lounge-remove" aria-label={'Close ' + t.name} disabled={busy}
                        onClick={function() { if (window.confirm('Close ' + t.name + '? Everyone at it stands up.')) run('lounge:remove', { tableId: t.id }); }}
                        style={{ background: 'none', border: 'none', color: MUTED, cursor: 'pointer', fontSize: 16, minWidth: 32, minHeight: 32 }}>×</button>
                    )}
                  </div>
                  <SeatDots seats={t.seats} taken={t.taken} />
                  <div style={{ fontSize: 12, color: MUTED, minHeight: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.people.length ? t.people.map(function(p) { return p.name; }).join(', ') : 'Empty'}
                  </div>
                  {here ? (
                    <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: GOLD, minHeight: 36, display: 'flex', alignItems: 'center' }}>YOU'RE HERE</span>
                  ) : (
                    <button data-testid="lounge-sit" disabled={busy || full || !canSit} onClick={function() { sit(t.id); }}
                      title={!canSit ? 'Sign in to take a seat' : ''}
                      style={Object.assign({}, full || !canSit ? btn : solid, { minHeight: 36, opacity: full || !canSit ? .55 : 1 })}>
                      {full ? 'FULL' : !canSit ? 'SIGN IN TO SIT' : (mine ? 'MOVE HERE' : 'TAKE A SEAT')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {canManage && (
          <div style={{ borderTop: LINE, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input data-testid="lounge-add-name" aria-label="Table name" value={newName} maxLength={32} onChange={function(e) { setNewName(e.target.value); }} placeholder={'Table ' + (tables.length + 1)} style={Object.assign({}, inp, { flex: '1 1 140px', minWidth: 0 })} />
              <SwSelect data-testid="lounge-add-seats" aria-label="Seats" value={newSeats} onChange={function(e) { setNewSeats(e.target.value); }} style={inp}>
                {[2, 3, 4, 5, 6, 8, 10, 12].map(function(n) { return <option key={n} value={String(n)}>{n} seats</option>; })}
              </SwSelect>
              <button data-testid="lounge-add" type="submit" disabled={busy || tables.length >= 12} style={solid}>+ ADD TABLE</button>
            </form>
            <form onSubmit={announce} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input data-testid="lounge-announce-input" aria-label="Message every table" value={annText} maxLength={160} onChange={function(e) { setAnnText(e.target.value); }} placeholder="Message every table, e.g. back on stage in 5" style={Object.assign({}, inp, { flex: '1 1 200px', minWidth: 0 })} />
              <button data-testid="lounge-announce-send" type="submit" disabled={busy || !annText.trim()} style={btn}>📣 SEND TO ALL</button>
              {state && state.announce && <button data-testid="lounge-announce-clear" type="button" disabled={busy} onClick={function() { announce(null, true); }} style={btn}>CLEAR</button>}
            </form>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
