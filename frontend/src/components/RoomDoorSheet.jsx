import React, { useState } from 'react';
import { inviteLink } from '../roomInvite.js';

// Host / co-host: who can come into this room.
// - Public or invite-only, in one switch.
// - The invite link (only while locked).
// - People knocking right now: let in or not now.
// - The guest list: people added by @name walk straight in.
var ROW = { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)' };
var SMALL = { minHeight: 36, padding: '0 12px', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer' };

export default function RoomDoorSheet({ socket, locked, inviteKey, door, onClose, onToggle, addToast }) {
  var [handle, setHandle] = useState('');
  var [problem, setProblem] = useState('');
  var [busy, setBusy] = useState(false);
  var waiting = (door && door.waiting) || [];
  var guests = (door && door.guests) || [];

  var answer = function(k, allow) {
    if (!socket) return;
    socket.emit('room-knock-answer', { userId: k.userId, allow: allow }, function(r) {
      if (r && r.error && addToast) addToast(r.error, 'info');
      else if (allow && addToast) addToast(k.name + ' can come in', 'success');
    });
  };
  var add = function(e) {
    if (e) e.preventDefault();
    var h = handle.trim();
    if (!h || !socket) return;
    setBusy(true); setProblem('');
    socket.emit('room-guest-add', { handle: h }, function(r) {
      setBusy(false);
      if (!r || r.error) { setProblem((r && r.error) || 'Could not add them'); return; }
      setHandle('');
      if (addToast) addToast('@' + r.handle + ' is on the guest list', 'success');
    });
  };
  var copy = function() {
    var link = inviteLink(inviteKey);
    if (!link) return;
    if (navigator.clipboard) navigator.clipboard.writeText(link).catch(function() {});
    if (addToast) addToast('Invite link copied. Anyone with it can come in.', 'success');
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="door-title" data-testid="room-door-sheet"
      onClick={function(e) { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 520, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '18px 18px calc(22px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 id="door-title" style={{ margin: 0, fontSize: 20 }}>Who can come in</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, color: 'var(--muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>

        {/* Public / invite-only */}
        <div role="radiogroup" aria-label="Room privacy" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {[{ v: false, icon: '🌐', t: 'Public', d: 'Anyone with the link' }, { v: true, icon: '🔒', t: 'Invite only', d: 'Guest list, invite link or knock' }].map(function(o) {
            var on = !!locked === o.v;
            return (
              <button key={o.t} type="button" role="radio" aria-checked={on} data-testid={o.v ? 'door-private' : 'door-public'}
                onClick={function() { if (!on) onToggle(o.v); }}
                style={{ textAlign: 'left', padding: 12, borderRadius: 12, cursor: 'pointer', color: 'var(--text)',
                  border: '2px solid ' + (on ? 'var(--gold, #C9A227)' : 'rgba(var(--ink-rgb),.12)'), background: on ? 'rgba(var(--gold-rgb),.12)' : 'transparent' }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{o.icon} {o.t}</div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>{o.d}</div>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 2px 4px' }}>
          {locked ? 'Everyone already here stays. New people need to be let in.' : 'Locking keeps everyone here now. New people knock, or use your invite link.'}
        </div>

        {locked && (
          <>
            {inviteKey ? (
              <button type="button" data-testid="door-copy-invite" onClick={copy}
                style={Object.assign({}, SMALL, { width: '100%', marginTop: 8, minHeight: 44, background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)' })}>
                📋 Copy invite link
              </button>
            ) : null}

            <h3 style={{ fontSize: 16, margin: '18px 0 4px' }}>Knocking {waiting.length ? '(' + waiting.length + ')' : ''}</h3>
            {waiting.length === 0 && <div style={{ fontSize: 14, color: 'var(--muted)', padding: '6px 0' }}>No one is waiting.</div>}
            {waiting.map(function(k) {
              return (
                <div key={k.userId} data-testid="door-knock" style={ROW}>
                  <span aria-hidden="true" style={{ fontSize: 20 }}>✊</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.name}</span>
                  <button type="button" data-testid="door-let-in" onClick={function() { answer(k, true); }}
                    style={Object.assign({}, SMALL, { background: '#2E8B57', color: '#fff', border: 'none' })}>Let in</button>
                  <button type="button" data-testid="door-not-now" onClick={function() { answer(k, false); }}
                    style={Object.assign({}, SMALL, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)' })}>Not now</button>
                </div>
              );
            })}

            <h3 style={{ fontSize: 16, margin: '18px 0 4px' }}>Guest list</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>People on the list come straight in, no knocking.</div>
            <form onSubmit={add} style={{ display: 'flex', gap: 8 }}>
              <input data-testid="door-guest-input" value={handle} onChange={function(e) { setHandle(e.target.value); }}
                placeholder="@name" aria-label="Their @name" maxLength={33} autoCapitalize="none" autoCorrect="off"
                style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 15 }} />
              <button type="submit" data-testid="door-guest-add" disabled={busy || !handle.trim()}
                style={Object.assign({}, SMALL, { minHeight: 44, background: 'var(--text)', color: 'var(--bg)', border: 'none' })}>Add</button>
            </form>
            {problem ? <div role="alert" data-testid="door-guest-problem" style={{ color: '#C2334D', fontSize: 14, marginTop: 6 }}>{problem}</div> : null}
            {guests.map(function(g) {
              return (
                <div key={g.userId} data-testid="door-guest" style={ROW}>
                  <span style={{ flex: 1, fontSize: 15 }}>@{g.handle}</span>
                  <button type="button" aria-label={'Take @' + g.handle + ' off the list'}
                    onClick={function() { if (socket) socket.emit('room-guest-remove', { userId: g.userId }); }}
                    style={Object.assign({}, SMALL, { background: 'transparent', color: 'var(--muted)', border: '1px solid rgba(var(--ink-rgb),.15)' })}>Remove</button>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
