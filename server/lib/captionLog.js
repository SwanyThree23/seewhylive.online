'use strict';
// Per-room caption history, so anyone who joins late can read or download
// the whole transcript. In memory only; dropped when the room ends.

var LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;

function cleanLang(l) {
  var s = String(l || '').trim();
  return LANG_RE.test(s) ? s : 'en-US';
}

function cleanText(t) {
  return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

function create(opts) {
  opts = opts || {};
  var max = opts.max || 3000;
  var now = opts.now || Date.now;
  var rooms = new Map(); // roomId → { lines: [], lang }

  function add(roomId, data) {
    var text = cleanText(data && data.text);
    if (!roomId || !text) return null;
    var r = rooms.get(roomId);
    if (!r) { r = { lines: [], lang: 'en-US' }; rooms.set(roomId, r); }
    // ts: only the server's own transcriber passes one (when the audio was spoken).
    var t = now();
    var line = { ts: typeof data.ts === 'number' && data.ts > 0 && data.ts <= t ? data.ts : t, text: text, lang: cleanLang(data.lang) };
    // Silent: auto-transcribe with captions off. Kept for the host's saved
    // transcript (history(id, { all: true })), never shown to viewers.
    if (data.silent) line.silent = true;
    r.lang = line.lang;
    r.lines.push(line);
    if (r.lines.length > max) r.lines.splice(0, r.lines.length - max);
    return line;
  }

  function history(roomId, o) {
    var r = rooms.get(roomId);
    var all = !!(o && o.all);
    var lines = r ? r.lines.filter(function (l) { return all || !l.silent; }).map(function (l) { return { ts: l.ts, text: l.text, lang: l.lang }; }) : [];
    return { lines: lines, lang: r ? r.lang : null, truncated: !!(r && r.lines.length >= max) };
  }

  function drop(roomId) { rooms.delete(roomId); }

  return { add: add, history: history, drop: drop, size: function () { return rooms.size; } };
}

module.exports = { create: create, cleanLang: cleanLang, cleanText: cleanText };
