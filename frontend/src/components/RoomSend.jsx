import React, { useEffect, useState } from 'react';
import BottomSheet from './BottomSheet.jsx';

// ➡️ Send everyone to another live room (server: lib/roomSend.js).

function ack(socket, ev, data) {
  return new Promise(function (resolve) {
    if (!socket) return resolve({ ok: false, error: 'Not connected' });
    var t = setTimeout(function () { resolve({ ok: false, error: 'No answer. Try again.' }); }, 6000);
    socket.emit(ev, data || {}, function (r) { clearTimeout(t); resolve(r || { ok: false }); });
  });
}
var btn = { background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', borderRadius: 10, padding: '10px 16px', fontWeight: 800, fontSize: 14, cursor: 'pointer', minHeight: 44 };
var ghost = { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)', borderRadius: 10, padding: '10px 16px', fontWeight: 700, fontSize: 14, cursor: 'pointer', minHeight: 44 };

// Viewers: "Going to … in 10 · Go now · Stay here". Never on the host's own device.
export function RoomSendCard(props) {
  var [m, setM] = useState(null);
  var [left, setLeft] = useState(0);
  var crew = props.role === 'host' || props.role === 'cohost';
  useEffect(function () {
    if (!props.socket || crew) return undefined;
    function on(x) { if (x && x.to) { setM(x); setLeft(Math.max(3, Math.min(30, x.seconds || 10))); } }
    props.socket.on('room:send', on);
    return function () { props.socket.off('room:send', on); };
  }, [props.socket, crew]);
  useEffect(function () {
    if (!m) return undefined;
    if (left <= 0) { window.location.assign('/?room=' + encodeURIComponent(m.to)); return undefined; }
    var t = setTimeout(function () { setLeft(left - 1); }, 1000);
    return function () { clearTimeout(t); };
  }, [m, left]);
  if (!m) return null;
  var where = m.hostName ? m.hostName + '’s show' : 'another live show';
  return (
    <div data-testid="room-send-card" role="alertdialog" aria-label={'Going to ' + where}
      style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(96px + env(safe-area-inset-bottom, 0px))', zIndex: 9500, maxWidth: 460, margin: '0 auto',
        background: 'var(--card, #fff)', color: 'var(--text)', borderRadius: 16, padding: 16, boxShadow: '0 10px 32px rgba(0,0,0,.22)' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>{m.by ? m.by + ' is sending everyone to' : 'Everyone is heading to'}</div>
      <div style={{ fontSize: 17, fontWeight: 800, margin: '2px 0 4px' }}>➡️ {where}</div>
      {m.title && <div style={{ fontSize: 14, marginBottom: 6 }}>{m.title}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <button type="button" data-testid="room-send-go" style={btn} onClick={function () { setLeft(0); }}>Go now ({left})</button>
        <button type="button" data-testid="room-send-stay" style={ghost} onClick={function () { setM(null); }}>Stay here</button>
      </div>
    </div>
  );
}

// Host: pick a live room (or paste a link), then send.
export function RoomSendSheet(props) {
  var [live, setLive] = useState(null);
  var [to, setTo] = useState('');
  var [msg, setMsg] = useState('');
  var [busy, setBusy] = useState(false);
  useEffect(function () {
    fetch('/api/rooms/live').then(function (r) { return r.json(); }).then(function (j) {
      setLive((j.rooms || []).filter(function (r) { return r.roomId !== props.roomId && r.isLive && r.hasHost; }).slice(0, 12));
    }).catch(function () { setLive([]); });
  }, [props.roomId]);
  var send = function (target) {
    setBusy(true); setMsg('');
    ack(props.socket, 'room:send', { to: target }).then(function (r) {
      setBusy(false);
      if (!r.ok) return setMsg(r.error || 'That didn’t work');
      if (props.addToast) props.addToast('➡️ Sending everyone to ' + (r.hostName ? r.hostName + '’s show' : 'that room'), 'success');
      props.onClose();
    });
  };
  return (
    <BottomSheet open={true} onClose={props.onClose} title="➡️ Send everyone to another room">
      <div data-testid="room-send-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 2px 14px' }}>
        <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--muted)' }}>Everyone watching gets a 10-second card to go to that show, or stay here. Great for sending your fans to a friend when you wrap up.</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>LIVE NOW</div>
        {live == null ? <div style={{ fontSize: 13 }}>Loading…</div> : !live.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>No other public rooms are live right now.</div> :
          live.map(function (r) {
            return (
              <div key={r.roomId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.hostName || 'Live room'}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title || 'Live now'} · {r.hereNow} here</div>
                </div>
                <button type="button" data-testid="room-send-pick" style={ghost} disabled={busy} onClick={function () { send(r.roomId); }}>Send</button>
              </div>
            );
          })}
        <form onSubmit={function (e) { e.preventDefault(); if (to.trim()) send(to.trim()); }} style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <input aria-label="Room link or code" data-testid="room-send-input" value={to} onChange={function (e) { setTo(e.target.value); }} placeholder="Or paste a room link or code"
            style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', padding: '0 12px', fontSize: 16, background: 'transparent', color: 'inherit' }} />
          <button type="submit" data-testid="room-send-submit" style={btn} disabled={busy || !to.trim()}>Send</button>
        </form>
        {msg && <div role="alert" data-testid="room-send-error" style={{ color: '#C2334D', fontSize: 14 }}>{msg}</div>}
      </div>
    </BottomSheet>
  );
}
