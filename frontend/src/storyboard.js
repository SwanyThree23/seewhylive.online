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
