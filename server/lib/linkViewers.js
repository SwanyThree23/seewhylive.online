'use strict';
// Who is watching through the watch link (/embed/<room>), for the host's
// share row. Viewers are anonymous: the player sends a random per-tab id,
// a device kind and the site it is embedded on. No IPs, no names, no
// user agents are kept, and nothing is written to disk.

var VIEWER_RE = /^[a-f0-9]{16,32}$/;
var DEVICES = { phone: 1, tablet: 1, desktop: 1, tv: 1 };

// "https://blog.example.com/post" -> "blog.example.com"; anything odd -> null.
function siteOf(v) {
  if (!v) return null;
  try {
    var u = new URL(String(v));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    var h = u.hostname.toLowerCase();
    return /^[a-z0-9.-]{1,253}$/.test(h) ? h : null;
  } catch (e) { return null; }
}

function create(opts) {
  opts = opts || {};
  var now = opts.now || Date.now;
  var ttlMs = opts.ttlMs || 45000;
  var maxPerRoom = opts.maxPerRoom || 2000;
  var rooms = new Map(); // roomId -> Map(viewerId -> { since, seen, device, via, n })
  var counter = new Map(); // roomId -> next viewer number

  function prune(roomId) {
    var m = rooms.get(roomId);
    if (!m) return null;
    var cut = now() - ttlMs;
    m.forEach(function(v, id) { if (v.seen < cut) m.delete(id); });
    if (!m.size) { rooms.delete(roomId); counter.delete(roomId); return null; }
    return m;
  }

  // -> true when recorded.
  function seen(roomId, viewerId, meta) {
    if (!VIEWER_RE.test(String(viewerId || ''))) return false;
    meta = meta || {};
    var m = prune(roomId) || new Map();
    var v = m.get(viewerId);
    if (!v) {
      if (m.size >= maxPerRoom) return false;
      var n = (counter.get(roomId) || 0) + 1;
      counter.set(roomId, n);
      v = { since: now(), n: n };
      m.set(viewerId, v);
      rooms.set(roomId, m);
    }
    v.seen = now();
    v.device = DEVICES[meta.device] ? meta.device : 'desktop';
    v.via = siteOf(meta.via);
    return true;
  }

  function left(roomId, viewerId) {
    var m = rooms.get(roomId);
    if (m) m.delete(String(viewerId || ''));
    prune(roomId);
  }

  // What the host sees: newest first, no ids that could be replayed.
  function list(roomId, limit) {
    var m = prune(roomId);
    if (!m) return { count: 0, viewers: [] };
    var t = now();
    var out = [];
    m.forEach(function(v) {
      out.push({ n: v.n, label: 'Viewer ' + v.n, device: v.device, via: v.via, watchingMs: t - v.since });
    });
    out.sort(function(a, b) { return b.n - a.n; });
    return { count: out.length, viewers: out.slice(0, limit || 12) };
  }

  function count(roomId) { var m = prune(roomId); return m ? m.size : 0; }

  return { seen: seen, left: left, list: list, count: count };
}

module.exports = { create: create, siteOf: siteOf, VIEWER_RE: VIEWER_RE };
