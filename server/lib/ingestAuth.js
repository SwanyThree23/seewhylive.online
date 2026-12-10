'use strict';
// MediaMTX HTTP auth decisions for RTMP ingest (deploy/mediamtx.yml →
// authMethod: http → POST /api/rtmp/authorize).
//
// MediaMTX posts {ip, user, password, token, action, path, protocol, id,
// query, userAgent} for every action and allows it only on a 2xx reply.
// Canonical encoder setup (OBS etc.):
//   Server:     rtmp://<host>/live
//   Stream key: <streamId>?key=<secret>
// so the public path is live/<streamId> (a UUID) and the secret travels
// only in the query string — never in the path, HLS folder or URLs.

var crypto = require('crypto');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PATH_RE = /^live\/([0-9a-f-]{36})$/i;
var KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;
var LOCAL_ONLY_ACTIONS = { api: 1, metrics: 1, pprof: 1 };
var OPEN_ACTIONS = { read: 1, playback: 1 };

function isLoopback(ip) {
  var s = String(ip || '').trim();
  if (s.indexOf('::ffff:') === 0) s = s.slice(7);
  return s === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s);
}

function safeEqual(a, b) {
  var ba = Buffer.from(String(a || ''));
  var bb = Buffer.from(String(b || ''));
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Pull streamId + key out of a MediaMTX body. Also accepts the legacy
// {name, query} shape the old hook used.
function parseRequest(body) {
  var b = body || {};
  var path = String(b.path || b.name || '').replace(/^\/+/, '');
  var action = String(b.action || 'publish');
  var m = path.match(PATH_RE);
  var streamId = m && UUID_RE.test(m[1]) ? m[1].toLowerCase() : null;
  var key = '';
  try { key = new URLSearchParams(String(b.query || '')).get('key') || ''; } catch (e) { key = ''; }
  // Some encoders send the secret as RTMP/RTSP password instead of ?key=.
  if (!key && b.password) key = String(b.password);
  return { action: action, path: path, streamId: streamId, key: key, ip: String(b.ip || '') };
}

// lookupKey(streamId) → Promise<string|null> (the stream's stream_key)
// opts.isGated(streamId) → bool: the room is private, paid or subscribers-only.
// opts.readTokenOk(streamId, token) → bool: a signed embed token (?t=).
// opts.personalKeyOwner(streamId, key) → userId|null: a personal ingest key
//   whose owner hosts this room (lib/personalIngest.js).
// Resolves { allow: bool, reason: string, streamId }.
async function decide(body, lookupKey, opts) {
  opts = opts || {};
  var r = parseRequest(body);
  if (OPEN_ACTIONS[r.action]) {
    // Local readers (the HLS muxer's own server, Guest Destinations relays)
    // always; remote players only for rooms that are not gated, or with a token.
    if (isLoopback(r.ip) || !r.streamId || !opts.isGated || !opts.isGated(r.streamId)) {
      return { allow: true, reason: 'read', streamId: r.streamId };
    }
    var t = '';
    try { t = new URLSearchParams(String((body || {}).query || '')).get('t') || ''; } catch (e) { t = ''; }
    if (t && opts.readTokenOk && opts.readTokenOk(r.streamId, t)) return { allow: true, reason: 'read-token', streamId: r.streamId };
    return { allow: false, reason: 'gated-read', streamId: r.streamId };
  }
  if (LOCAL_ONLY_ACTIONS[r.action]) {
    return isLoopback(r.ip)
      ? { allow: true, reason: 'local-' + r.action, streamId: null }
      : { allow: false, reason: 'remote-' + r.action, streamId: null };
  }
  if (r.action !== 'publish') return { allow: false, reason: 'unknown-action', streamId: null };
  if (!r.streamId) return { allow: false, reason: 'bad-path', streamId: null };
  // The in-app go-live bridge (mediasoup-rtmp-bridge.js) and rtmp.js run on
  // this host and publish to live/<roomId> over loopback.
  if (isLoopback(r.ip)) return { allow: true, reason: 'local-publish', streamId: r.streamId };
  if (!r.key || !KEY_RE.test(r.key)) return { allow: false, reason: 'no-key', streamId: r.streamId };
  var expected = await lookupKey(r.streamId);
  if (expected && safeEqual(r.key, expected)) return { allow: true, reason: 'key-ok', streamId: r.streamId };
  // A creator's personal ingest key, on a room (channel) they host.
  var owner = opts.personalKeyOwner ? await opts.personalKeyOwner(r.streamId, r.key) : null;
  if (owner) return { allow: true, reason: 'personal-key', streamId: r.streamId, ownerId: owner };
  return { allow: false, reason: expected ? 'bad-key' : 'unknown-stream', streamId: r.streamId };
}

// Callback secret: X-Rtmp-Secret header (runOnReady/runOnNotReady curl hooks)
// or ?secret= on the URL (MediaMTX's authHTTPAddress cannot send headers).
// Required whenever RTMP_CALLBACK_SECRET is set; mandatory in production.
function callbackSecretOk(req, secret, isProd) {
  if (!secret) return !isProd;
  var given = (req.headers && req.headers['x-rtmp-secret']) || (req.query && req.query.secret) || '';
  return safeEqual(given, secret);
}

// Encoder-facing ingest details for one stream.
function ingestInfo(streamId, streamKey, host, port) {
  var h = host || 'localhost';
  var p = String(port || '1935');
  var base = 'rtmp://' + h + (p === '1935' ? '' : ':' + p) + '/live';
  return {
    obs_server: base,
    obs_stream_key: streamId + '?key=' + streamKey,
    ingest_url: base + '/' + streamId + '?key=' + streamKey,
    stream_key: streamKey
  };
}

// The SFU bridge tags its publish with ?src=sfu so the ready/done hooks
// don't treat the in-app go-live feed as an external encoder.
// MediaMTX URL-encodes $MTX_QUERY in hook commands ("src%3Dsfu"), so decode
// once before parsing.
function isSfuQuery(query) {
  var q = String(query || '');
  if (q.indexOf('=') < 0 && q.indexOf('%') >= 0) {
    try { q = decodeURIComponent(q); } catch (e) { return false; }
  }
  try { return new URLSearchParams(q).get('src') === 'sfu'; } catch (e) { return false; }
}

module.exports = {
  isLoopback: isLoopback,
  parseRequest: parseRequest,
  decide: decide,
  callbackSecretOk: callbackSecretOk,
  ingestInfo: ingestInfo,
  isSfuQuery: isSfuQuery
};
