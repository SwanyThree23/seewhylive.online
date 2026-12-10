'use strict';
// RTMP ingest lifecycle → the stage header's connection pill.
//
// MediaMTX (deploy/mediamtx.yml) calls these on loopback:
//   POST /api/rtmp/authorize   authMethod: http  → allow or deny a publish/read
//   POST /api/rtmp/auth        runOnReady        → a publisher went live
//   POST /api/rtmp/done        runOnNotReady     → the publisher left
// and the app polls:
//   GET  /api/ingest-status?roomId=…             → what the pill shows
//
// The state is deliberately in memory: it describes who is publishing right
// now. A missed runOnNotReady (MediaMTX restart, dropped hook) goes stale
// after STALE_MS instead of leaving the pill green forever.

var express = require('express');
var ingestAuth = require('./ingestAuth');

var STALE_MS = 45000;
var ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;

function create(opts) {
  opts = opts || {};
  var logger = opts.logger || console;
  var now = opts.now || Date.now;
  var secret = opts.secret || '';
  var isProd = opts.isProd !== false;
  var lookupKey = opts.lookupKey || function() { return null; };
  var isGated = opts.isGated || function() { return false; };
  var readTokenOk = opts.readTokenOk || function() { return false; };
  var requireAuth = opts.requireAuth;

  var state = new Map(); // roomId → { connected, source, since, updatedAt }

  function set(roomId, connected, source) {
    if (!roomId) return;
    var prev = state.get(roomId);
    state.set(roomId, {
      connected: !!connected,
      source: source || (prev && prev.source) || null,
      since: connected ? ((prev && prev.connected && prev.since) || now()) : null,
      updatedAt: now()
    });
  }

  function read(roomId) {
    var s = state.get(roomId);
    if (!s) return { connected: false, known: false, source: null, since: null, updatedAt: null, stale: false };
    var stale = !!s.connected && (now() - s.updatedAt) > STALE_MS;
    return {
      connected: !!s.connected && !stale,
      known: true,
      source: s.source,
      since: s.since,
      updatedAt: s.updatedAt,
      stale: stale
    };
  }

  var router = express.Router();

  // MediaMTX authMethod: http. Open on loopback only — ingestAuth.decide()
  // already refuses remote api/metrics calls and requires the stream key.
  router.post('/rtmp/authorize', function(req, res) {
    Promise.resolve(ingestAuth.decide(req.body, lookupKey, { isGated: isGated, readTokenOk: readTokenOk }))
      .then(function(d) {
        if (!d.allow) logger.warn('[ingest] deny', { reason: d.reason, stream: d.streamId });
        res.status(d.allow ? 200 : 403).json({ allow: d.allow, reason: d.reason });
      })
      .catch(function(e) {
        logger.error('[ingest] authorize failed', e && e.message);
        res.status(500).json({ allow: false, reason: 'error' });
      });
  });

  function hook(connected) {
    return function(req, res) {
      if (!ingestAuth.callbackSecretOk(req, secret, isProd)) {
        return res.status(403).json({ ok: false, error: 'bad callback secret' });
      }
      var p = ingestAuth.parseRequest(req.body);
      if (!p.streamId) return res.status(400).json({ ok: false, error: 'bad path' });
      var source = ingestAuth.isSfuQuery((req.body || {}).query) ? 'sfu' : 'encoder';
      set(p.streamId, connected, connected ? source : null);
      logger.info('[ingest] ' + (connected ? 'publish' : 'unpublish'), { room: p.streamId, source: source });
      res.json({ ok: true });
    };
  }
  router.post('/rtmp/auth', hook(true));
  router.post('/rtmp/done', hook(false));

  router.get('/ingest-status', requireAuth, function(req, res) {
    var roomId = String((req.query && req.query.roomId) || '');
    if (!ROOM_RE.test(roomId)) return res.status(400).json({ error: 'bad roomId' });
    res.json(Object.assign({ roomId: roomId }, read(roomId)));
  });

  return { router: router, set: set, read: read };
}

module.exports = { create: create, STALE_MS: STALE_MS };