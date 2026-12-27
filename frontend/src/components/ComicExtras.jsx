import React, { useState } from 'react';
import { pageLayout, storyLayout, wrapLines, untilText } from '../storyboard.js';

// Premium comic pictures: the style picker (with a small preview of each
// style, drawn here in SVG, so it costs nothing), the daily allowance meter,
// and the finished comic page with a one-picture download.

export var STYLE_INFO = {
  bold:       { name: 'Bold comic', blurb: 'Clean outlines, flat colour' },
  manga:      { name: 'Ink & tone', blurb: 'Black and white, screentones' },
  watercolor: { name: 'Watercolour', blurb: 'Soft storybook washes' },
  retro:      { name: 'Pop art', blurb: 'Halftone dots, bright colour' },
  noir:       { name: 'Noir', blurb: 'Deep shadows, high contrast' }
};

// The same little scene (a host at a mic under a lamp) in each style.
function Preview({ id }) {
  var f = 'pv-' + id;
  var P = {
    bold:       { sky: '#7EC8F0', wall: '#FFD166', body: '#EF476F', skin: '#F4C7A1', line: '#111', lw: 3 },
    manga:      { sky: '#fff', wall: '#ddd', body: '#333', skin: '#fff', line: '#111', lw: 2.5 },
    watercolor: { sky: '#BFE3F2', wall: '#F6DDB8', body: '#C58BB8', skin: '#F7D9C4', line: 'rgba(80,60,60,.35)', lw: 1.2 },
    retro:      { sky: '#FFE14D', wall: '#FF4D6D', body: '#2D7FF9', skin: '#FFC9A8', line: '#111', lw: 3.5 },
    noir:       { sky: '#111', wall: '#2a2a2a', body: '#000', skin: '#ddd', line: '#000', lw: 2 }
  }[id] || {};
  return (
    <svg viewBox="0 0 80 60" width="100%" height="100%" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <pattern id={f + '-dots'} width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r={id === 'retro' ? 1.1 : .7} fill={id === 'retro' ? 'rgba(0,0,0,.25)' : 'rgba(0,0,0,.35)'} /></pattern>
        <filter id={f + '-soft'}><feGaussianBlur stdDeviation=".9" /></filter>
        <radialGradient id={f + '-lamp'} cx=".7" cy=".05" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".5" stopColor="#fff" stopOpacity=".15" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
      </defs>
      <g filter={id === 'watercolor' ? 'url(#' + f + '-soft)' : undefined}>
        <rect width="80" height="60" fill={P.sky} />
        <rect y="34" width="80" height="26" fill={P.wall} />
        {(id === 'manga' || id === 'retro') && <rect y="34" width="80" height="26" fill={'url(#' + f + '-dots)'} />}
        <path d="M22 60 C22 42 48 42 48 60 Z" fill={P.body} stroke={P.line} strokeWidth={P.lw} />
        <circle cx="35" cy="30" r="9" fill={P.skin} stroke={P.line} strokeWidth={P.lw} />
        <rect x="52" y="30" width="5" height="12" rx="2.5" fill={id === 'noir' ? '#555' : '#444'} stroke={P.line} strokeWidth={P.lw * .6} />
        <line x1="54.5" y1="42" x2="54.5" y2="60" stroke={P.line} strokeWidth={P.lw * .8} />
      </g>
      {id === 'noir' && <rect width="80" height="60" fill={'url(#' + f + '-lamp)'} />}
      {id === 'noir' && <path d="M0 0 L80 0 L80 60 L58 60 L30 0 Z" fill="rgba(0,0,0,.35)" />}
      <rect x="1" y="1" width="78" height="58" fill="none" stroke="#111" strokeWidth="2" />
    </svg>
  );
}

export function StylePicker({ styles, value, onChange, disabled }) {
  var list = (styles && styles.length ? styles : Object.keys(STYLE_INFO)).filter(function(s) { return STYLE_INFO[s]; });
  return (
    <div role="radiogroup" aria-label="Picture style" data-testid="comic-styles"
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(104px,1fr))', gap: 8 }}>
      {list.map(function(s) {
        var on = s === value;
        return (
          <button key={s} type="button" role="radio" aria-checked={on} data-testid={'comic-style-' + s} disabled={disabled}
            onClick={function() { onChange(s); }}
            style={{ padding: 6, borderRadius: 10, cursor: disabled ? 'default' : 'pointer', textAlign: 'left', background: on ? 'rgba(var(--gold-rgb),.12)' : 'var(--bg)',
              border: '2px solid ' + (on ? 'var(--gold)' : 'rgba(127,127,127,.25)'), color: 'var(--text)' }}>
            <div style={{ aspectRatio: '4 / 3', borderRadius: 6, overflow: 'hidden' }}><Preview id={s} /></div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 5 }}>{STYLE_INFO[s].name}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.3 }}>{STYLE_INFO[s].blurb}</div>
          </button>
        );
      })}
    </div>
  );
}

// How many comics are left today, as a row of dots plus words.
export function CostMeter({ used, perDay, freesAt, maxPanels, now }) {
  var left = Math.max(0, perDay - used);
  var dots = Math.min(perDay, 10);
  return (
    <div data-testid="comic-meter" role="group" aria-label={left + ' of ' + perDay + ' comics left today'}
      style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} aria-hidden="true">
        {Array.from({ length: dots }, function(_, i) {
          var spent = i < used;
          return <span key={i} style={{ width: 14, height: 14, borderRadius: 7, background: spent ? 'rgba(127,127,127,.25)' : 'var(--gold)', border: '1.5px solid ' + (spent ? 'rgba(127,127,127,.35)' : 'var(--gold)') }} />;
        })}
        <span style={{ marginLeft: 6, fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{left} of {perDay} left today</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
        Each comic is up to {maxPanels || 6} pictures and uses 1.
        {left === 0 && freesAt ? ' The next one frees up ' + untilText(freesAt, now || Date.now()) + '.' : ''}
        {left > 0 && used > 0 && freesAt ? ' One comes back ' + untilText(freesAt, now || Date.now()) + '.' : ''}
      </div>
    </div>
  );
}

function bubble(ctx, x, y, w, lines, lh, fill) {
  var h = lines.length * lh + 20;
  ctx.fillStyle = fill; ctx.strokeStyle = '#111'; ctx.lineWidth = 4;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 18); else ctx.rect(x, y, w, h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#111';
  lines.forEach(function(l, i) { ctx.fillText(l, x + 16, y + 12 + lh * (i + 1) - 8); });
  return h;
}

// Draws the whole page (pictures, captions, the first line of speech) on a canvas → PNG blob.
// format: 'page' (square-ish sheet) or 'story' (1080 x 1920, bottom kept clear for captions).
export function renderPage(title, panels, images, format) {
  return new Promise(function(resolve, reject) {
    var story = format === 'story';
    var L = story ? storyLayout(panels.length) : pageLayout(panels.length);
    var cv = document.createElement('canvas');
    cv.width = L.width; cv.height = L.height;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L.width, L.height);
    ctx.fillStyle = '#111'; ctx.textBaseline = 'alphabetic';
    if (story) {
      // Title centred and wrapped inside the top band.
      ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center';
      var tl = wrapLines(String(title || 'My comic').slice(0, 60), L.width - 120, function(t) { return ctx.measureText(t).width; }, 2);
      tl.forEach(function(l, i) { ctx.fillText(l, L.width / 2, 110 + i * 72 - (tl.length - 1) * 30); });
      ctx.textAlign = 'left';
    } else {
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.fillText(String(title || 'My comic').slice(0, 40), 40, 88);
    }
    panels.forEach(function(p, i) {
      var c = L.cells[i], img = images[i];
      ctx.fillStyle = '#eee'; ctx.fillRect(c.x, c.y, c.size, c.size);
      if (img) ctx.drawImage(img, c.x, c.y, c.size, c.size);
      ctx.strokeStyle = '#111'; ctx.lineWidth = 8; ctx.strokeRect(c.x, c.y, c.size, c.size);
      var k = Math.max(.6, c.size / 748); // text size follows the panel size
      ctx.font = 'bold ' + Math.round(30 * k) + 'px system-ui, sans-serif';
      var measure = function(t) { return ctx.measureText(t).width; };
      if (p.caption) bubble(ctx, c.x + 14, c.y + 14, c.size * .72, wrapLines(p.caption, c.size * .72 - 32, measure, 3), Math.round(38 * k), '#FFF3C4');
      var say = (p.dialogue || '').split('\n')[0];
      if (say) {
        ctx.font = Math.round(28 * k) + 'px system-ui, sans-serif';
        var lines = wrapLines(say, c.size * .8 - 32, measure, 3);
        var lh = Math.round(36 * k);
        bubble(ctx, c.x + c.size * .18, c.y + c.size - 24 - (lines.length * lh + 20), c.size * .8 - 14, lines, lh, '#fff');
      }
    });
    cv.toBlob(function(b) { if (b) resolve(b); else reject(new Error('Could not make the picture')); }, 'image/png');
  });
}

// The drawn comic as a page: panels in a grid with gutters, captions and the
// first speech bubble on top of each picture.
// Fix one panel: say what's wrong; everything else stays the same.
function FixBox({ n, left, onFix, onClose }) {
  var [note, setNote] = useState('');
  var [busy, setBusy] = useState(false);
  var go = function(e) {
    if (e) e.preventDefault();
    if (note.trim().length < 3 || busy) return;
    setBusy(true);
    onFix(n, note.trim()).then(function(ok) { setBusy(false); if (ok) onClose(); });
  };
  return (
    <form onSubmit={go} data-testid="comic-fix-box" style={{ gridColumn: '1 / -1', background: '#FFF8E1', border: '2px solid #111', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, color: '#111' }}>
      <label htmlFor={'fix-' + n} style={{ fontSize: 13, fontWeight: 700 }}>What should change in panel {n}?</label>
      <input id={'fix-' + n} data-testid="comic-fix-input" value={note} maxLength={200} autoFocus onChange={function(e) { setNote(e.target.value); }}
        placeholder="e.g. make the jacket deep red, not pink"
        style={{ minHeight: 44, padding: '0 10px', borderRadius: 8, border: '1px solid #999', fontSize: 15, background: '#fff', color: '#111' }} />
      <div style={{ fontSize: 12, color: '#555' }}>Say exactly what looks wrong. The scene, style and the other panels stay the same. {left} fix{left === 1 ? '' : 'es'} left for this comic, free.</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" data-testid="comic-fix-go" disabled={busy || note.trim().length < 3}
          style={{ flex: 1, minHeight: 44, borderRadius: 8, border: 'none', background: '#111', color: '#fff', fontWeight: 700, fontSize: 14, cursor: busy ? 'wait' : 'pointer', opacity: note.trim().length < 3 ? .5 : 1 }}>
          {busy ? 'Redrawing panel ' + n + '…' : 'Redraw panel ' + n}
        </button>
        <button type="button" onClick={onClose} style={{ minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid #999', background: 'transparent', color: '#111', fontSize: 14, cursor: 'pointer' }}>Cancel</button>
      </div>
    </form>
  );
}

export function ComicPage({ title, panels, pics, onDownload, busy, fixesLeft, onFix }) {
  // onDownload(format): 'page' or 'story'
  var [fixing, setFixing] = useState(0);
  return (
    <div data-testid="comic-page" style={{ background: '#fff', border: '3px solid #111', borderRadius: 6, padding: 10 }}>
      {title && <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, letterSpacing: 1, color: '#111', margin: '0 2px 8px' }}>{title}</div>}
      {onFix && fixesLeft > 0 && <div style={{ fontSize: 12, color: '#555', margin: '-4px 2px 8px' }}>Something off in one panel? Tap ✏️ on it to fix just that panel ({fixesLeft} left).</div>}
      <div style={{ display: 'grid', gridTemplateColumns: panels.length <= 1 ? '1fr' : '1fr 1fr', gap: 8 }}>
        {panels.map(function(p) {
          var say = (p.dialogue || '').split('\n')[0];
          return (
            <figure key={p.n} data-testid="comic-page-panel" style={{ margin: 0, position: 'relative', aspectRatio: '1 / 1', border: '3px solid #111', background: '#eee', overflow: 'hidden' }}>
              {pics[p.n] ? <img src={pics[p.n]} alt={'Panel ' + p.n + ': ' + p.scene} data-testid="storyboard-picture" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                : <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#666', padding: 10, textAlign: 'center' }}>Panel {p.n}: not drawn yet</div>}
              {p.caption && <div style={{ position: 'absolute', left: 6, top: 6, maxWidth: fixesLeft > 0 && onFix ? 'calc(100% - 84px)' : 'calc(100% - 46px)', background: '#FFF3C4', color: '#111', border: '2px solid #111', padding: '3px 6px', fontSize: 11, fontWeight: 700, lineHeight: 1.3 }}>{p.caption}</div>}
              {say && <figcaption style={{ position: 'absolute', right: 6, bottom: 6, maxWidth: '80%', background: '#fff', color: '#111', border: '2px solid #111', borderRadius: 12, padding: '4px 8px', fontSize: 11, lineHeight: 1.3 }}>{say}</figcaption>}
              {pics[p.n] && onFix && fixesLeft > 0 && (
                <button type="button" data-testid="comic-fix-open" onClick={function() { setFixing(fixing === p.n ? 0 : p.n); }} aria-label={'Fix panel ' + p.n}
                  style={{ position: 'absolute', right: 40, top: 6, minWidth: 28, minHeight: 28, borderRadius: 14, border: 'none', background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 13, cursor: 'pointer' }}>✏️</button>
              )}
              {pics[p.n] && <a href={pics[p.n]} download={'comic-panel-' + p.n + '.png'} aria-label={'Download panel ' + p.n} style={{ position: 'absolute', right: 6, top: 6, minWidth: 28, minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 13, borderRadius: 14, textDecoration: 'none' }}>⬇</a>}
            </figure>
          );
        }).reduce(function(acc, el, i) {
          acc.push(el);
          var p = panels[i];
          // The fix box opens under the row holding that panel.
          var rowEnd = panels.length <= 1 || i % 2 === 1 || i === panels.length - 1;
          var inRow = fixing && (panels.length <= 1 ? fixing === p.n : (fixing === p.n || (i % 2 === 1 && panels[i - 1] && fixing === panels[i - 1].n)));
          if (rowEnd && inRow) acc.push(<FixBox key={'fix-' + fixing} n={fixing} left={fixesLeft} onFix={onFix} onClose={function() { setFixing(0); }} />);
          return acc;
        }, [])}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" data-testid="comic-page-download" onClick={function() { onDownload('page'); }} disabled={!!busy}
          style={{ flex: '1 1 150px', minHeight: 44, borderRadius: 10, border: 'none', background: '#111', color: '#fff', fontSize: 15, fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}>
          {busy === 'page' ? 'Making the page…' : '⬇ Whole page'}
        </button>
        <button type="button" data-testid="comic-story-download" onClick={function() { onDownload('story'); }} disabled={!!busy}
          style={{ flex: '1 1 150px', minHeight: 44, borderRadius: 10, border: '2px solid #111', background: '#fff', color: '#111', fontSize: 15, fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}>
          {busy === 'story' ? 'Making it…' : '📱 For Stories & Reels'}
        </button>
      </div>
      <div style={{ fontSize: 11, color: '#666', marginTop: 6 }}>Stories &amp; Reels: 1080 × 1920, with the bottom left clear for your captions.</div>
    </div>
  );
}

// Style card: fine-tune dials on top of the main style, plus one subtle guest
// style. Tap a chosen value again to leave that dial to the style.
export var DIAL_INFO = {
  lines:   { name: 'Lines',   opts: { none: 'None', thin: 'Thin', thick: 'Thick' } },
  colours: { name: 'Colours', opts: { full: 'Full colour', limited: '3–4 colours', mono: 'B&W + 1' } },
  light:   { name: 'Light',   opts: { soft: 'Soft', dramatic: 'Dramatic', glow: 'Neon glow' } },
  texture: { name: 'Texture', opts: { smooth: 'Smooth', paper: 'Paper', grain: 'Film grain' } }
};
export function cardSummary(style, card) {
  var c = card || {}, bits = [STYLE_INFO[style] ? STYLE_INFO[style].name : style];
  Object.keys(DIAL_INFO).forEach(function(d) { if (c[d] && DIAL_INFO[d].opts[c[d]]) bits.push(DIAL_INFO[d].opts[c[d]].toLowerCase() + (d === 'lines' ? ' lines' : d === 'light' ? ' light' : '')); });
  if (c.guest && STYLE_INFO[c.guest]) bits.push('a touch of ' + STYLE_INFO[c.guest].name);
  return bits.join(' · ');
}
export function StyleCard({ style, card, onChange, disabled }) {
  var [open, setOpen] = useState(false);
  var c = card || {};
  var set = function(k, v) { var n = Object.assign({}, c); if (!v || n[k] === v) delete n[k]; else n[k] = v; onChange(n); };
  var count = Object.keys(c).length;
  var chip = function(on) {
    return { minHeight: 36, padding: '0 10px', borderRadius: 18, fontSize: 13, cursor: disabled ? 'default' : 'pointer',
      border: '1.5px solid ' + (on ? 'var(--gold)' : 'rgba(127,127,127,.3)'), background: on ? 'rgba(var(--gold-rgb),.15)' : 'var(--bg)', color: 'var(--text)', fontWeight: on ? 700 : 500 };
  };
  return (
    <div data-testid="comic-style-card" style={{ border: '1px solid rgba(127,127,127,.25)', borderRadius: 10, padding: '8px 10px', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
      <button type="button" data-testid="comic-card-toggle" aria-expanded={open} onClick={function() { setOpen(!open); }}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, minHeight: 36, color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>🎛 Fine-tune{count ? ' (' + count + ')' : ''}</span>
        <span style={{ flex: 1, minWidth: 0, contain: 'inline-size', fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cardSummary(style, c)}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
          {Object.keys(DIAL_INFO).map(function(d) {
            return (
              <div key={d} role="radiogroup" aria-label={DIAL_INFO[d].name}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 4 }}>{DIAL_INFO[d].name}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {Object.keys(DIAL_INFO[d].opts).map(function(v) {
                    return <button key={v} type="button" role="radio" aria-checked={c[d] === v} data-testid={'comic-dial-' + d + '-' + v} disabled={disabled}
                      onClick={function() { set(d, v); }} style={chip(c[d] === v)}>{DIAL_INFO[d].opts[v]}</button>;
                  })}
                </div>
              </div>
            );
          })}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 4 }}>A subtle touch of another style</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {Object.keys(STYLE_INFO).filter(function(s) { return s !== style; }).map(function(s) {
                return <button key={s} type="button" data-testid={'comic-guest-' + s} aria-pressed={c.guest === s} disabled={disabled}
                  onClick={function() { set('guest', s); }} style={chip(c.guest === s)}>{STYLE_INFO[s].name}</button>;
              })}
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Leave a row empty to let the style decide. Your card is saved for your next comic, so a series stays the same.</div>
          {count > 0 && <button type="button" onClick={function() { onChange({}); }} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', color: 'var(--muted)', textDecoration: 'underline', fontSize: 13, cursor: 'pointer', padding: 0 }}>Clear fine-tuning</button>}
        </div>
      )}
    </div>
  );
}
