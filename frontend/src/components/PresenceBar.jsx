import React, { useState, useEffect, useRef } from 'react';
import { DEVICE_ICON, editingBadges } from '../roomSync.js';

var GOLD = 'var(--gold)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';

var ROLE_COLOR = { host: 'var(--gold)', owner: 'var(--gold)', admin: 'var(--gold)', cohost: '#B98CFF', guest: '#6DBF7E', viewer: 'var(--muted)' };

var CSS = '@keyframes swPresencePulse{0%,100%{opacity:1}50%{opacity:.45}}' +
  '@keyframes swPresenceIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}' +
  '@keyframes swTypingDot{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-2px);opacity:1}}';

var DEVICE_LABEL = { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer', tv: 'TV' };
var VIEW_LABEL = { stage: 'stage screen', control: 'control panel', participant: '' };
var CREW = { host: 1, owner: 1, admin: 1, cohost: 1 };

function TypingDots() {
  return (
    <span data-testid="typing-dot" title="Typing" aria-label="typing" style={{ display: 'inline-flex', gap: 1.5, alignItems: 'center', padding: '0 1px' }}>
      {[0, 1, 2].map(function(i) {
        return <span key={i} style={{ width: 3.5, height: 3.5, borderRadius: '50%', background: 'var(--gold)', animation: 'swTypingDot 1s ' + (i * 0.15) + 's infinite' }} />;
      })}
    </span>
  );
}

// Who's here (and on which devices) + live "X is editing…" badges.
// Hover (or tap) a chip for a card: who it is, each device, and "Mute this
// device" for my own other devices, or, for the crew, a guest's device.
// props: myRole, myKey, onMuteDevice(userId, key) → Promise<{ok, error}>
export default function PresenceBar({ users, myUserId, myActivity, compact, myRole, myKey, onMuteDevice }) {
  var list = users || [];
  var badges = editingBadges(list, myUserId, myActivity);
  var [openId, setOpenId] = useState(null);
  var [note, setNote] = useState({});
  var rootRef = useRef(null);
  var hoverTimer = useRef(null);
  useEffect(function() {
    if (!openId) return undefined;
    var onDoc = function(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpenId(null); };
    var onKey = function(e) { if (e.key === 'Escape') setOpenId(null); };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return function() { document.removeEventListener('pointerdown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [openId]);
  if (list.length === 0) return null;
  var iAmCrew = !!CREW[myRole];
  function mute(u, d) {
    if (!onMuteDevice) return;
    var k = u.userId + ':' + d.key;
    setNote(function(n) { return Object.assign({}, n, { [k]: '…' }); });
    onMuteDevice(u.userId, d.key).then(function(r) {
      setNote(function(n) { return Object.assign({}, n, { [k]: r && r.ok ? 'Muted' : ((r && r.error) || 'Could not mute') }); });
    });
  }
  var shown = list.slice(0, compact ? 5 : 8);
  return (
    <div ref={rootRef} data-testid="presence-bar" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
        {shown.map(function(u) {
          var isScreen = u.role === 'viewer' && (u.devices || []).every(function(d) { return d.view === 'stage'; });
          var shownName = isScreen ? 'Big screen' : u.name;
          var initial = isScreen ? '📺' : (String(u.name || '?').trim().charAt(0).toUpperCase() || '?');
          var color = ROLE_COLOR[u.role] || MUTED;
          var devices = (u.devices || []).map(function(d) { return DEVICE_ICON[d.device] || ''; }).join('');
          var me = String(u.userId) === String(myUserId);
          var typing = u.activity === 'typing' && !(me && myActivity === 'typing');
          var open = openId === u.userId;
          // Crew can mute a guest's device, but a co-host can't mute the host.
          var canMuteThem = me || (iAmCrew && !(myRole === 'cohost' && (u.role === 'host' || u.role === 'owner')));
          return (
            <div key={u.userId} style={{ position: 'relative' }}
              onMouseEnter={function() { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(function() { setOpenId(u.userId); }, 250); }}
              onMouseLeave={function() { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(function() { setOpenId(function(o) { return o === u.userId ? null : o; }); }, 200); }}>
              <button type="button" data-testid="presence-chip" aria-expanded={open} aria-haspopup="dialog"
                onClick={function() { setOpenId(open ? null : u.userId); }}
                title={(shownName || 'Guest') + (me ? ' (you)' : '') + ' · ' + u.role}
                style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(var(--bg-rgb),.7)', border: '1px solid ' + (u.activity ? color : 'rgba(var(--gold-rgb),.18)'), borderRadius: 999, padding: '2px 7px 2px 2px', animation: 'swPresenceIn .2s ease', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
                <span style={{ position: 'relative', width: 18, height: 18, borderRadius: '50%', background: color, color: 'var(--bg)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Bebas Neue',sans-serif", fontSize: 11, lineHeight: 1 }}>{initial}</span>
                {!compact && <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: TEXT, maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me ? 'You' : shownName}</span>}
                {typing ? <TypingDots /> : <span style={{ fontSize: 10, lineHeight: 1 }}>{devices}</span>}
              </button>
              {open && (
                <div data-testid="presence-card" role="dialog" aria-label={(me ? 'You' : shownName) + ' devices'}
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 60, minWidth: 210, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.25)', padding: '10px 12px', animation: 'swPresenceIn .15s ease' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: TEXT }}>{me ? 'You' : (shownName || 'Guest')}</span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: color, textTransform: 'uppercase', letterSpacing: 1 }}>{u.role}</span>
                    {typing && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED }}>typing…</span>}
                  </div>
                  {(u.devices || []).map(function(d, i) {
                    var thisOne = me && d.key && d.key === myKey;
                    var hasMic = d.view === 'participant' && d.device !== 'tv';
                    var k = u.userId + ':' + d.key;
                    return (
                      <div key={d.key || i} data-testid="presence-device" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', borderTop: i ? '1px solid rgba(var(--ink-rgb),.08)' : 'none' }}>
                        <span style={{ fontSize: 14 }}>{DEVICE_ICON[d.device] || '•'}</span>
                        <span style={{ flex: 1, minWidth: 0, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: TEXT }}>
                          {DEVICE_LABEL[d.device] || d.device}{VIEW_LABEL[d.view] ? ' · ' + VIEW_LABEL[d.view] : ''}{thisOne ? ' (this one)' : ''}
                        </span>
                        {note[k] ? (
                          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: note[k] === 'Muted' ? '#3F9A55' : MUTED }}>{note[k]}</span>
                        ) : (onMuteDevice && canMuteThem && hasMic && !thisOne && d.key) ? (
                          <button type="button" data-testid="presence-mute-device" onClick={function() { mute(u, d); }}
                            style={{ minHeight: 28, padding: '0 10px', borderRadius: 14, border: '1px solid rgba(255,107,129,.5)', background: 'rgba(255,107,129,.08)', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            🔇 Mute this device
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {list.length > shown.length && (
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED }}>+{list.length - shown.length}</span>
        )}
      </div>
      {badges.map(function(b) {
        return (
          <div key={b.userId + b.activity} data-testid="editing-badge" role="status" aria-live="polite"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, alignSelf: 'flex-start', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 6, padding: '3px 8px', animation: 'swPresenceIn .2s ease' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: GOLD, animation: 'swPresencePulse 1.1s infinite' }} />
            <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)', letterSpacing: .5 }}>{b.name} is {b.text}…</span>
          </div>
        );
      })}
    </div>
  );
}
