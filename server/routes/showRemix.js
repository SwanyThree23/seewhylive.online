'use strict';
// /api/remix — a host's saved show transcripts and what they make from them
// (lib/showRemix.js). Everything is owner-only: a transcript is readable,
// remixable and deletable only by the host whose show it was.
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(remix, opts) {
  var o = opts || {};
  var router = express.Router();
  var uid = function(req) { return String((req.user && (req.user.userId || req.user.id)) || ''); };
  router.use(requireAuth, function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    var u = uid(req);
    if (!u || u === 'anon') return res.status(401).json({ error: 'Sign in to use Remix Studio.' });
    next();
  });
  var aiLimit = rateLimit({ windowMs: 60 * 1000, max: 6, keyGenerator: uid, standardHeaders: true, legacyHeaders: false,
    message: { error: 'One moment: a few requests a minute.' } });
  // AI tools are a paid-plan feature (Creator and up) once PLAN_ENFORCEMENT
  // is on; saving and reading transcripts stays free for everyone.
  var planGate = function(req, res, next) {
    var b = o.billing && o.billing();
    if (b && !b.can(uid(req), 'aiRemix')) return res.status(402).json({ error: 'AI remixes come with the Creator plan and up.', upgrade: true });
    next();
  };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' });
      });
    };
  };

  router.get('/', wrap(function(req, res) { res.json(Object.assign({ shows: remix.list(uid(req)), usedToday: remix.usedToday(uid(req)) }, remix.status())); }));
  router.get('/:id', wrap(function(req, res) { res.json(remix.get(uid(req), req.params.id)); }));
  router.delete('/:id', wrap(function(req, res) { remix.remove(uid(req), req.params.id); res.json({ ok: true }); }));
  router.post('/:id/make', planGate, aiLimit, wrap(async function(req, res) {
    res.json(await remix.remix(uid(req), req.params.id, String((req.body && req.body.kind) || '')));
  }));
  router.post('/:id/ask', planGate, aiLimit, wrap(async function(req, res) {
    res.json({ answer: await remix.question(uid(req), req.params.id, req.body && req.body.question) });
  }));
  router.post('/make/:remixId/audio', planGate, aiLimit, wrap(async function(req, res) {
    res.json(await remix.makeAudio(uid(req), req.params.remixId));
  }));
  router.get('/make/:remixId/audio', wrap(function(req, res) {
    res.type('audio/mpeg').sendFile(remix.audioPath(uid(req), req.params.remixId));
  }));
  return router;
};
