'use strict';
// /api/newsletter — creator newsletters (lib/newsletter.js).
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(nl, deps) {
  var router = express.Router();
  var uid = function(req) { var u = String((req.user && (req.user.userId || req.user.id)) || ''); return u === 'anon' ? '' : u; };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        if (!res.headersSent) res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' });
      });
    };
  };
  var lim = function(windowMs, max) { return rateLimit({ windowMs: windowMs, max: max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Wait a minute.' } }); };
  var signedIn = function(req, res, next) { res.set('Cache-Control', 'no-store'); if (!uid(req)) return res.status(401).json({ error: 'Sign in first.' }); next(); };
  var optionalAuth = function(req, res, next) { if (!req.headers.authorization) return next(); requireAuth(req, res, next); };

  // Fan side. A creator is named by id, or by a room they host.
  var creatorOf = function(q) { return q.roomId ? String(deps.hostOfRoom(String(q.roomId).slice(0, 128)) || '') : String(q.creatorId || ''); };
  router.get('/status', optionalAuth, wrap(function(req, res) {
    var me = uid(req), c = creatorOf(req.query || {});
    res.set('Cache-Control', 'private, no-store');
    res.json({ signedIn: !!me, known: !!c, on: !!me && nl.isSubscribed(c, me), self: !!me && me === c });
  }));
  router.put('/subscribe', requireAuth, signedIn, lim(60 * 1000, 20), wrap(function(req, res) {
    var c = creatorOf(req.body || {});
    if (!c) return res.status(404).json({ error: 'This room has no host account to follow.' });
    if (req.body && req.body.on) nl.subscribe(c, uid(req)); else nl.unsubscribe(c, uid(req));
    res.json({ on: nl.isSubscribed(c, uid(req)) });
  }));
  var unsub = function(req, res) {
    var c = nl.unsubscribeToken(String((req.query && req.query.t) || ''));
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST') return res.status(c ? 200 : 404).json({ ok: !!c });
    res.status(c ? 200 : 404).type('html').send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed</title>' +
      '<div style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;padding:0 20px;color:#1a140c">' +
      (c ? '<h1 style="font-size:22px">You\'re unsubscribed</h1><p>You won\'t get this creator\'s newsletter anymore. You can sign up again from their profile.</p>'
        : '<h1 style="font-size:22px">Link already used</h1><p>You\'re already unsubscribed, or the link is out of date.</p>') +
      '<p><a href="' + deps.appUrl + '/">Back to SeeWhy LIVE</a></p></div>');
  };
  router.get('/unsubscribe', lim(60 * 1000, 30), unsub);
  router.post('/unsubscribe', lim(60 * 1000, 30), unsub);

  // Public archive of sent issues.
  router.get('/by/:creatorId', lim(60 * 1000, 60), wrap(function(req, res) {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ issues: nl.archive(req.params.creatorId) });
  }));

  // Creator side.
  router.get('/mine', requireAuth, signedIn, wrap(function(req, res) { res.json(nl.mine(uid(req))); }));
  router.post('/mine/test', requireAuth, signedIn, lim(60 * 1000, 5), wrap(async function(req, res) {
    res.json(await nl.sendTest(uid(req), req.body || {}, await deps.creatorName(uid(req))));
  }));
  router.post('/mine/send', requireAuth, signedIn, lim(60 * 60 * 1000, 5), wrap(async function(req, res) {
    var r = await nl.send(uid(req), req.body || {}, await deps.creatorName(uid(req)));
    res.json(Object.assign({ issue: r }, nl.mine(uid(req))));
  }));
  return router;
};
