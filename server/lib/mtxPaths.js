'use strict';
// What MediaMTX is serving right now, for the admin Rooms Manager. MediaMTX's
// control API only listens on the server itself (deploy/mediamtx.yml:
// apiAddress 127.0.0.1:9997), so the browser asks us and we ask it.
// Only safe fields go back: never query strings (they carry ?key=), remote
// addresses or reader ids.

function safePath(p) {
  var src = p && p.source;
  return {
    name: String((p && p.name) || '').slice(0, 120),
    ready: !!(p && p.ready),
    readyTime: (p && p.readyTime) || null,
    source: src && src.type ? String(src.type) : null,
    tracks: Array.isArray(p && p.tracks) ? p.tracks.map(function(t) { return String(t).slice(0, 20); }).slice(0, 8) : [],
    readers: Array.isArray(p && p.readers) ? p.readers.length : 0,
    bytesReceived: Number(p && p.bytesReceived) || 0,
    bytesSent: Number(p && p.bytesSent) || 0,
  };
}

// opts: { fetch, apiBase, timeoutMs }. Resolves { ok, paths } or { ok:false, reason }; never rejects.
async function listPaths(opts) {
  opts = opts || {};
  var f = opts.fetch || globalThis.fetch;
  var base = String(opts.apiBase || process.env.MTX_API_URL || 'http://127.0.0.1:9997').replace(/\/+$/, '');
  var ac = new AbortController();
  var t = setTimeout(function() { ac.abort(); }, opts.timeoutMs || 3000);
  try {
    var r = await f(base + '/v3/paths/list?itemsPerPage=200', { signal: ac.signal });
    if (!r.ok) return { ok: false, reason: 'api-' + r.status };
    var d = await r.json();
    var items = Array.isArray(d && d.items) ? d.items : [];
    return { ok: true, paths: items.slice(0, 200).map(safePath) };
  } catch (e) {
    return { ok: false, reason: e && e.name === 'AbortError' ? 'timeout' : 'unreachable' };
  } finally { clearTimeout(t); }
}

module.exports = { listPaths: listPaths, safePath: safePath };
