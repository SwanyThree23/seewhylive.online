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
    var line = { ts: now(), text: text, lang: cleanLang(data.lang) };
    r.lang = line.lang;
    r.lines.push(line);
    if (r.lines.length > max) r.lines.splice(0, r.lines.length - max);
    return line;
  }

  function history(roomId) {
    var r = rooms.get(roomId);
    return { lines: r ? r.lines.slice() : [], lang: r ? r.lang : null, truncated: !!(r && r.lines.length >= max) };
  }

  function drop(roomId) { rooms.delete(roomId); }

  return { add: add, history: history, drop: drop, size: function () { return rooms.size; } };
}

module.exports = { create: create, cleanLang: cleanLang, cleanText: cleanText };
