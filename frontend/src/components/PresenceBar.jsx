import React from 'react';
import { DEVICE_ICON, editingBadges } from '../roomSync.js';

var GOLD = 'var(--gold)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';

var ROLE_COLOR = { host: 'var(--gold)', owner: 'var(--gold)', admin: 'var(--gold)', cohost: '#B98CFF', guest: '#6DBF7E', viewer: 'var(--muted)' };

var CSS = '@keyframes swPresencePulse{0%,100%{opacity:1}50%{opacity:.45}}' +
  '@keyframes swPresenceIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}';

// Who's here (and on which devices) + live "X is editing…" badges.
export default function PresenceBar({ users, myUserId, myActivity, compact }) {
  var list = users || [];
  var badges = editingBadges(list, myUserId, myActivity);
  if (list.length === 0) return null;
  var shown = list.slice(0, compact ? 5 : 8);
  return (
    <div data-testid="presence-bar" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
        {shown.map(function(u) {
          var isScreen = u.role === 'viewer' && (u.devices || []).every(function(d) { return d.view === 'stage'; });
          var shownName = isScreen ? 'Big screen' : u.name;
          var initial = isScreen ? '📺' : (String(u.name || '?').trim().charAt(0).toUpperCase() || '?');
          var color = ROLE_COLOR[u.role] || MUTED;
          var devices = (u.devices || []).map(function(d) { return DEVICE_ICON[d.device] || ''; }).join('');
          var me = String(u.userId) === String(myUserId);
          return (
            <div key={u.userId}
              title={(shownName || 'Guest') + (me ? ' (you)' : '') + ' · ' + u.role + ' · ' + (u.devices || []).map(function(d) { return d.device + (d.view !== 'participant' ? ' ' + d.view : ''); }).join(', ')}
              style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(var(--bg-rgb),.7)', border: '1px solid ' + (u.activity ? color : 'rgba(var(--gold-rgb),.18)'), borderRadius: 999, padding: '2px 7px 2px 2px', animation: 'swPresenceIn .2s ease' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', background: color, color: 'var(--bg)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Bebas Neue',sans-serif", fontSize: 11, lineHeight: 1 }}>{initial}</span>
              {!compact && <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: TEXT, maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me ? 'You' : shownName}</span>}
              <span style={{ fontSize: 10, lineHeight: 1 }}>{devices}</span>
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
