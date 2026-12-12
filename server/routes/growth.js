'use strict';
/*
 * Plans & billing, promo codes, boosts, ads and campaign attribution.
 * register(app, deps) — deps: { db, requireAuth, billing, marketing, stripeModule,
 *   liveRooms(), roomOwner(roomId), logger, origin }
 */
var express = require('express');
var rateLimit = require('express-rate-limit');
var jwt = require('jsonwebtoken');
var marketingLib = require('../lib/marketing');
var billingLib = require('../lib/billing');
var affiliatesLib = require('../lib/affiliates');

function register(app, d) {
  var router = express.Router();
  var auth = d.requireAuth;
  // Site-wide money and marketing controls: platform admins or the main workspace's owner,
  // never the owner of a customer's workspace.
  var admin = d.requireAuth.requireSiteOperator;
  var billing = d.billing, mk = d.marketing, aff = d.affiliates, log = d.logger || console;
  var origin = function () { return (process.env.FRONTEND_ORIGIN || d.origin || 'https://seewhylive.online').split(',')[0].trim(); };
  var stripeReady = function () { return !!process.env.STRIPE_SECRET_KEY && !!d.stripeModule; };

  var buyLimit = rateLimit({ windowMs: 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests' } });
  var codeLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts' } });
  var pixelLimit = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests' } });

  function optionalUser(req) {
    var h = req.headers.authorization || '';
    var t = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!t || !process.env.JWT_SECRET) return null;
    try { var x = jwt.verify(t, process.env.JWT_SECRET, { algorithms: ['HS256'] }); return String(x.userId || x.sub || x.id || ''); } catch (e) { return null; }
  }
  function fail(res, e, where) { log.error('[growth ' + where + '] ' + (e && e.message)); return res.status(500).json({ error: 'Server error' }); }

  /* ── Plans & billing ─────────────────────────────────────────────── */
  router.get('/billing/plans', function (req, res) {
    res.set('Cache-Control', 'public, max-age=300');
    res.json(billingLib.catalog());
  });

  router.get('/billing/me', auth, function (req, res) {
    var e = billing.entitlements(req.user.id);
    e.boostCreditsLeft = billing.creditsLeft(req.user.id, 'boostCredits');
    e.billingReady = stripeReady();
    res.json(e);
  });

  router.post('/billing/checkout', auth, buyLimit, async function (req, res) {
    try {
      if (!stripeReady()) return res.status(503).json({ error: 'Billing is not set up yet' });
      var plan = String(req.body.plan || ''), interval = req.body.interval === 'year' ? 'year' : 'month';
      var promo = null, stripeCode = null;
      if (req.body.promoCode) {
        var chk = mk.checkPromo(req.body.promoCode, req.user.id, 'plans', plan);
        if (chk.error) return res.status(400).json({ error: chk.error });
        promo = chk.promo; stripeCode = chk.stripePromotionCode;
      }
      var built = billing.checkoutParams(req.user.id, plan, interval, { origin: origin(), stripePromotionCode: stripeCode });
      if (built.error) return res.status(400).json({ error: built.error });
      var p = built.params, stripe = d.stripeModule.getStripe();
      if (promo) {
        p.metadata.promoCode = promo.code; p.subscription_data.metadata.promoCode = promo.code;
        if (promo.kind === 'trial_days') {
          p.subscription_data.trial_period_days = promo.value;
        } else if (!stripeCode) {
          // A code made before Stripe was connected: apply it as a one-off coupon.
          var coupon = await stripe.coupons.create(promo.kind === 'percent'
            ? { percent_off: promo.value, duration: 'once', max_redemptions: 1, name: promo.code }
            : { amount_off: promo.value, currency: 'usd', duration: 'once', max_redemptions: 1, name: promo.code });
          delete p.allow_promotion_codes; p.discounts = [{ coupon: coupon.id }];
        }
      }
      var session = await stripe.checkout.sessions.create(p);
      res.json({ url: session.url });
    } catch (e) { return fail(res, e, 'checkout'); }
  });

  router.post('/billing/portal', auth, buyLimit, async function (req, res) {
    try {
      if (!stripeReady()) return res.status(503).json({ error: 'Billing is not set up yet' });
      var customer = billing.customerFor(req.user.id);
      if (!customer) return res.status(404).json({ error: 'No billing account yet. Pick a plan first.' });
      var s = await d.stripeModule.getStripe().billingPortal.sessions.create({ customer: customer, return_url: origin() + '/?tab=billing' });
      res.json({ url: s.url });
    } catch (e) { return fail(res, e, 'portal'); }
  });

  /* ── Promo codes ─────────────────────────────────────────────────── */
  router.post('/promo/check', auth, codeLimit, function (req, res) {
    var what = req.body.what === 'boosts' ? 'boosts' : 'plans';
    var r = mk.checkPromo(req.body.code, req.user.id, what, req.body.plan ? String(req.body.plan) : null);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ promo: r.promo });
  });

  router.get('/admin/promos', auth, admin, function (req, res) { res.json({ promos: mk.listPromos() }); });
  router.post('/admin/promos', auth, admin, async function (req, res) {
    try {
      var stripeCode = null, b = req.body || {};
      // Mirror plan discounts into Stripe so they also work on the hosted checkout page.
      if (stripeReady() && (b.kind === 'percent' || b.kind === 'amount') && b.appliesTo !== 'boosts') {
        try {
          var stripe = d.stripeModule.getStripe();
          var coupon = await stripe.coupons.create(b.kind === 'percent'
            ? { percent_off: Math.floor(b.value), duration: 'once', name: String(b.code).toUpperCase() }
            : { amount_off: Math.floor(b.value), currency: 'usd', duration: 'once', name: String(b.code).toUpperCase() });
          var pc = await stripe.promotionCodes.create({ coupon: coupon.id, code: String(b.code).toUpperCase(),
            max_redemptions: b.maxRedemptions ? Math.floor(b.maxRedemptions) : undefined, expires_at: b.expiresAt ? Math.floor(b.expiresAt) : undefined });
          stripeCode = pc.id;
        } catch (se) { log.warn('[growth promos] stripe mirror failed: ' + se.message); }
      }
      var r = mk.createPromo(b, req.user.id, stripeCode);
      if (r.error) return res.status(400).json({ error: r.error });
      res.status(201).json(r);
    } catch (e) { return fail(res, e, 'promo create'); }
  });
  router.post('/admin/promos/:code/active', auth, admin, function (req, res) {
    if (!mk.setPromoActive(req.params.code, !!req.body.active)) return res.status(404).json({ error: 'not found' });
    res.json({ success: true });
  });

  /* ── Boosts (promoted placement in Discover) ─────────────────────── */
  router.get('/boosts/packages', function (req, res) {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ packages: Object.keys(marketingLib.BOOSTS).map(function (k) { return marketingLib.BOOSTS[k]; }) });
  });
  router.get('/boosts/mine', auth, function (req, res) {
    res.json({ boosts: mk.myBoosts(req.user.id), creditsLeft: billing.creditsLeft(req.user.id, 'boostCredits') });
  });
  router.post('/boosts', auth, buyLimit, async function (req, res) {
    try {
      var roomId = String(req.body.roomId || '').slice(0, 64), pkg = String(req.body.package || '');
      if (!marketingLib.BOOSTS[pkg]) return res.status(400).json({ error: 'package must be spark, flame or blaze' });
      var owner = d.roomOwner(roomId);
      var role = req.user.role;
      if (!roomId || (owner !== req.user.id && role !== 'admin' && role !== 'owner')) return res.status(403).json({ error: 'You can only boost your own room' });

      if (req.body.useCredit) {
        if (!billing.useCredit(req.user.id, 'boostCredits')) return res.status(402).json({ error: 'No boost credits left this month' });
        return res.status(201).json(mk.startBoost(req.user.id, roomId, pkg, 'credit'));
      }
      var promo = null;
      if (req.body.promoCode) {
        var chk = mk.checkPromo(req.body.promoCode, req.user.id, 'boosts');
        if (chk.error) return res.status(400).json({ error: chk.error });
        promo = chk.promo;
      }
      var q = mk.quoteBoost(pkg, promo);
      if (q.cents < 50) {
        var free = mk.startBoost(req.user.id, roomId, pkg, 'promo', { promoCode: promo && promo.code });
        if (promo) mk.redeem(promo.code, req.user.id, free.boost.id);
        return res.status(201).json(free);
      }
      if (!stripeReady()) return res.status(503).json({ error: 'Payments are not set up yet' });
      var pending = mk.startBoost(req.user.id, roomId, pkg, 'paid', { amountCents: q.cents, promoCode: promo && promo.code });
      var meta = { type: 'boost', boostId: pending.boost.id, userId: req.user.id, roomId: roomId };
      var session = await d.stripeModule.getStripe().checkout.sessions.create({
        mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: q.cents,
          product_data: { name: 'SeeWhy LIVE ' + q.package.name + ' boost', description: q.package.blurb } } }],
        payment_intent_data: { metadata: meta, description: 'SeeWhy LIVE ' + q.package.name + ' boost' },
        metadata: meta,
        client_reference_id: req.user.id,
        success_url: origin() + '/?tab=promote&boost=success',
        cancel_url: origin() + '/?tab=promote&boost=cancel',
      });
      d.db.prepare('UPDATE stream_boosts SET payment_ref = ? WHERE id = ?').run(session.id, pending.boost.id);
      res.status(201).json({ boost: pending.boost, url: session.url, amountCents: q.cents, discountCents: q.discountCents });
    } catch (e) { return fail(res, e, 'boost'); }
  });
  // Discover reports which promoted cards were shown / opened (for the creator's boost stats).
  router.post('/boosts/seen', pixelLimit, function (req, res) {
    var ids = Array.isArray(req.body.roomIds) ? req.body.roomIds.map(String) : [];
    mk.countBoost(ids, req.body.kind === 'clicks' ? 'clicks' : 'impressions');
    res.status(204).end();
  });

  /* ── Ads ──────────────────────────────────────────────────────────── */
  router.get('/ads/slot', pixelLimit, function (req, res) {
    res.set('Cache-Control', 'no-store');
    var placement = String(req.query.placement || '');
    if (marketingLib.PLACEMENTS.indexOf(placement) === -1) return res.status(400).json({ error: 'bad placement' });
    var roomId = String(req.query.roomId || '').slice(0, 64);
    // Ad-free rooms: creators on Pro and Studio keep platform ads off their room.
    if (roomId) {
      var owner = d.roomOwner(roomId);
      if (owner && billingLib.PLANS[billing.planFor(owner).plan].features.adFree) return res.json({ ad: null, adFree: true });
    }
    var u = optionalUser(req);
    if (u && billingLib.PLANS[billing.planFor(u).plan].features.adFree) return res.json({ ad: null, adFree: true });
    res.json({ ad: mk.pickAd(placement) });
  });
  router.get('/ads/:id/click', pixelLimit, function (req, res) {
    var to = mk.clickAd(req.params.id);
    if (!to) return res.status(404).json({ error: 'not found' });
    res.set('Referrer-Policy', 'origin');
    res.redirect(302, to);
  });
  router.get('/admin/ads', auth, admin, function (req, res) { res.json({ ads: mk.listAds() }); });
  router.post('/admin/ads', auth, admin, function (req, res) {
    var r = mk.createAd(req.body, req.user.id);
    if (r.error) return res.status(400).json({ error: r.error });
    res.status(201).json(r);
  });
  router.post('/admin/ads/:id/active', auth, admin, function (req, res) {
    if (!mk.setAdActive(req.params.id, !!req.body.active)) return res.status(404).json({ error: 'not found' });
    res.json({ success: true });
  });

  /* ── Attribution & share kit ─────────────────────────────────────── */
  router.post('/marketing/touch', pixelLimit, function (req, res) {
    var r = mk.touch(req.body, optionalUser(req));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  });
  router.get('/marketing/share-kit', auth, function (req, res) {
    var roomId = String(req.query.roomId || '').slice(0, 64);
    res.json({ links: marketingLib.shareKit(origin(), roomId, req.query.handle || req.user.username || '', req.query.campaign || 'live') });
  });
  // Shadow mode: who turning PLAN_ENFORCEMENT=on would affect, from what people actually did.
  router.get('/admin/plan-preview', auth, admin, function (req, res) {
    try {
      var days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 30));
      res.set('Cache-Control', 'private, no-store');
      res.json({ enforced: billing.enforced(), days: days, limits: billing.shadowReport(Math.floor(Date.now() / 1000) - days * 86400) });
    } catch (e) { return fail(res, e, 'plan-preview'); }
  });
  router.get('/admin/campaigns', auth, admin, function (req, res) {
    res.json({ rows: mk.campaignReport(parseInt(req.query.days, 10) || 30) });
  });
  router.get('/admin/revenue', auth, admin, function (req, res) {
    try {
      var since = Math.floor(Date.now() / 1000) - 30 * 86400;
      var boosts = d.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS c FROM stream_boosts WHERE source = 'paid' AND status IN ('active') AND created_at >= ?").get(since);
      var ads = d.db.prepare('SELECT COALESCE(SUM(impressions),0) AS i, COALESCE(SUM(clicks),0) AS c FROM ad_placements').get();
      res.json({ plans: billing.mrr(), boosts30d: { count: boosts.n, cents: boosts.c }, ads: { impressions: ads.i, clicks: ads.c }, enforced: billing.enforced() });
    } catch (e) { return fail(res, e, 'revenue'); }
  });

  /* ── Affiliates ───────────────────────────────────────────────────── */
  router.get('/affiliates/me', auth, function (req, res) {
    var out = aff.summary(req.user.id);
    out.myProgram = aff.programStats(req.user.id);
    out.platform = { ratePct: affiliatesLib.PLATFORM_RATE_BPS / 100, months: affiliatesLib.PLATFORM_MONTHS };
    out.payoutReady = !!d.payoutAccount(req.user.id);
    res.json(out);
  });
  router.post('/affiliates/join', auth, buyLimit, function (req, res) {
    var r = aff.join(req.user.id, String(req.body.scope || ''), req.body.creatorId);
    if (r.error) return res.status(400).json({ error: r.error });
    var base = new URL(origin());
    if (r.affiliate.scope === 'creator') { var room = d.roomOf ? d.roomOf(r.affiliate.creatorId) : null; if (room) base.searchParams.set('room', room); }
    base.searchParams.set('aff', r.affiliate.code);
    r.affiliate.link = base.toString();
    res.json(r);
  });
  router.post('/affiliates/attribute', auth, codeLimit, function (req, res) {
    var r = aff.attribute(req.user.id, req.body.code);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  });
  router.get('/affiliates/program/:creatorId', function (req, res) {
    var p = aff.program(String(req.params.creatorId).slice(0, 64));
    res.json({ program: p && p.active ? p : null });
  });
  router.put('/affiliates/program', auth, buyLimit, function (req, res) {
    var r = aff.setProgram(req.user.id, req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  });

  router.get('/admin/affiliates/payable', auth, admin, function (req, res) {
    res.json({ payable: aff.payable().map(function (p) { return Object.assign(p, { stripeReady: !!d.payoutAccount(p.owner_id) }); }) });
  });
  router.post('/admin/affiliates/:ownerId/payout', auth, admin, async function (req, res) {
    try {
      var ownerId = String(req.params.ownerId).slice(0, 64);
      var due = aff.payable().filter(function (p) { return p.owner_id === ownerId; })[0];
      if (!due) return res.status(400).json({ error: 'Nothing payable (minimum $' + (affiliatesLib.MIN_PAYOUT_CENTS / 100) + ')' });
      var method = req.body.method === 'manual' ? 'manual' : 'stripe', ref = null;
      if (method === 'stripe') {
        var acct = d.payoutAccount(ownerId);
        if (!acct || !stripeReady()) return res.status(400).json({ error: 'This affiliate has no connected payout account' });
        var tr = await d.stripeModule.getStripe().transfers.create({ amount: due.cents, currency: 'usd', destination: acct,
          description: 'SeeWhy LIVE affiliate commissions', metadata: { type: 'affiliate_payout', ownerId: ownerId } });
        ref = tr.id;
      } else ref = String(req.body.ref || '').slice(0, 80) || null;
      res.json({ payout: aff.markPaid(ownerId, method, ref) });
    } catch (e) { return fail(res, e, 'payout'); }
  });
  router.post('/admin/affiliates/:id/status', auth, admin, function (req, res) {
    if (!aff.setStatus(req.params.id, String(req.body.status || ''))) return res.status(400).json({ error: 'bad id or status' });
    res.json({ success: true });
  });

  /* ── Content affiliate links (creators' own product links) ─────────── */
  router.get('/content-links', function (req, res) {
    var roomId = String(req.query.roomId || '').slice(0, 64);
    var creatorId = String(req.query.creatorId || '').slice(0, 64) || (roomId ? d.roomOwner(roomId) : null);
    res.json({ links: creatorId ? aff.linksFor(creatorId, roomId, false) : [] });
  });
  router.get('/content-links/mine', auth, function (req, res) { res.json({ links: aff.myLinks(req.user.id) }); });
  router.post('/content-links', auth, buyLimit, function (req, res) {
    var r = aff.addLink(req.user.id, req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    res.status(201).json(r);
  });
  router.patch('/content-links/:id', auth, function (req, res) {
    if (!aff.updateLink(req.user.id, req.params.id, req.body || {})) return res.status(404).json({ error: 'not found' });
    res.json({ success: true });
  });
  router.get('/content-links/:id/go', pixelLimit, function (req, res) {
    var to = aff.clickLink(req.params.id);
    if (!to) return res.status(404).json({ error: 'not found' });
    res.set('Referrer-Policy', 'origin');
    res.redirect(302, to);
  });

  app.use('/api', router);

  /* Stripe events for plans and boosts */
  return function onStripeEvent(event) {
    var o = event.data && event.data.object || {};
    var m = o.metadata || {};
    if (event.type === 'checkout.session.completed' && m.type === 'platform_plan') {
      var uid = billing.recordCheckout(o);
      if (uid) { mk.convert(uid, 'plan', o.amount_total || 0); if (m.promoCode) mk.redeem(m.promoCode, uid, o.id); }
    } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type)) {
      billing.applySubscription(o, event.type === 'customer.subscription.deleted');
    } else if (event.type === 'invoice.payment_failed' && o.subscription) {
      billing.markPastDue(o.subscription);
    } else if (event.type === 'invoice.paid' && o.subscription && o.amount_paid > 0) {
      var planUser = billing.userForSubscription(o.subscription);
      if (planUser) aff.recordPlanPayment(planUser, o.id, o.amount_paid);
      // Fan subscription renewals: the creator affiliate's rate rides in the
      // subscription metadata (stripe.creatorSubscriptionTerms).
      var sm = (o.subscription_details && o.subscription_details.metadata) ||
        (o.parent && o.parent.subscription_details && o.parent.subscription_details.metadata) || {};
      var bps = parseInt(sm.aff_bps, 10) || 0;
      if (sm.aff_id && bps > 0) {
        aff.recordCreatorSale({ id: o.id, amount_received: o.amount_paid,
          metadata: Object.assign({}, sm, { type: 'subscription', aff_cents: String(Math.floor(o.amount_paid * bps / 10000)) }) });
      }
    } else if (event.type === 'payment_intent.succeeded' && m.type === 'boost') {
      var b = mk.activateBoost(m.boostId, o.id);
      if (b) mk.convert(m.userId, 'boost', o.amount_received || o.amount || 0);
    } else if (event.type === 'charge.refunded') {
      if (o.payment_intent) { mk.refundBoost(o.payment_intent); aff.reverse(o.payment_intent); }
      if (o.invoice) aff.reverse(o.invoice);
    }
    if (event.type === 'payment_intent.succeeded' && m.aff_id) aff.recordCreatorSale(o);
  };
}

module.exports = { register: register };
