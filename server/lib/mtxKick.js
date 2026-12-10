'use strict';
// Disconnect whoever is publishing to live/<streamId> on MediaMTX, so a
// rotated (possibly leaked) stream key stops working at once instead of when
// the encoder next reconnects. Uses MediaMTX's control API on loopback
// (deploy/mediamtx.yml: apiAddress 127.0.0.1:9997); /api/rtmp/authorize
// allows "api" actions from loopback only.
//
// Our own loopback publishers (the in-app go-live bridge, rtmp.js) are left
// alone: rotating a key must not cut an in-app broadcast.

var ingestAuth = require('./ingestAuth');

// MediaMTX source type → API collection for get/kick.
var COLLECTION = {
  rtmpConn: 'rtmpconns', rtmpsConn: 'rtmpsconns',
  rtspSession: 'rtspsessions', rtspsSession: 'rtspssessions',
  srtConn: 'srtconns', webRTCSession: 'webrtcsessions'
};

function hostOf(remoteAddr) {
  var s = String(remoteAddr || '');
  var m = s.match(/^\[([^\]]+)\]:\d+$/);
  if (m) return m[1];
  var i = s.lastIndexOf(':');
  return i > 0 && s.indexOf(':') === i ? s.slice(0, i) : s;
}

// opts: { fetch, apiBase, timeoutMs }
// Resolves { kicked: bool, reason } and never rejects.
async function kickPublisher(streamId, opts) {
  opts = opts || {};
  var f = opts.fetch || globalThis.fetch;
  var base = String(opts.apiBase || process.env.MTX_API_URL || 'http://127.0.0.1:9997').replace(/\/+$/, '');
  var timeoutMs = opts.timeoutMs || 3000;
  function req(method, path) {
    var ac = new AbortController();
    var t = setTimeout(function() { ac.abort(); }, timeoutMs);
    return f(base + path, { method: method, signal: ac.signal }).finally(function() { clearTimeout(t); });
  }
  try {
    var pr = await req('GET', '/v3/paths/get/live/' + encodeURIComponent(streamId));
    if (pr.status === 404) return { kicked: false, reason: 'not-publishing' };
    if (!pr.ok) return { kicked: false, reason: 'api-' + pr.status };
    var path = await pr.json();
    var src = path && path.source;
    if (!src || !src.id) return { kicked: false, reason: 'not-publishing' };
    var coll = COLLECTION[src.type];
    if (!coll) return { kicked: false, reason: 'unsupported-source' };
    var cr = await req('GET', '/v3/' + coll + '/get/' + encodeURIComponent(src.id));
    if (cr.status === 404) return { kicked: false, reason: 'not-publishing' };
    if (!cr.ok) return { kicked: false, reason: 'api-' + cr.status };
    var conn = await cr.json();
    if (ingestAuth.isLoopback(hostOf(conn && conn.remoteAddr))) return { kicked: false, reason: 'local-publisher' };
    var kr = await req('POST', '/v3/' + coll + '/kick/' + encodeURIComponent(src.id));
    if (kr.status === 404) return { kicked: false, reason: 'not-publishing' };
    if (!kr.ok) return { kicked: false, reason: 'api-' + kr.status };
    return { kicked: true, reason: 'kicked' };
  } catch (e) {
    return { kicked: false, reason: e && e.name === 'AbortError' ? 'timeout' : 'unreachable' };
  }
}

module.exports = { kickPublisher: kickPublisher, _hostOf: hostOf };
