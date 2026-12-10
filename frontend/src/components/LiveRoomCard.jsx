import React from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';

// Live room preview card for Discover: who is on stage, how many are here,
// and a single clear way in. Data comes from GET /api/rooms/live.

var GOLD = 'var(--gold)';
var INK  = 'var(--text)';
var MUTED = 'var(--muted)';

var ROLE_LABEL = { host: 'Host', cohost: 'Co-host', 'co-host': 'Co-host', moderator: 'Mod', guest: 'Guest' };

function fmtCount(n) {
  n = n || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

function titleCase(s) {
  s = String(s || '').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function reasonFor(room, index) {
  if (index === 0 && (room.hereNow || 0) >= 2) return { icon: '🔥', text: 'Most people here right now' };
  if (room.stageCount >= 3) return { icon: '🎙', text: 'Big conversation on stage' };
  if (room.category) return { icon: '♪', text: 'Live in ' + titleCase(room.category) };
  return { icon: '✦', text: 'Live now on SeeWhy' };
}

function Chip(props) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '6px 12px', borderRadius: 999,
      background: props.accent ? 'rgba(var(--gold-rgb),.14)' : 'rgba(var(--ink-rgb),.04)',
      border: '1px solid ' + (props.accent ? 'rgba(var(--gold-rgb),.45)' : 'rgba(var(--ink-rgb),.09)'),
      color: props.accent ? GOLD : INK,
      fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, fontWeight: 600,
      whiteSpace: 'nowrap'
    }}>{props.children}</span>
  );
}

export default function LiveRoomCard(props) {
  var room = props.room || {};
  var reason = reasonFor(room, props.index || 0);
  var stage = Array.isArray(room.stage) ? room.stage : [];
  var speaker = stage.find(function(f) { return f.speaking; });
  var extra = Math.max(0, (room.stageCount || 0) - stage.length);

  var enter = function() {
    if (props.onEnter) props.onEnter(room.roomId);
  };

  return (
    <div
      data-testid="live-room-card"
      style={{
        background: 'linear-gradient(180deg, rgba(var(--surf-rgb),.98), rgba(var(--bg-rgb),.98))',
        border: '1px solid rgba(var(--gold-rgb),.18)',
        borderRadius: 22,
        padding: 18,
        marginBottom: 14,
        boxShadow: '0 8px 28px rgba(0,0,0,.45)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 11, letterSpacing: .5 }}>
        <span aria-hidden="true">{reason.icon}</span>
        <span>{reason.text}</span>
      </div>

      <div style={{ marginTop: 6, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 26, fontWeight: 700, lineHeight: 1.1, color: INK, wordBreak: 'break-word' }}>
        {room.title || ((room.hostName || 'Someone') + '’s room')}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <AvatarPortrait username={room.hostName || 'Host'} size={30} isHost={true} />
        <span style={{ color: INK, opacity: .85, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 16 }}>
          {room.hostName || 'Host'}
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Chip accent={true}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: room.isLive ? '#FF1A3C' : GOLD, boxShadow: '0 0 8px ' + (room.isLive ? '#FF1A3C' : GOLD) }} />
          {room.isLive ? 'Live' : 'Open'}
        </Chip>
        {room.promoted && <Chip><span data-testid="promoted-badge">📣 Promoted</span></Chip>}
        <Chip>👥 {fmtCount(room.hereNow)} here now · {fmtCount(room.total)} total</Chip>
        {room.stageCount > 0 && <Chip>🎙 {fmtCount(room.stageCount)} on stage</Chip>}
      </div>

      {stage.length > 0 && (
        <div style={{ marginTop: 14, padding: '12px 14px 14px', borderRadius: 18, background: 'rgba(var(--ink-rgb),.03)', border: '1px solid rgba(var(--ink-rgb),.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ color: INK, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 18, fontWeight: 600 }}>Stage</span>
            {speaker && (
              <span style={{ color: MUTED, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, display: 'inline-flex', gap: 6, alignItems: 'center', maxWidth: '60%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {speaker.name} <span aria-label="speaking">🎙</span>
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            {stage.map(function(f, i) {
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 52 }}>
                  <div className={f.speaking ? 'lrc-speaking' : undefined} style={{ borderRadius: 12 }}>
                    <AvatarPortrait username={f.name} size={42} isHost={f.role === 'host'} />
                  </div>
                  <span style={{ marginTop: 6, color: INK, fontSize: 11, fontFamily: "'Barlow Condensed',sans-serif", maxWidth: 52, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <span style={{ color: MUTED, fontSize: 9, fontFamily: "'DM Mono',monospace" }}>{ROLE_LABEL[f.role] || 'Guest'}</span>
                </div>
              );
            })}
            {extra > 0 && (
              <div style={{ alignSelf: 'flex-start', width: 42, height: 42, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(var(--gold-rgb),.12)', color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 12 }}>
                +{extra}
              </div>
            )}
          </div>
        </div>
      )}

      <button
        onClick={enter}
        style={{
          marginTop: 16, width: '100%', padding: '15px 18px', borderRadius: 999, border: 'none',
          background: 'linear-gradient(90deg, var(--gold), #E2C46E)', color: 'var(--on-gold)', cursor: 'pointer',
          fontFamily: "'Barlow Condensed',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: .3,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10
        }}
      >
        Enter Room <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
