// Parse a "Comic storyboard" remix (server/lib/showRemix.js KINDS.storyboard)
// into { title, panels: [{ n, scene, caption, dialogue, prompt }] }.
export function parseStoryboard(text) {
  var out = { title: '', panels: [] };
  var cur = null;
  String(text || '').split('\n').forEach(function(raw) {
    var l = raw.replace(/\*\*|__/g, '').replace(/^\s*[*_]+|[*_]+\s*$/g, '').trim(); // markdown bold, e.g. **Picture prompt:**
    var m;
    if ((m = /^title\s*:\s*(.+)$/i.exec(l)) && !out.panels.length) { out.title = m[1].trim(); return; }
    if ((m = /^#*\s*panel\s*(\d+)/i.exec(l))) { cur = { n: parseInt(m[1], 10), scene: '', caption: '', dialogue: '', prompt: '' }; out.panels.push(cur); return; }
    if (!cur) return;
    if ((m = /^scene\s*:\s*(.*)$/i.exec(l))) cur.scene = m[1].trim();
    else if ((m = /^caption\s*:\s*(.*)$/i.exec(l))) cur.caption = /^none\.?$/i.test(m[1].trim()) ? '' : m[1].trim();
    else if ((m = /^dialogue\s*:\s*(.*)$/i.exec(l))) cur.dialogue = /^none\.?$/i.test(m[1].trim()) ? '' : m[1].trim();
    else if ((m = /^picture prompt\s*:\s*(.*)$/i.exec(l))) cur.prompt = m[1].trim();
    else if (l && cur.dialogue && !/^#/.test(l)) cur.dialogue += '\n' + l;
  });
  return out;
}

// The comic page download: where each panel goes on one picture.
// Two columns (one for a single panel), square panels, a title band on top.
export function pageLayout(count, width) {
  var W = width || 1600, pad = 40, gutter = 24, head = 120;
  var cols = count <= 1 ? 1 : 2;
  var cell = Math.floor((W - pad * 2 - gutter * (cols - 1)) / cols);
  var rows = Math.ceil(Math.max(count, 0) / cols);
  var cells = [];
  for (var i = 0; i < count; i++) {
    var c = i % cols, r = Math.floor(i / cols);
    cells.push({ x: pad + c * (cell + gutter), y: head + r * (cell + gutter), size: cell });
  }
  return { width: W, height: head + rows * cell + Math.max(rows - 1, 0) * gutter + pad, head: head, cells: cells };
}

// Words split into lines that fit maxWidth, by a measure(text) function.
export function wrapLines(text, maxWidth, measure, maxLines) {
  var words = String(text || '').split(/\s+/).filter(Boolean), lines = [], cur = '';
  words.forEach(function(w) {
    var t = cur ? cur + ' ' + w : w;
    if (measure(t) <= maxWidth || !cur) cur = t; else { lines.push(cur); cur = w; }
  });
  if (cur) lines.push(cur);
  if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '\u2026'; }
  return lines;
}

// "in 5 h", "in 40 min" until a time (ms), from now (ms).
export function untilText(at, now) {
  var m = Math.max(1, Math.round((at - now) / 60000));
  return m >= 60 ? 'in ' + Math.round(m / 60) + ' h' : 'in ' + m + ' min';
}

// The phone-shaped download (1080 x 1920, for Stories, Reels and TikTok):
// panels in a centred grid, a title band on top, and the bottom kept empty
// so captions and the app's own buttons never cover a panel.
export var STORY = { width: 1080, height: 1920, top: 220, safeBottom: 340, pad: 40, gutter: 20 };
export function storyLayout(count) {
  var S = STORY, n = Math.max(count, 0);
  var cols = n <= 1 ? 1 : 2, rows = Math.max(1, Math.ceil(n / cols));
  var room = S.height - S.top - S.safeBottom;
  var size = Math.floor(Math.min((S.width - S.pad * 2 - S.gutter * (cols - 1)) / cols, (room - S.gutter * (rows - 1)) / rows));
  var gridW = cols * size + (cols - 1) * S.gutter, gridH = rows * size + (rows - 1) * S.gutter;
  var x0 = Math.round((S.width - gridW) / 2), y0 = S.top + Math.min(40, Math.round((room - gridH) / 2));
  var cells = [];
  for (var i = 0; i < n; i++) {
    // A lone panel on the last row sits in the middle.
    var lone = cols === 2 && n % 2 === 1 && i === n - 1;
    cells.push({ x: lone ? Math.round((S.width - size) / 2) : x0 + (i % cols) * (size + S.gutter), y: y0 + Math.floor(i / cols) * (size + S.gutter), size: size });
  }
  return { width: S.width, height: S.height, head: S.top, safeTop: S.height - S.safeBottom, cells: cells };
}

// "Printed paper" finish for comic downloads: small, repeatable randomness so
// every hand-drawn line differs but the same comic always looks the same.
export function seeded(seedText) {
  var h = 2166136261;
  var s = String(seedText || 'comic');
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return function () {
    h += 0x6D2B79F5;
    var t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Points around a square, nudged by up to amp so the border looks hand-inked.
// Corners stay within amp of the true corner; each side gets steps points.
export function wobblySquare(x, y, size, rnd, amp, steps) {
  var n = steps || 6, a = amp == null ? 3 : amp, pts = [];
  var j = function () { return (rnd() * 2 - 1) * a; };
  var corners = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
  for (var c = 0; c < 4; c++) {
    var p = corners[c], q = corners[(c + 1) % 4];
    for (var i = 0; i < n; i++) {
      var t = i / n;
      pts.push([p[0] + (q[0] - p[0]) * t + j(), p[1] + (q[1] - p[1]) * t + j()]);
    }
  }
  return pts;
}
// A small tilt (radians) and stroke width per panel, so no two look the same.
export function panelLook(rnd) {
  return { tilt: (rnd() * 2 - 1) * 0.006, width: 6 + rnd() * 3, shadow: 6 + rnd() * 4 };
}
