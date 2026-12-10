'use strict';
/*
 * Card tips, gifts and Super Chats from the Base44 app.
 *
 * Base44 viewers are not signed in to this server, so the app cannot record a
 * payment itself. Instead it asks here for a Stripe Checkout Session: a Connect
 * destination charge, 90% to the creator's connected account and a 10%
 * application fee. After Checkout it comes back with the session id and asks
 * here whether Stripe has it as paid; only then does it record the tip.
 *
 * The destination must be an account connected to this platform with charges
 * enabled (Stripe refuses anything else), the amount is checked here, and the
 * return URL must be on an allowed origin (no open redirect).
 */
var express = require('express');
var rateLimit = require('express-rate-limit');

var CREATOR_SPLIT = 0.90;
var MIN_CENTS = 100;
var MAX_CENTS = 50000;
var KINDS = { tip: 'Tip', gift: 'Gift', superchat: 'Super Chat', virtual_good: 'Virtual gift', subscription: 'Subscription' };
var TIERS = { bronze: 1, silver: 1, gold: 1 };
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function allowedOrigins(env) {
  var list = [env.FRONTEND_ORIGIN, env.PUBLIC_APP_URL].concat(String(env.TIP_RETURN_ORIGINS || '').split(','));
  return list.map(function (o) { return clean(o, 200).replace(/\/+$/, ''); }).filter(function (o) { return /^https?:\/\//.test(o); });
}

/* A same-origin return path on an allowed origin, or the default app URL. */
function safeReturnUrl(raw, env) {
  var origins = allowedOrigins(env);
  var fallback = (origins[0] || 'https://seewhylive.online') + '/';
  try {
    var u = new URL(String(raw || ''));
    if (origins.indexOf(u.origin) === -1) return fallback;
    u.searchParams.delete('tip_session');
    u.searchParams.delete('tip');
    u.hash = '';
    return u.toString();
  } catch (e) { return fallback; }
}

function withParam(url, k, v) {
  return url + (url.indexOf('?') === -1 ? '?' : '&') + k + '=' + v;
}

function register(app, d) {
  var router = express.Router();
  var env = d.env || process.env;
  var logger = d.logger || console;
  var acctCache = new Map();   // acct → { ok, at }

  function accountReady(acct) {
    var hit = acctCache.get(acct);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return Promise.resolve(hit.ok);
    return d.getStripe().accounts.retrieve(acct).then(function (a) {
      var ok = !!(a && a.charges_enabled);
      if (acctCache.size > 2000) acctCache.clear();
      acctCache.set(acct, { ok: ok, at: Date.now() });
      return ok;
    }, function () { return false; });
  }

  var createLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: d.createMax || 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many payment attempts, try again later' } });
  var readLimit = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'slow down' } });

  router.post('/tips/checkout', createLimit, function (req, res) {
    var b = req.body || {};
    var acct = String(b.creatorAccount || '');
    if (!ACCT_RE.test(acct)) return res.status(409).json({ error: 'This creator has not connected Stripe yet, so card payments are not open.' });
    var cents = Math.round(Number(b.amountCents));
    if (!Number.isFinite(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return res.status(400).json({ error: 'Amount must be between $1 and $500' });
    var kind = KINDS[b.kind] ? b.kind : 'tip';
    var label = clean(b.label, 60) || KINDS[kind];
    var creatorCents = Math.floor(cents * CREATOR_SPLIT);
    var platformCents = cents - creatorCents;
    var back = safeReturnUrl(b.returnUrl, env);
    var metadata = {
      type: 'base44_tip', kind: kind, label: label,
      creatorId: clean(b.creatorId, 64), roomId: clean(b.roomId, 64),
      senderId: clean(b.senderId, 64), senderName: clean(b.senderName, 40) || 'Viewer',
      message: clean(b.message, 200), tier: TIERS[b.tier] ? b.tier : '', creatorCents: String(creatorCents), platformCents: String(platformCents),
    };
    accountReady(acct).then(function (ok) {
      if (!ok) return res.status(409).json({ error: 'This creator cannot take card payments yet.' });
      var product = { name: label + ' for ' + (clean(b.creatorName, 40) || 'creator') };
      var params = kind === 'subscription' ? {
        // Monthly: every invoice pays 90% to the creator, 10% application fee.
        mode: 'subscription',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, recurring: { interval: 'month' }, product_data: product } }],
        subscription_data: { application_fee_percent: Math.round((1 - CREATOR_SPLIT) * 100), transfer_data: { destination: acct }, metadata: metadata },
      } : {
        mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, product_data: product } }],
        payment_intent_data: { application_fee_amount: platformCents, transfer_data: { destination: acct }, metadata: metadata },
      };
      return d.getStripe().checkout.sessions.create(Object.assign(params, {
        metadata: metadata,
        success_url: withParam(back, 'tip_session', '{CHECKOUT_SESSION_ID}'),
        cancel_url: withParam(back, 'tip', 'cancel'),
      })).then(function (s) {
        res.json({ url: s.url, id: s.id, amountCents: cents, creatorCents: creatorCents, platformCents: platformCents });
      });
    }).catch(function (err) {
      logger.warn('[tips] checkout failed: ' + (err && err.message));
      if (!res.headersSent) res.status(502).json({ error: 'Payment could not be started' });
    });
  });

  // Has Stripe got this tip as paid? The app records the tip only on paid: true.
  router.get('/tips/checkout/:id', readLimit, function (req, res) {
    var id = String(req.params.id || '');
    if (!SESSION_RE.test(id)) return res.status(400).json({ error: 'bad session id' });
    d.getStripe().checkout.sessions.retrieve(id).then(function (s) {
      var m = (s && s.metadata) || {};
      if (m.type !== 'base44_tip') return res.status(404).json({ error: 'not found' });
      res.json({
        id: s.id, paid: s.status === 'complete' && s.payment_status === 'paid', amountCents: s.amount_total || 0,
        creatorCents: parseInt(m.creatorCents, 10) || 0, platformCents: parseInt(m.platformCents, 10) || 0,
        kind: m.kind, label: m.label, tier: m.tier || '',
        subscriptionId: typeof s.subscription === 'string' ? s.subscription : (s.subscription && s.subscription.id) || null, creatorId: m.creatorId, roomId: m.roomId,
        senderId: m.senderId, senderName: m.senderName, message: m.message,
        paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || null,
      });
    }, function () { res.status(404).json({ error: 'not found' }); });
  });

  app.use('/api', router);
}

module.exports = { register: register, safeReturnUrl: safeReturnUrl, MIN_CENTS: MIN_CENTS, MAX_CENTS: MAX_CENTS };
