'use strict';
// /api/gift-cards — gift cards for one creator's shop (lib/giftCards.js).
// Public: what a shop sells, buying one, claiming it after payment, and the
// card holder's view. /mine: the signed-in creator's switch and totals.
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(cards, shops) {
  var router = express.Router();
  var uid = function(req) { return String((req.user && (req.user.userId || req.user.id)) || ''); };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        if (!res.headersSent) res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong. Try again.' });
      });
    };
  };
  var lim = function(windowMs, max, msg) { return rateLimit({ windowMs: windowMs, max: max, standardHeaders: true, legacyHeaders: false, message: { error: msg } }); };
  var readLimit = lim(60 * 1000, 60, 'Too many requests. Wait a minute.');
  var payLimit = lim(60 * 60 * 1000, 20, 'Too many checkout attempts. Try again later.');
  var signedIn = function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    var u = uid(req);
    if (!u || u === 'anon') return res.status(401).json({ error: 'Sign in first.' });
    next();
  };
  // The shop is named by one of its items (?song=<id> or ?replay=<id>), never by a user id.
  function shopOf(src) {
    src = src || {};
    var host = null, back = '';
    if (src.song) { host = shops.songShop.hostOf(String(src.song)); back = '/song.html?id=' + String(src.song); }
    else if (src.replay) { host = shops.replayShop.hostOf(String(src.replay)); back = '/replay.html?id=' + String(src.replay); }
    if (!host) { var e = new Error('This shop isn\u2019t selling anything right now.'); e.status = 404; throw e; }
    return { host: host, back: back };
  }

  router.get('/mine', requireAuth, signedIn, wrap(function(req, res) { res.json(cards.mine(uid(req))); }));
  router.patch('/mine', requireAuth, signedIn, wrap(function(req, res) { res.json(cards.setEnabled(uid(req), !!(req.body && req.body.enabled))); }));

  router.get('/for', readLimit, wrap(async function(req, res) {
    res.set('Cache-Control', 'no-store');
    var s = shopOf(req.query);
    res.json(await cards.forCreator(s.host));
  }));
  router.post('/buy', payLimit, wrap(async function(req, res) {
    var b = req.body || {};
    var s = shopOf(b);
    res.json(await cards.buy(s.host, b.cents, s.back));
  }));
  router.post('/claim', payLimit, wrap(async function(req, res) {
    res.set('Cache-Control', 'no-store');
    var r = await cards.claim(String((req.body && req.body.session) || '').slice(0, 220));
    res.json({ link: r.link, cents: r.cents, creatorName: r.creatorName });
  }));
  router.get('/card/:token', readLimit, wrap(async function(req, res) {
    res.set('Cache-Control', 'no-store');
    var i = await cards.info(req.params.token);
    var items = shops.songShop.byHost(i.creatorId).map(function(x) { return { title: x.title, priceCents: x.priceCents, url: x.url, kind: 'song' }; })
      .concat(shops.replayShop.byHost(i.creatorId).map(function(x) { return { title: x.title, priceCents: x.priceCents, url: x.url, kind: 'replay' }; }))
      .filter(function(x) { return x.priceCents > 0; }).slice(0, 30);
    res.json({ creatorName: i.creatorName, cents: i.cents, balanceCents: i.balanceCents, items: items });
  }));
  return router;
};
