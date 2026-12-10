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
var KINDS = { tip: 'Tip', gift: 'Gift', superchat: 'Super Chat', virtual_good: 'Virtual gift', subscription: 'Subscription', ppv: 'Pay-per-view' };
var TIERS = { bronze: 1, silver: 1, gold: 1 };
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var SUB_RE = /^sub_[A-Za-z0-9]{8,64}$/;
var MAX_SUB_BATCH = 25;

/*
 * Stripe subscription status → the app's ViewerSubscription.status.
 * past_due: Stripe is still retrying the card; the fan keeps access until it gives up.
 */
function appStatus(stripeStatus) {
  switch (stripeStatus) {
    case 'active': case 'trialing': return 'active';
    case 'past_due': return 'past_due';
    case 'canceled': return 'cancelled';
    case 'incomplete': return 'pending';
    default: return 'expired';   // unpaid, incomplete_expired, paused
  }
}

function iso(sec) { return sec ? new Date(sec * 1000).toISOString() : null; }

function subView(s, env) {
  var item = s.items && s.items.data && s.items.data[0];
  var periodEnd = s.current_period_end || (item && item.current_period_end) || null;
  var status = appStatus(s.status);
  return {
    id: s.id,
    stripeStatus: s.status,
    status: status,
    active: status === 'active' || status === 'past_due',
    paymentFailed: s.status === 'past_due' || s.status === 'unpaid',
    cancelAtPeriodEnd: !!s.cancel_at_period_end,
    currentPeriodEnd: iso(periodEnd),
    endedAt: iso(s.ended_at || s.canceled_at),
    manageUrl: /^https:\/\/billing\.stripe\.com\//.test(String(env.STRIPE_PORTAL_LOGIN_URL || '')) ? env.STRIPE_PORTAL_LOGIN_URL : null,
  };
}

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

  var createLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: d.createMax || 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many payment attempts in a short time. Nothing was charged; try again in a few minutes.' } });
  var readLimit = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many checks in a short time. Wait a minute, then refresh.' } });

  router.post('/tips/checkout', createLimit, function (req, res) {
    var b = req.body || {};
    var acct = String(b.creatorAccount || '');
    // Store items bought outside a creator's room are the platform's sale:
    // a plain charge with no creator share. Only store items may skip the creator.
    var platformOnly = b.kind === 'virtual_good' && b.platformOnly === true;
    if (!platformOnly && !ACCT_RE.test(acct)) return res.status(409).json({ error: 'This creator has not connected Stripe yet, so card payments are not open.' });
    var cents = Math.round(Number(b.amountCents));
    if (!Number.isFinite(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return res.status(400).json({ error: 'Amount must be between $1 and $500' });
    var kind = KINDS[b.kind] ? b.kind : 'tip';
    var label = clean(b.label, 60) || KINDS[kind];
    var creatorCents = platformOnly ? 0 : Math.floor(cents * CREATOR_SPLIT);
    var platformCents = cents - creatorCents;
    var back = safeReturnUrl(b.returnUrl, env);
    var metadata = {
      type: 'base44_tip', kind: kind, label: label,
      creatorId: clean(b.creatorId, 64), creatorName: platformOnly ? '' : clean(b.creatorName, 40), roomId: clean(b.roomId, 64),
      senderId: clean(b.senderId, 64), senderName: clean(b.senderName, 40) || 'Viewer',
      message: clean(b.message, 200), tier: TIERS[b.tier] ? b.tier : '', tierId: clean(b.tierId, 64), itemId: clean(b.itemId, 64), creatorCents: String(creatorCents), platformCents: String(platformCents),
    };
    (platformOnly ? Promise.resolve(true) : accountReady(acct)).then(function (ok) {
      if (!ok) return res.status(409).json({ error: "This creator's payout setup isn't finished, so card payments aren't open yet. Nothing was charged." });
      var product = { name: platformOnly ? label : label + ' for ' + (clean(b.creatorName, 40) || 'creator') };
      var params = kind === 'subscription' ? {
        // Monthly: every invoice pays 90% to the creator, 10% application fee.
        mode: 'subscription',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, recurring: { interval: 'month' }, product_data: product } }],
        subscription_data: { application_fee_percent: Math.round((1 - CREATOR_SPLIT) * 100), transfer_data: { destination: acct }, metadata: metadata },
      } : {
        mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, product_data: product } }],
        payment_intent_data: platformOnly ? { metadata: metadata } : { application_fee_amount: platformCents, transfer_data: { destination: acct }, metadata: metadata },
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
      if (!res.headersSent) res.status(502).json({ error: 'Checkout could not open. Nothing was charged; try again in a moment.' });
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
        kind: m.kind, label: m.label, tier: m.tier || '', tierId: m.tierId || '', itemId: m.itemId || '',
        subscriptionId: typeof s.subscription === 'string' ? s.subscription : (s.subscription && s.subscription.id) || null, creatorId: m.creatorId, creatorName: m.creatorName || '', roomId: m.roomId,
        senderId: m.senderId, senderName: m.senderName, message: m.message,
        paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || null,
      });
    }, function () { res.status(404).json({ error: 'not found' }); });
  });

  // Where do these fan subscriptions stand at Stripe? Cancellations, failed
  // renewals and renewals happen at Stripe, not in the app, so the app asks
  // here and brings its ViewerSubscription rows up to date. Status only: no
  // customer, card or invoice details leave this server.
  var subCache = new Map();   // sub id → { view, at }
  function subStatus(id) {
    var hit = subCache.get(id);
    if (hit && Date.now() - hit.at < 60 * 1000) return Promise.resolve(hit.view);
    return d.getStripe().subscriptions.retrieve(id).then(function (s) {
      var m = (s && s.metadata) || {};
      var view = m.type === 'base44_tip' ? subView(s, env) : { id: id, status: 'unknown' };
      if (subCache.size > 5000) subCache.clear();
      subCache.set(id, { view: view, at: Date.now() });
      return view;
    }, function () { return { id: id, status: 'unknown' }; });
  }

  router.post('/tips/subscriptions/status', readLimit, function (req, res) {
    var ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : null;
    if (!ids || !ids.length) return res.status(400).json({ error: 'ids required' });
    if (ids.length > MAX_SUB_BATCH) return res.status(400).json({ error: 'at most ' + MAX_SUB_BATCH + ' ids' });
    ids = ids.map(String).filter(function (id, i, a) { return SUB_RE.test(id) && a.indexOf(id) === i; });
    Promise.all(ids.map(subStatus)).then(function (subs) { res.json({ subscriptions: subs }); },
      function () { res.status(502).json({ error: 'Stripe is not answering, try again shortly' }); });
  });

  // Was a paid tip, gift or pay-per-view later refunded or disputed? The app
  // stops honouring it (pay-per-view entry) when it was. Payment state only.
  var payCache = new Map();   // cs id → { view, at }
  function paymentState(id) {
    var hit = payCache.get(id);
    if (hit && Date.now() - hit.at < 60 * 1000) return Promise.resolve(hit.view);
    var stripe = d.getStripe();
    return stripe.checkout.sessions.retrieve(id, { expand: ['payment_intent.latest_charge'] }).then(function (s) {
      var m = (s && s.metadata) || {};
      if (m.type !== 'base44_tip') return { id: id, state: 'unknown' };
      if (!(s.status === 'complete' && s.payment_status === 'paid')) return { id: id, state: 'unpaid' };
      var ch = s.payment_intent && s.payment_intent.latest_charge;
      if (!ch || typeof ch !== 'object') return { id: id, state: 'paid' };   // subscriptions: see /subscriptions/status
      if (ch.refunded) return { id: id, state: 'refunded' };
      var partial = ch.amount_refunded > 0;
      if (!ch.disputed) return { id: id, state: partial ? 'partially_refunded' : 'paid' };
      return stripe.disputes.list({ charge: ch.id, limit: 1 }).then(function (l) {
        var dp = l && l.data && l.data[0];
        return { id: id, state: dp && dp.status === 'won' ? (partial ? 'partially_refunded' : 'paid') : 'disputed' };
      });
    }).then(function (view) {
      if (payCache.size > 5000) payCache.clear();
      payCache.set(id, { view: view, at: Date.now() });
      return view;
    }, function () { return { id: id, state: 'unknown' }; });
  }

  router.post('/tips/payments/status', readLimit, function (req, res) {
    var ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : null;
    if (!ids || !ids.length) return res.status(400).json({ error: 'ids required' });
    if (ids.length > MAX_SUB_BATCH) return res.status(400).json({ error: 'at most ' + MAX_SUB_BATCH + ' ids' });
    ids = ids.map(String).filter(function (id, i, a) { return SESSION_RE.test(id) && a.indexOf(id) === i; });
    Promise.all(ids.map(paymentState)).then(function (out) { res.json({ payments: out }); },
      function () { res.status(502).json({ error: 'Stripe is not answering, try again shortly' }); });
  });

  app.use('/api', router);
}

module.exports = { register: register, appStatus: appStatus, MAX_SUB_BATCH: MAX_SUB_BATCH, safeReturnUrl: safeReturnUrl, MIN_CENTS: MIN_CENTS, MAX_CENTS: MAX_CENTS };
