'use strict';
// RTMP ingest lifecycle → the stage header's connection pill.
//
// The MediaMTX hooks themselves live in routes.js (/rtmp/auth, /rtmp/done,
// /rtmp/authorize) because they also flip the stream row, tell viewers and
// clean HLS. This module only records what those hooks observed and serves it:
//
//   routes.js  →  mark(streamId, true|false)      on runOnReady / runOnNotReady
//   app        →  GET /api/ingest-status?roomId=  what the pill shows
//
// The state is deliberately in memory: it describes who is publishing right
// now. A missed runOnNotReady (MediaMTX restart, dropped hook) goes stale
// after STALE_MS instead of leaving the pill green forever.
//
// The map is module-level so every require() sees the same instance — the
// hooks in routes.js and the router mounted in index.js must agree.

// express is required lazily: the hooks and the state store are unit-tested
// without the server's dependencies installed.
var ingestAuth = require('./ingestAuth');

var STALE_MS = 45000;
var ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;

var state = new Map(); // roomId → { connected, source, since, updatedAt }
// roomId → { readers, at }: how many MediaMTX readers (HLS muxer, relays,
// players) the room's live/<id> path had at the last poll. Counts only.
var readerCounts = new Map();
var now = function() { return Date.now(); };

// Called once each time an encoder connects (was not connected before).
var connectListeners = [];
function onConnect(fn) { if (typeof fn === 'function') connectListeners.push(fn); }

function mark(roomId, connected, source) {
  if (!roomId) return;
  var prev = state.get(roomId);
  if (connected && !(prev && prev.connected)) connectListeners.forEach(function(fn) { try { fn(roomId, source || null); } catch (e) {} });
  state.set(roomId, {
    connected: !!connected,
    source: source || (prev && prev.source) || null,
    since: connected ? ((prev && prev.connected && prev.since) || now()) : null,
    updatedAt: now()
  });
}

function readers(roomId) {
  var r = readerCounts.get(roomId);
  return r && now() - r.at <= STALE_MS ? r.readers : null;
}

function read(roomId) {
  var s = state.get(roomId);
  if (!s) return { connected: false, known: false, source: null, since: null, updatedAt: null, stale: false, readers: readers(roomId) };
  var stale = !!s.connected && (now() - s.updatedAt) > STALE_MS;
  return {
    connected: !!s.connected && !stale,
    known: true,
    source: s.source,
    since: s.since,
    updatedAt: s.updatedAt,
    stale: stale,
    readers: readers(roomId)
  };
}

// MediaMTX's runOnReady hook fires once per publish, so a long OBS session
// would read as stale after STALE_MS. Every poll, ask MediaMTX which live/<id>
// paths are ready and refresh the rooms we believe an encoder is on: still
// ready → keep it connected (same `since`); gone → disconnected (a missed
// runOnNotReady). Only rooms an encoder hook marked are touched, and a failed
// poll (MediaMTX down) changes nothing, so the stale rule still applies.
// listPaths: () => Promise<{ ok, paths:[{ name, ready }] }> (lib/mtxPaths.js).
var CHECK_WITHIN_MS = 10 * 60 * 1000;
// opts.always: poll even when no encoder is marked, to keep reader counts
// fresh for the SFU go-live bridge (which publishes to the same live/<id>).
async function refresh(listPaths, opts) {
  var watched = [];
  state.forEach(function(s, roomId) {
    if (s.connected && now() - s.updatedAt < CHECK_WITHIN_MS) watched.push(roomId);
  });
  if (!watched.length && !(opts && opts.always)) return { checked: 0 };
  var r;
  try { r = await listPaths(); } catch (e) { r = null; }
  if (!r || !r.ok) return { checked: 0, error: (r && r.reason) || 'unreachable' };
  var ready = new Set();
  var t = now();
  (r.paths || []).forEach(function(p) {
    if (!p || !p.ready) return;
    var name = String(p.name);
    ready.add(name);
    var m = /^live\/([A-Za-z0-9_-]{1,64})$/.exec(name);
    if (m && typeof p.readers === 'number' && p.readers >= 0) readerCounts.set(m[1], { readers: p.readers, at: t });
  });
  readerCounts.forEach(function(v, k) { if (t - v.at > STALE_MS) readerCounts.delete(k); });
  var live = 0;
  watched.forEach(function(roomId) {
    var s = state.get(roomId);
    if (!s || !s.connected) return; // a hook changed it while we waited
    if (ready.has('live/' + roomId)) { s.updatedAt = now(); live++; }
    else mark(roomId, false);
  });
  return { checked: watched.length, live: live };
}

// Sits in front of routes.js (which owns the hook behaviour: stream row,
// viewer notice, HLS cleanup) and records what the hook decided. Mount it
// BEFORE the routes so its res.on('finish') listener is attached in time.
function observe() {
  return function(req, res, next) {
    var isReady = req.method === 'POST' && (req.path === '/rtmp/auth' || req.path === '/rtmp/done');
    if (!isReady) return next();
    res.on('finish', function() {
      if (res.statusCode < 200 || res.statusCode >= 300) return; // refused hook: no state change
      var body = req.body || {};
      // The SFU go-live bridge publishes over loopback, not RTMP — it must not
      // turn the "RTMP connected" pill green.
      if (ingestAuth.isSfuQuery(body.query)) return;
      var parsed = ingestAuth.parseRequest(body);
      if (!parsed.streamId) return;
      mark(parsed.streamId, req.path === '/rtmp/auth', 'encoder');
    });
    next();
  };
}

function create(opts) {
  opts = opts || {};
  var requireAuth = opts.requireAuth;

  var router = require('express').Router();
  router.get('/ingest-status', requireAuth, function(req, res) {
    var roomId = String((req.query && req.query.roomId) || '');
    if (!ROOM_RE.test(roomId)) return res.status(400).json({ error: 'bad roomId' });
    res.json(Object.assign({ roomId: roomId }, read(roomId)));
  });

  return { router: router, mark: mark, read: read };
}

module.exports = { create: create, observe: observe, mark: mark, onConnect: onConnect, read: read, readers: readers, refresh: refresh, STALE_MS: STALE_MS, _setNow: function(fn) { now = fn || function() { return Date.now(); }; }, _reset: function() { state.clear(); readerCounts.clear(); } };