import React from 'react';

var OCT_CLIP = 'polygon(29% 0%,71% 0%,100% 29%,100% 71%,71% 100%,29% 100%,0% 71%,0% 29%)';

var COLOR_PAIRS = [
  ['#C0392B', '#800020'],
  ['var(--gold)', '#7A4800'],
  ['var(--gold)', '#005048'],
  ['var(--gold)', '#5B0099'],
  ['var(--gold)', '#0033AA'],
  ['#12897C', '#AA3300'],
  ['#5B7FA6', '#005566'],
  ['#FF1493', '#880055'],
  ['var(--gold)', '#335500'],
  ['#12897C', '#663300'],
];

function strHash(s) {
  var h = 5381;
  var i;
  for (i = 0; i < (s ? s.length : 0); i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h & h;
  }
  return Math.abs(h);
}

var RANK_COLORS = { 1: 'var(--gold)', 2: '#C0C0C0', 3: '#CD7F32' };

export default function AvatarPortrait({ username, size, isLive, isHost, rank, showName }) {
  var sz = size || 56;
  var name = username || '?';
  var initial = name.charAt(0).toUpperCase();
  var h = strHash(name);
  var pair = COLOR_PAIRS[h % COLOR_PAIRS.length];
  var accentColor = pair[0];
  var darkColor   = pair[1];
  var bg = 'radial-gradient(ellipse at 35% 25%, ' + 'color-mix(in srgb,' + accentColor + ' 53%,transparent), ' + 'color-mix(in srgb,' + darkColor + ' 40%,transparent), rgba(var(--bg-rgb),.95))';

  var ringColor = rank === 1 ? 'var(--gold)' : (isHost ? '#C0392B' : 'color-mix(in srgb,' + accentColor + ' 53%,transparent)');
  var ringW     = (rank === 1 || isHost) ? 3 : 2;
  var glowSz    = Math.floor(sz / 3);

  return (
    <div style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
      <div style={{
        width: sz,
        height: sz,
        clipPath: OCT_CLIP,
        background: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 0 0 ' + ringW + 'px ' + ringColor + ', 0 0 ' + glowSz + 'px ' + 'color-mix(in srgb,' + accentColor + ' 27%,transparent)',
      }}>
        <span style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: Math.floor(sz * 0.44),
          color: '#fff',
          textShadow: '0 0 10px ' + accentColor + ', 0 0 20px ' + 'color-mix(in srgb,' + accentColor + ' 40%,transparent)',
          lineHeight: 1,
          userSelect: 'none',
        }}>{initial}</span>
      </div>

      {isLive && (
        <div style={{
          position: 'absolute',
          bottom: showName ? 20 : -5,
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#FF1A3C',
          borderRadius: 3,
          padding: '1px 5px',
          fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600,
          fontSize: Math.max(5, Math.floor(sz * 0.1)),
          color: '#fff',
          letterSpacing: 1,
          whiteSpace: 'nowrap',
          zIndex: 2,
        }}>LIVE</div>
      )}

      {rank && rank <= 3 && (
        <div style={{
          position: 'absolute',
          top: -5,
          right: -5,
          width: Math.floor(sz * 0.3),
          height: Math.floor(sz * 0.3),
          borderRadius: '50%',
          background: RANK_COLORS[rank] || 'var(--muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: Math.max(7, Math.floor(sz * 0.13)),
          color: 'var(--bg)',
          fontWeight: 700,
          zIndex: 2,
          border: '1px solid rgba(0,0,0,.5)',
          boxShadow: '0 0 6px ' + (RANK_COLORS[rank] || 'var(--muted)'),
        }}>{'#' + rank}</div>
      )}

      {showName && (
        <div style={{
          fontFamily: "'Barlow Condensed',sans-serif",
          fontWeight: 700,
          fontSize: Math.max(9, Math.floor(sz * 0.18)),
          color: accentColor,
          marginTop: 4,
          maxWidth: sz + 16,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          textAlign: 'center',
        }}>{name}</div>
      )}
    </div>
  );
}
