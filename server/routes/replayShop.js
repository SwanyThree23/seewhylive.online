'use strict';
// /api/replay-sales — the replay shop (lib/replayShop.js).
//   /mine/*  the signed-in host's recordings: list for sale, stop selling, delete.
//   /in/*    replays the signed-in user is on: turn "Allow selling" on or off.
//   /:id/*   the public replay page: info, 60-second preview, checkout, paid download.
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(shop) {
  var router = express.Router();
  var uid = function(req) { return String((req.user && (req.user.userId || req.user.id)) || ''); };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        if (!res.headersSent) res.status(e.status || 500).json(Object.assign({ error: e.status ? e.message : 'Something went wrong. Try again.' }, e.status && e.extra ? e.extra : {}));
      });
    };
  };
  var lim = function(windowMs, max, msg) { return rateLimit({ windowMs: windowMs, max: max, standardHeaders: true, legacyHeaders: false, message: { error: msg } }); };
  var readLimit = lim(60 * 1000, 60, 'Too many requests. Wait a minute.');
  var payLimit = lim(60 * 60 * 1000, 20, 'Too many checkout attempts. Try again later.');
  var dlLimit = lim(60 * 60 * 1000, 30, 'Too many downloads. Try again later.');
  var signedIn = function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    var u = uid(req);
    if (!u || u === 'anon') return res.status(401).json({ error: 'Sign in first.' });
    next();
  };

  router.get('/mine', requireAuth, signedIn, wrap(function(req, res) { res.json({ replays: shop.mine(uid(req)) }); }));
  router.post('/mine/:id', requireAuth, signedIn, lim(60 * 1000, 10, 'One moment.'), wrap(function(req, res) {
    var b = req.body || {};
    res.json({ replay: shop.list(uid(req), req.params.id, { price: b.price, title: typeof b.title === 'string' ? b.title.slice(0, 200) : '', rights: b.rights === true }) });
  }));
  router.delete('/mine/:id', requireAuth, signedIn, wrap(function(req, res) { res.json({ replay: shop.unlist(uid(req), req.params.id) }); }));
  // The host's own copy of the recording (lib/replayShop.js ownLink/ownFile).
  router.post('/mine/:id/link', requireAuth, signedIn, lim(60 * 1000, 20, 'One moment.'), wrap(function(req, res) { res.json(shop.ownLink(uid(req), req.params.id)); }));
  router.get('/mine/:id/file', dlLimit, wrap(function(req, res) {
    var d = shop.ownFile(req.params.id, req.query.e, req.query.t);
    res.set('Cache-Control', 'no-store');
    if (d.url) return res.redirect(302, d.url); // in the bucket: a signed 10-minute link
    res.download(d.file, d.name + '.mp4');
  }));
  router.delete('/mine/:id/file', requireAuth, signedIn, wrap(function(req, res) { res.json(shop.remove(uid(req), req.params.id)); }));

  router.get('/in', requireAuth, signedIn, wrap(function(req, res) { res.json({ replays: shop.imIn(uid(req)) }); }));
  router.post('/in/:id', requireAuth, signedIn, lim(60 * 1000, 20, 'One moment.'), wrap(function(req, res) {
    var b = req.body || {};
    if (b.allow !== true && b.allow !== false) return res.status(400).json({ error: 'Say allow: true or false.' });
    res.json({ replay: shop.consent(uid(req), req.params.id, b.allow) });
  }));

  // A creator's replays for sale (public): the replay shelf on their profile.
  router.get('/by/:hostId', readLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ replays: shop.byHost(req.params.hostId) });
  }));
  router.get('/:id', readLimit, wrap(async function(req, res) { res.set('Cache-Control', 'no-store'); res.json(await shop.publicInfo(req.params.id)); }));
  router.get('/:id/preview', readLimit, wrap(function(req, res) {
    var p = shop.preview(req.params.id);
    if (p.url) { res.set('Cache-Control', 'private, no-store'); return res.redirect(302, p.url); }
    res.set('Cache-Control', 'private, max-age=60');
    res.type('video/mp4').sendFile(p.file);
  }));
  router.post('/:id/checkout', payLimit, wrap(async function(req, res) { res.json(await shop.checkout(req.params.id, req.body && req.body.code ? String(req.body.code).slice(0, 40) : null, req.body && req.body.gift ? String(req.body.gift).slice(0, 40) : null)); }));
  // What a gift card covers here (lib/giftCards.js), after any code.
  router.post('/:id/gift-quote', payLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'no-store');
    var b = req.body || {};
    res.json(shop.giftQuote(req.params.id, b.code ? String(b.code).slice(0, 40) : null, String(b.gift || '').slice(0, 40)));
  }));
  // A discount code's price, before checkout.
  router.post('/:id/quote', payLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'no-store');
    res.json(shop.quote(req.params.id, String((req.body && req.body.code) || '').slice(0, 40)));
  }));
  router.get('/:id/download', dlLimit, wrap(async function(req, res) {
    var d = await shop.download(req.params.id, req.query.session);
    res.set('Cache-Control', 'no-store');
    if (d.url) return res.redirect(302, d.url);
    res.download(d.file, d.name + '.mp4');
  }));
  return router;
};
