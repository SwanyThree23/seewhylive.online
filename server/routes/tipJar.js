'use strict';
/*
 * Tip jar: a small tipping page any site can frame (/tipjar/<username>), so a
 * creator can put it on their own site or inside a room on another service.
 *
 * Every tip is a Stripe Checkout Session on this platform: a Connect
 * destination charge, 90% to the creator's connected account and a 10%
 * application fee, the same split as tips in a room. The creator's account is
 * looked up here, never taken from the page. Checkout opens in its own tab
 * (Stripe won't run inside a frame) and comes back to the tip jar page.
 *
 * The Stripe webhook (stripe.js, metadata.type 'tipjar') records the earning
 * and fires the creator's tip.received webhook; the page only shows thanks.
 * Nothing about the fan's card or email leaves Stripe.
 */
var express = require('express');
var rateLimit = require('express-rate-limit');

var CREATOR_SPLIT = 0.90;
var MIN_CENTS = 100;
var MAX_CENTS = 50000;
var DEFAULT_AMOUNTS = [300, 500, 1000, 2000];
var USERNAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/* "3,5,10" (dollars) → [300, 500, 1000]; up to 4 distinct amounts in range, else the defaults. */
function parseAmounts(raw) {
  var out = [];
  String(raw || '').split(',').forEach(function (s) {
    var d = Number(String(s).trim());
    if (!Number.isFinite(d)) return;
    var c = Math.round(d * 100);
    if (c >= MIN_CENTS && c <= MAX_CENTS && out.indexOf(c) < 0 && out.length < 4) out.push(c);
  });
  return out.length ? out.sort(function (a, b) { return a - b; }) : DEFAULT_AMOUNTS.slice();
}

function split(cents) {
  var creator = Math.floor(cents * CREATOR_SPLIT);
  return { creatorCents: creator, platformCents: cents - creator };
}

/* Checkout Session params for one tip. */
function sessionParams(o) {
  var s = split(o.amountCents);
  var metadata = {
    type: 'tipjar',
    creatorId: o.creator.id, creatorName: clean(o.creator.name, 40), tenantId: clean(o.tenantId, 64),
    senderName: clean(o.name, 40) || 'Someone', message: clean(o.message, 200),
    creatorCents: String(s.creatorCents), platformCents: String(s.platformCents),
  };
  // The static page (tipjar.html?u=) works behind any web server; the
  // pretty /tipjar/<name> path only where the API server serves the site.
  var back = o.origin + '/tipjar.html?u=' + encodeURIComponent(o.username);
  return {
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: o.amountCents, product_data: { name: 'Tip for ' + (metadata.creatorName || 'creator') } } }],
    payment_intent_data: { application_fee_amount: s.platformCents, transfer_data: { destination: o.creator.acct }, metadata: metadata },
    metadata: metadata,
    success_url: back + '&tip_session={CHECKOUT_SESSION_ID}',
    cancel_url: back + '&tip=cancel',
  };
}

/*
 * d.lookupCreator(username, tenantId) → Promise<{ id, name, avatarUrl, avatarEmoji, acct } | null>
 * d.lookupSelf(userId, tenantId) → Promise<{ username, acct } | null>
 * d.requireAuth, d.getStripe(), d.origin (public site origin), d.logger
 */
function create(d) {
  var router = express.Router();
  var logger = d.logger || console;
  var acctCache = new Map();

  function accountReady(acct) {
    if (!ACCT_RE.test(String(acct || ''))) return Promise.resolve(false);
    var hit = acctCache.get(acct);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return Promise.resolve(hit.ok);
    var stripe;
    try { stripe = d.getStripe(); } catch (e) { return Promise.resolve(false); }
    return stripe.accounts.retrieve(acct).then(function (a) {
      var ok = !!(a && a.charges_enabled);
      if (acctCache.size > 2000) acctCache.clear();
      acctCache.set(acct, { ok: ok, at: Date.now() });
      return ok;
    }, function () { return false; });
  }

  var readLimit = rateLimit({ windowMs: 60 * 1000, max: d.readMax || 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Wait a minute and try again.' } });
  var payLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: d.payMax || 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tip attempts in a short time. Nothing was charged; try again later.' } });

  function creatorFor(req) {
    var u = String(req.params.username || '');
    if (!USERNAME_RE.test(u)) return Promise.resolve(null);
    return Promise.resolve(d.lookupCreator(u, req.tenantId || '')).catch(function () { return null; });
  }

  // The signed-in creator's own tip jar link, and whether tips are open.
  router.get('/me/link', readLimit, d.requireAuth || function (q, r) { r.status(401).json({ error: 'sign in' }); }, function (req, res) {
    Promise.resolve(d.lookupSelf(req.user && req.user.id, req.tenantId || '')).then(function (c) {
      if (!c || !USERNAME_RE.test(String(c.username || ''))) return res.json({ username: null, open: false });
      return accountReady(c.acct).then(function (open) {
        res.json({ username: c.username, url: d.origin + '/tipjar.html?u=' + encodeURIComponent(c.username), open: open });
      });
    }).catch(function () { if (!res.headersSent) res.status(500).json({ error: 'Something went wrong.' }); });
  });

  router.get('/session/:id', readLimit, function (req, res) {
    var id = String(req.params.id || '');
    if (!SESSION_RE.test(id)) return res.status(400).json({ error: 'bad session id' });
    var stripe;
    try { stripe = d.getStripe(); } catch (e) { return res.status(503).json({ error: 'Tips are not available right now.' }); }
    stripe.checkout.sessions.retrieve(id).then(function (s) {
      var m = (s && s.metadata) || {};
      if (m.type !== 'tipjar') return res.status(404).json({ error: 'not found' });
      res.json({ paid: s.status === 'complete' && s.payment_status === 'paid', amountCents: s.amount_total || 0, creatorName: m.creatorName || '', senderName: m.senderName || '' });
    }, function () { res.status(404).json({ error: 'not found' }); });
  });

  router.get('/:username', readLimit, function (req, res) {
    creatorFor(req).then(function (c) {
      if (!c) return res.status(404).json({ error: 'No creator by that name.' });
      return accountReady(c.acct).then(function (open) {
        res.set('Cache-Control', 'no-store');
        res.json({ name: c.name, avatarUrl: /^https:\/\//.test(c.avatarUrl || '') ? c.avatarUrl : null, avatarEmoji: c.avatarEmoji || null, open: open, amounts: parseAmounts(req.query.amounts), creatorShare: Math.round(CREATOR_SPLIT * 100), min: MIN_CENTS, max: MAX_CENTS });
      });
    }).catch(function (e) { logger.warn('[tipjar] info: ' + (e && e.message)); if (!res.headersSent) res.status(500).json({ error: 'Something went wrong.' }); });
  });

  router.post('/:username/checkout', payLimit, function (req, res) {
    var b = req.body || {};
    var cents = Math.round(Number(b.amountCents));
    if (!Number.isFinite(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return res.status(400).json({ error: 'Pick an amount between $1 and $500.' });
    creatorFor(req).then(function (c) {
      if (!c) return res.status(404).json({ error: 'No creator by that name.' });
      return accountReady(c.acct).then(function (ok) {
        if (!ok) return res.status(409).json({ error: "This creator's tips aren't open yet. Nothing was charged." });
        var params = sessionParams({ creator: c, username: String(req.params.username), tenantId: req.tenantId || '', amountCents: cents, name: b.name, message: b.message, origin: d.origin });
        return d.getStripe().checkout.sessions.create(params).then(function (s) {
          res.json({ url: s.url });
        });
      });
    }).catch(function (e) {
      logger.warn('[tipjar] checkout failed: ' + (e && e.message));
      if (!res.headersSent) res.status(502).json({ error: 'Checkout could not open. Nothing was charged; try again in a moment.' });
    });
  });

  return router;
}

module.exports = { create: create, parseAmounts: parseAmounts, sessionParams: sessionParams, split: split, USERNAME_RE: USERNAME_RE };
