'use strict';
// /api/replays/:vodId/thread — the discussion under a replay (lib/replayThread.js).
//   GET    ?sort=moment|new     anyone who may watch the replay
//   POST   { body, atSec?, parentId? }   signed in
//   POST   /:cid/pin { pinned }  the replay's creator
//   DELETE /:cid                 the author or the replay's creator
// A replay is readable when it's public, or by its creator. Anything else is a 404.
var express = require('express');
var requireAuth = require('../middleware/auth');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signedIn(req) {
  var id = req.user && req.user.userId;
  return id && String(id).indexOf('anon') !== 0 ? String(id) : null;
}

// deps: { thread, lookupVod(vodId, tenantId, cb), usernameOf(userId) → Promise<string|null> }
module.exports = function (deps) {
  var thread = deps.thread;
  var router = express.Router();
  // Signed out may read a public replay's discussion; a token, if sent, must be valid.
  router.use(function (req, res, next) {
    if (!req.headers.authorization) { req.user = { id: 'anon', userId: 'anon', role: 'viewer' }; return next(); }
    requireAuth(req, res, next);
  });
  router.use(function (req, res, next) { res.set('Cache-Control', 'private, no-store'); next(); });

  // Loads the replay and checks the caller may see it; sets req.vod and req.isCreator.
  router.param('vodId', function (req, res, next, vodId) {
    if (!UUID_RE.test(vodId)) return res.status(404).json({ error: 'not found' });
    deps.lookupVod(vodId, req.tenantId, function (err, vod) {
      if (err) return res.status(503).json({ error: 'replay lookup failed' });
      var me = signedIn(req);
      var isCreator = !!(vod && me && vod.creatorId === me);
      if (!vod || (!vod.isPublic && !isCreator)) return res.status(404).json({ error: 'not found' });
      req.vod = vod; req.isCreator = isCreator;
      next();
    });
  });

  function fail(res, e) {
    if (e && e.status) return res.status(e.status).json({ error: e.code });
    return res.status(500).json({ error: 'internal error' });
  }

  router.get('/:vodId/thread', function (req, res) {
    var sort = req.query.sort === 'new' ? 'new' : 'moment';
    res.json({ comments: thread.list(req.params.vodId, sort), count: thread.count(req.params.vodId), sort: sort,
      isCreator: req.isCreator, me: signedIn(req) });
  });

  router.post('/:vodId/thread', async function (req, res) {
    var me = signedIn(req);
    if (!me) return res.status(401).json({ error: 'sign in to join the discussion' });
    var b = req.body || {};
    try {
      var name = null;
      try { name = await deps.usernameOf(me); } catch (_) { name = null; }
      var c = thread.add({ vodId: req.params.vodId, userId: me, username: name || 'Fan', body: b.body, atSec: b.atSec, parentId: b.parentId });
      res.status(201).json(c);
    } catch (e) { fail(res, e); }
  });

  router.post('/:vodId/thread/:cid/pin', function (req, res) {
    if (!req.isCreator) return res.status(403).json({ error: 'only the creator pins' });
    try { thread.pin(req.params.vodId, req.params.cid, !!(req.body && req.body.pinned)); res.json({ ok: true }); } catch (e) { fail(res, e); }
  });

  router.delete('/:vodId/thread/:cid', function (req, res) {
    var me = signedIn(req);
    if (!me) return res.status(401).json({ error: 'sign in required' });
    try { thread.remove(req.params.vodId, req.params.cid, me, req.isCreator); res.json({ ok: true }); } catch (e) { fail(res, e); }
  });

  return router;
};
