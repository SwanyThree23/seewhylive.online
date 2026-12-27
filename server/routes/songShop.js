'use strict';
// /api/songs — the song shop (lib/songShop.js). /mine/* is the signed-in
// host's own listings; the rest is the public song page: info, a 30-second
// preview, checkout and the paid download.
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(shop) {
  var router = express.Router();
  var uid = function(req) { return String((req.user && (req.user.userId || req.user.id)) || ''); };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        if (!res.headersSent) res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' });
      });
    };
  };
  var lim = function(windowMs, max, msg) {
    return rateLimit({ windowMs: windowMs, max: max, standardHeaders: true, legacyHeaders: false, message: { error: msg } });
  };
  var readLimit = lim(60 * 1000, 60, 'Too many requests. Wait a minute.');
  var payLimit = lim(60 * 60 * 1000, 20, 'Too many checkout attempts. Try again later.');
  var dlLimit = lim(60 * 60 * 1000, 30, 'Too many downloads. Try again later.');
  var signedIn = function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    var u = uid(req);
    if (!u || u === 'anon') return res.status(401).json({ error: 'Sign in first.' });
    next();
  };

  router.get('/mine/:remixId', requireAuth, signedIn, wrap(function(req, res) {
    res.json({ listing: shop.byRemix(uid(req), req.params.remixId) });
  }));
  router.post('/mine/:remixId', requireAuth, signedIn, lim(60 * 1000, 6, 'One moment.'), wrap(async function(req, res) {
    var b = req.body || {};
    res.json({ listing: await shop.list(uid(req), req.params.remixId, { price: b.price, free: b.free === true, series: typeof b.series === 'string' ? b.series.slice(0, 200) : '', episode: b.episode, title: b.title, story: typeof b.story === 'string' ? b.story.slice(0, 2000) : '', rights: b.rights === true }) });
  }));
  router.delete('/mine/:remixId', requireAuth, signedIn, wrap(function(req, res) {
    res.json({ listing: shop.unlist(uid(req), req.params.remixId) });
  }));

  // A creator's songs for sale (public): the music shelf on their profile.
  router.get('/by/:hostId', readLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ songs: shop.byHost(req.params.hostId) });
  }));

  router.get('/:id', readLimit, wrap(async function(req, res) {
    res.set('Cache-Control', 'no-store');
    res.json(await shop.publicInfo(req.params.id));
  }));
  router.get('/:id/preview', readLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'private, max-age=300');
    res.type('audio/mpeg').sendFile(shop.previewPath(req.params.id));
  }));
  router.post('/:id/checkout', payLimit, wrap(async function(req, res) {
    res.json(await shop.checkout(req.params.id, req.body && req.body.code ? String(req.body.code).slice(0, 40) : null, req.body && req.body.gift ? String(req.body.gift).slice(0, 40) : null));
  }));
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
  // A free episode plays in full on its page.
  router.get('/:id/listen', readLimit, wrap(function(req, res) {
    res.set('Cache-Control', 'public, max-age=300');
    res.type('audio/mpeg').sendFile(shop.freeListen(req.params.id));
  }));
  router.get('/:id/download', dlLimit, wrap(async function(req, res) {
    var d = await shop.download(req.params.id, req.query.session);
    res.set('Cache-Control', 'no-store');
    res.download(d.file, d.name + '.mp3');
  }));
  return router;
};
