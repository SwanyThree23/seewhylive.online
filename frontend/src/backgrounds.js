// Stage backgrounds: a library of original backgrounds generated from code
// (no image files, nothing to license). Each one renders two ways from the
// same spec: as CSS for the stage everyone sees, and onto a canvas for the
// program feed (restreams and recordings). The chosen one is room state
// ('stageBg'), so the whole room switches together.

export var PALETTES = [
  { id: 'ember',    name: 'Ember',    c: ['#2a0a05', '#7a1f0c', '#ff7a3d'] },
  { id: 'dusk',     name: 'Dusk',     c: ['#160b2e', '#4b1d6b', '#ff5fa2'] },
  { id: 'ocean',    name: 'Ocean',    c: ['#021627', '#0b4a6f', '#3fc1e0'] },
  { id: 'forest',   name: 'Forest',   c: ['#06170d', '#18492a', '#7fd18b'] },
  { id: 'gold',     name: 'Gold',     c: ['#171003', '#5c4108', '#ffc94a'] },
  { id: 'berry',    name: 'Berry',    c: ['#1d0414', '#6e0f45', '#ff4f8b'] },
  { id: 'steel',    name: 'Steel',    c: ['#0c1117', '#2c3a48', '#9fb4c8'] },
  { id: 'mint',     name: 'Mint',     c: ['#04201d', '#0f5c52', '#7af0d5'] },
  { id: 'violet',   name: 'Violet',   c: ['#0e0820', '#33208a', '#a58bff'] },
  { id: 'clay',     name: 'Clay',     c: ['#1f120c', '#6b3b26', '#e9a27a'] },
  { id: 'paper',    name: 'Paper',    c: ['#f6f1e7', '#e6dccb', '#c9b79c'] },
  { id: 'sky',      name: 'Sky',      c: ['#eaf4fb', '#b9dcf2', '#6fb3e0'] }
];

export var STYLES = [
  { id: 'soft',    name: 'Soft' },
  { id: 'spot',    name: 'Spotlight' },
  { id: 'glow',    name: 'Glow' },
  { id: 'lines',   name: 'Lines' },
  { id: 'dots',    name: 'Dots' }
];

export var CATEGORIES = [
  { id: 'all', name: 'All' },
  { id: 'dark', name: 'Dark' },
  { id: 'light', name: 'Light' },
  { id: 'soft', name: 'Gradients' },
  { id: 'spot', name: 'Spotlights' },
  { id: 'glow', name: 'Glows' },
  { id: 'pattern', name: 'Patterns' }
];

function light(p) { return p.id === 'paper' || p.id === 'sky'; }

export var BACKGROUNDS = (function () {
  var out = [];
  PALETTES.forEach(function (p) {
    STYLES.forEach(function (s) {
      out.push({ id: p.id + '-' + s.id, name: p.name + ' ' + s.name, palette: p.id, style: s.id, colors: p.c, light: light(p) });
    });
  });
  return out;
}());

var BY_ID = {};
BACKGROUNDS.forEach(function (b) { BY_ID[b.id] = b; });
export var AI_RE = /^ai-[a-f0-9]{16}$/;
// AI backgrounds are images the server made for a host (aiBackgroundRoutes).
export function aiBackground(id, prompt) {
  return { id: id, name: prompt ? String(prompt).slice(0, 40) : 'AI background', style: 'image', url: '/api/ai-backgrounds/' + id + '.png', colors: ['#111111', '#1c1c1c', '#333333'], light: false, ai: true };
}
export function bgById(id) {
  if (!id) return null;
  if (BY_ID[id]) return BY_ID[id];
  return AI_RE.test(id) ? aiBackground(id) : null;
}
export var ID_RE = /^[a-z]+-[a-z]+$/;

export function inCategory(b, cat) {
  if (!cat || cat === 'all') return true;
  if (cat === 'dark') return !b.light;
  if (cat === 'light') return b.light;
  if (cat === 'pattern') return b.style === 'lines' || b.style === 'dots';
  return b.style === cat;
}

export function search(list, q) {
  var t = String(q || '').trim().toLowerCase();
  if (!t) return list;
  return list.filter(function (b) { return b.name.toLowerCase().indexOf(t) >= 0; });
}

function hexA(hex, a) {
  var h = hex.replace('#', '');
  var n = parseInt(h, 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

// CSS for a stage element. Always a full style object so switching from a
// pattern to a plain gradient clears the old size/position.
export function styleFor(b) {
  if (!b) return { backgroundImage: 'none', backgroundSize: 'auto', backgroundColor: '' };
  if (b.style === 'image') return { backgroundColor: '#111', backgroundImage: 'url("' + b.url + '")', backgroundSize: 'cover', backgroundPosition: 'center' };
  var c = b.colors;
  var base = 'linear-gradient(160deg,' + c[0] + ' 0%,' + c[1] + ' 100%)';
  if (b.style === 'soft') return { backgroundColor: c[0], backgroundImage: 'linear-gradient(135deg,' + c[0] + ' 0%,' + c[1] + ' 60%,' + hexA(c[2], 0.55) + ' 100%)', backgroundSize: 'cover' };
  if (b.style === 'spot') return { backgroundColor: c[0], backgroundImage: 'radial-gradient(ellipse 70% 60% at 50% 0%,' + hexA(c[2], 0.55) + ' 0%,' + hexA(c[1], 0.6) + ' 45%,' + c[0] + ' 100%)', backgroundSize: 'cover' };
  if (b.style === 'glow') return {
    backgroundColor: c[0],
    backgroundImage: 'radial-gradient(circle at 18% 25%,' + hexA(c[2], 0.45) + ' 0%,transparent 40%),radial-gradient(circle at 82% 70%,' + hexA(c[1], 0.9) + ' 0%,transparent 45%),radial-gradient(circle at 60% 10%,' + hexA(c[2], 0.25) + ' 0%,transparent 35%),' + base,
    backgroundSize: 'cover'
  };
  if (b.style === 'lines') return { backgroundColor: c[0], backgroundImage: 'repeating-linear-gradient(135deg,' + hexA(c[2], 0.12) + ' 0 2px,transparent 2px 22px),' + base, backgroundSize: 'auto, cover' };
  // dots
  return { backgroundColor: c[0], backgroundImage: 'radial-gradient(' + hexA(c[2], 0.22) + ' 1.5px,transparent 1.6px),' + base, backgroundSize: '22px 22px, cover' };
}

// The same background on a canvas (program feed). W×H in pixels.
var images = {};
function imageFor(url) {
  if (typeof Image === 'undefined') return null;
  var im = images[url];
  if (!im) { im = images[url] = new Image(); im.decoding = 'async'; im.src = url; }
  return im.complete && im.naturalWidth ? im : null;
}

// Returns false when there's nothing to paint yet (an image still loading):
// the caller fills a plain colour and tries again next frame.
export function paint(ctx, b, W, H) {
  if (!b) return false;
  if (b.style === 'image') {
    var im = imageFor(b.url);
    if (!im) return false;
    var s = Math.max(W / im.naturalWidth, H / im.naturalHeight);
    var w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
    return true;
  }
  var c = b.colors;
  var g;
  var fillBase = function () {
    g = ctx.createLinearGradient(0, 0, W * 0.34, H);
    g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  };
  var blob = function (x, y, r, color, a) {
    var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, hexA(color, a)); rg.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  };
  ctx.save();
  if (b.style === 'soft') {
    g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, hexA(c[2], 0.55));
    ctx.fillStyle = c[0]; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else if (b.style === 'spot') {
    ctx.fillStyle = c[0]; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, 0); ctx.scale(1, (0.6 * H) / (0.7 * W));
    var sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.7 * W);
    sg.addColorStop(0, hexA(c[2], 0.55)); sg.addColorStop(0.45, hexA(c[1], 0.6)); sg.addColorStop(1, hexA(c[0], 0));
    ctx.fillStyle = sg; ctx.fillRect(-W, 0, 2 * W, H * 3);
  } else if (b.style === 'glow') {
    fillBase();
    var m = Math.max(W, H);
    blob(0.6 * W, 0.1 * H, 0.35 * m, c[2], 0.25);
    blob(0.82 * W, 0.7 * H, 0.45 * m, c[1], 0.9);
    blob(0.18 * W, 0.25 * H, 0.4 * m, c[2], 0.45);
  } else if (b.style === 'lines') {
    fillBase();
    ctx.strokeStyle = hexA(c[2], 0.12); ctx.lineWidth = 2 * (W / 1280);
    var step = 22 * Math.SQRT2 * (W / 1280);
    for (var x = -H; x < W + H; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke(); }
  } else {
    fillBase();
    ctx.fillStyle = hexA(c[2], 0.22);
    var d = 22 * (W / 1280), r = 1.5 * (W / 1280);
    for (var y = d / 2; y < H; y += d) for (var x2 = d / 2; x2 < W; x2 += d) { ctx.beginPath(); ctx.arc(x2, y, r, 0, 6.2832); ctx.fill(); }
  }
  ctx.restore();
  return true;
}
