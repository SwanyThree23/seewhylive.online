'use strict';
// nginx asks /api/hls/authorize about the RAW request line ($request_uri) but
// then serves the NORMALISED path: it decodes %XX, merges "//" and resolves
// "." / "..". "/hls/live/../live/<room>/index.m3u8" was therefore judged as
// room "live" (not gated) and served <room>'s stream. Only canonical paths,
// where both readings agree, get a room id; anything else is refused.

var ROOM_RE = /^\/hls\/(?:live\/)?([A-Za-z0-9_-]{1,64})(?:[\/.]|$)/; // also the flat /hls/<key>.m3u8 layout

// → room id, or null (refuse).
function roomOf(uri) {
  var raw = String(uri || '');
  var q = raw.indexOf('?');
  var p = q >= 0 ? raw.slice(0, q) : raw;
  if (!p || p.length > 512) return null;
  if (/[%\\#\0]/.test(p)) return null;          // encoded or odd characters
  if (p.indexOf('//') >= 0) return null;          // merged by nginx
  var segs = p.split('/');
  for (var i = 0; i < segs.length; i++) if (segs[i] === '.' || segs[i] === '..') return null;
  var m = ROOM_RE.exec(p);
  return m ? m[1] : null;
}

module.exports = { roomOf: roomOf };
