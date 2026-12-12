'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var billingLib = require('../lib/billing');
var mkLib = require('../lib/marketing');
var affLib = require('../lib/affiliates');

function clock(t) { var c = { t: t || 1800000000 }; c.now = function () { return c.t; }; return c; }
function setup(enforced) {
  var db = new Database(':memory:'), c = clock();
  return { db: db, c: c, billing: billingLib.create({ db: db, now: c.now, enforced: enforced }), mk: mkLib.create({ db: db, now: c.now }),
    aff: affLib.create({ db: db, now: c.now, legacyReferrer: function (u) { return u === 'legacy-kid' ? 'old-referrer' : null; } }) };
}

/* ── Plans ── */
test('every plan keeps the 90% creator share and earning open', function () {
  var cat = billingLib.catalog();
  assert.strictEqual(cat.creatorShare, 0.9);
  cat.plans.forEach(function (p) { assert.strictEqual(p.features.earn, true, p.id); });
  assert.deepStrictEqual(cat.plans.map(function (p) { return p.monthlyCents; }), [0, 1900, 4900, 14900]);
});

test('free by default; subscription lifecycle drives the plan', function () {
  var s = setup(true);
  assert.strictEqual(s.billing.planFor('u1').plan, 'free');
  s.billing.recordCheckout({ metadata: { type: 'platform_plan', userId: 'u1', tier: 'pro', interval: 'month' }, status: 'complete', subscription: 'sub_1', customer: 'cus_1' });
  assert.strictEqual(s.billing.planFor('u1').plan, 'pro');
  s.billing.applySubscription({ id: 'sub_1', customer: 'cus_1', status: 'trialing', trial_end: s.c.t + 100, cancel_at_period_end: true, current_period_end: s.c.t + 999,
    metadata: { type: 'platform_plan', userId: 'u1', tier: 'pro' } });
  var st = s.billing.planFor('u1');
  assert.strictEqual(st.status, 'trialing'); assert.strictEqual(st.cancelAtPeriodEnd, true); assert.strictEqual(st.hadTrial, true);
  assert.strictEqual(s.billing.customerFor('u1'), 'cus_1');
  assert.strictEqual(s.billing.userForSubscription('sub_1'), 'u1');
  s.billing.markPastDue('sub_1');
  assert.strictEqual(s.billing.planFor('u1').plan, 'pro', 'grace period');
  s.c.t += 999 + 4 * 86400;
  assert.strictEqual(s.billing.planFor('u1').plan, 'free', 'grace over');
  s.billing.applySubscription({ id: 'sub_1', status: 'canceled', metadata: {} }, true);
  assert.strictEqual(s.billing.planFor('u1').status, 'canceled');
});

test('limits only bite when enforcement is on; earning never gated', function () {
  var off = setup(false), on = setup(true);
  assert.strictEqual(off.billing.limit('u', 'stageGuests'), Infinity);
  assert.strictEqual(on.billing.limit('u', 'stageGuests'), 4);
  assert.strictEqual(on.billing.can('u', 'multistream'), false);
  assert.strictEqual(on.billing.can('u', 'earn'), true);
});

test('checkout params: inline price, trial once, promo, env price ids', function () {
  var s = setup(false);
  var r = s.billing.checkoutParams('u1', 'creator', 'year', { origin: 'https://x.test' }).params;
  assert.strictEqual(r.mode, 'subscription');
  assert.strictEqual(r.line_items[0].price_data.unit_amount, 19000);
  assert.strictEqual(r.line_items[0].price_data.recurring.interval, 'year');
  assert.strictEqual(r.subscription_data.trial_period_days, 14);
  assert.strictEqual(r.allow_promotion_codes, true);
  assert.strictEqual(r.metadata.userId, 'u1');
  var p = s.billing.checkoutParams('u1', 'pro', 'month', { origin: 'o', priceIds: { STRIPE_PRICE_PLAN_PRO: 'price_123' }, stripePromotionCode: 'promo_1' }).params;
  assert.deepStrictEqual(p.line_items[0], { price: 'price_123', quantity: 1 });
  assert.deepStrictEqual(p.discounts, [{ promotion_code: 'promo_1' }]);
  assert.ok(!p.allow_promotion_codes);
  assert.ok(s.billing.checkoutParams('u1', 'free', 'month', {}).error);
  s.billing.applySubscription({ id: 'sub_9', status: 'canceled', trial_end: 5, metadata: { type: 'platform_plan', userId: 'u1', tier: 'creator' } }, true);
  assert.strictEqual(s.billing.checkoutParams('u1', 'creator', 'month', { origin: 'o' }).params.subscription_data.trial_period_days, undefined, 'one trial per account');
});

test('boost credits are metered per month', function () {
  var s = setup(false);
  assert.strictEqual(s.billing.useCredit('u1', 'boostCredits'), false, 'free has none');
  s.billing.recordCheckout({ metadata: { type: 'platform_plan', userId: 'u1', tier: 'creator' }, status: 'complete' });
  assert.strictEqual(s.billing.useCredit('u1', 'boostCredits'), true);
  assert.strictEqual(s.billing.useCredit('u1', 'boostCredits'), false);
  s.c.t += 32 * 86400;
  assert.strictEqual(s.billing.creditsLeft('u1', 'boostCredits'), 1);
});

/* ── Promo codes ── */
test('promo codes: validation, scope, limits, once per user', function () {
  var s = setup();
  assert.ok(s.mk.createPromo({ code: 'x', kind: 'percent', value: 10 }).error);
  assert.ok(s.mk.createPromo({ code: 'BIG', kind: 'percent', value: 150 }).error);
  assert.ok(s.mk.createPromo({ code: 'LAUNCH50', kind: 'percent', value: 50, appliesTo: 'plans', plans: ['pro'], maxRedemptions: 1 }).promo);
  assert.ok(s.mk.createPromo({ code: 'launch50', kind: 'amount', value: 5 }).error, 'duplicate, case-insensitive');
  assert.ok(s.mk.checkPromo('LAUNCH50', 'u1', 'boosts').error, 'wrong scope');
  assert.ok(s.mk.checkPromo('LAUNCH50', 'u1', 'plans', 'creator').error, 'wrong plan');
  assert.ok(s.mk.checkPromo('launch50', 'u1', 'plans', 'pro').promo);
  s.mk.redeem('LAUNCH50', 'u1', 'cs_1');
  assert.ok(s.mk.checkPromo('LAUNCH50', 'u2', 'plans', 'pro').error, 'fully used');
  assert.strictEqual(s.mk.discounted(1000, { kind: 'percent', value: 25 }), 750);
  assert.strictEqual(s.mk.discounted(300, { kind: 'amount', value: 500 }), 0);
});

/* ── Boosts ── */
test('boosts: paid goes live on payment, stacks, ranks first, refund ends it', function () {
  var s = setup();
  var p = s.mk.startBoost('host1', 'roomA', 'spark', 'paid', { amountCents: 499 }).boost;
  assert.strictEqual(p.status, 'pending');
  assert.deepStrictEqual(s.mk.rankRooms([{ roomId: 'roomB' }, { roomId: 'roomA' }]).map(function (r) { return r.promoted; }), [false, false]);
  var a = s.mk.activateBoost(p.id, 'pi_1');
  assert.strictEqual(a.endsAt - a.startsAt, 3600);
  var ranked = s.mk.rankRooms([{ roomId: 'roomB' }, { roomId: 'roomA' }]);
  assert.strictEqual(ranked[0].roomId, 'roomA'); assert.strictEqual(ranked[0].promoted, true);
  var p2 = s.mk.startBoost('host1', 'roomA', 'flame', 'paid', { amountCents: 1499 }).boost;
  var a2 = s.mk.activateBoost(p2.id, 'pi_2');
  assert.strictEqual(a2.startsAt, a.endsAt, 'stacks after the running boost');
  assert.strictEqual(s.mk.activateBoost(p2.id, 'pi_2'), null, 'idempotent');
  s.mk.countBoost(['roomA'], 'clicks');
  assert.strictEqual(s.mk.myBoosts('host1').filter(function (b) { return b.clicks; }).length, 1);
  s.mk.refundBoost('pi_1');
  s.c.t += 1;
  assert.strictEqual(s.mk.myBoosts('host1').filter(function (b) { return b.status === 'refunded'; }).length, 1);
});

/* ── Ads ── */
test('ads: https only, scheduled, weighted, click returns the stored link', function () {
  var s = setup();
  assert.ok(s.mk.createAd({ placement: 'discover', title: 'Hi there', linkUrl: 'javascript:alert(1)', endsAt: s.c.t + 10 }).error);
  assert.ok(s.mk.createAd({ placement: 'nowhere', title: 'Hi there', linkUrl: 'https://a.test', endsAt: s.c.t + 10 }).error);
  var ad = s.mk.createAd({ placement: 'discover', title: 'Domino night', linkUrl: 'https://sponsor.test/x', endsAt: s.c.t + 100 }).ad;
  var shown = s.mk.pickAd('discover', function () { return 0; });
  assert.strictEqual(shown.id, ad.id); assert.strictEqual(shown.linkUrl, undefined, 'link not exposed'); assert.strictEqual(shown.sponsored, true);
  assert.strictEqual(s.mk.clickAd(ad.id), 'https://sponsor.test/x');
  assert.strictEqual(s.mk.listAds()[0].ctr, 100);
  s.c.t += 200;
  assert.strictEqual(s.mk.pickAd('discover'), null, 'ended');
});

/* ── Attribution ── */
test('attribution: first touch credits conversions; junk stripped', function () {
  var s = setup();
  assert.ok(s.mk.touch({ visitorId: 'x' }).error);
  s.mk.touch({ visitorId: 'visitor-001', source: 'tiktok<script>', campaign: 'launch', ref: 'swany' });
  s.mk.touch({ visitorId: 'visitor-001', source: 'x', campaign: 'later' }, 'u1');
  assert.deepStrictEqual(s.mk.attributionFor('u1'), { source: 'tiktokscript', medium: '', campaign: 'launch', ref: 'swany' });
  s.mk.convert('u1', 'plan', 1900);
  var row = s.mk.campaignReport(30).filter(function (r) { return r.campaign === 'launch'; })[0];
  assert.strictEqual(row.plans, 1); assert.strictEqual(row.revenueCents, 1900); assert.strictEqual(row.visitors, 1);
});

test('share kit tags every channel', function () {
  var kit = mkLib.shareKit('https://seewhylive.online', 'room1', 'Swany Host', 'friday');
  assert.strictEqual(kit.length, mkLib.CHANNELS.length);
  var u = new URL(kit[0].url);
  assert.strictEqual(u.searchParams.get('room'), 'room1');
  assert.strictEqual(u.searchParams.get('utm_campaign'), 'friday');
  assert.strictEqual(u.searchParams.get('ref'), 'SwanyHost');
});

/* ── Affiliates ── */
test('creator program: rate bounds, no self-affiliation, cut from the creator share', function () {
  var s = setup();
  assert.ok(s.aff.setProgram('creator1', { ratePct: 40 }).error);
  assert.ok(s.aff.join('fan1', 'creator', 'creator1').error, 'no program yet');
  s.aff.setProgram('creator1', { ratePct: 10 });
  assert.ok(s.aff.join('creator1', 'creator', 'creator1').error);
  var a = s.aff.join('fan1', 'creator', 'creator1').affiliate;
  assert.ok(/^[0-9A-F]{8}$/.test(a.code));
  assert.strictEqual(s.aff.join('fan1', 'creator', 'creator1').affiliate.code, a.code, 'idempotent');
  assert.ok(s.aff.attribute('fan1', a.code).error, 'self-referral');
  s.aff.attribute('buyer1', a.code);
  var cut = s.aff.creatorCut('creator1', 'buyer1', 1000, 900);
  assert.strictEqual(cut.cents, 100); assert.strictEqual(cut.meta.aff_id, a.id);
  assert.strictEqual(s.aff.creatorCut('creator1', 'stranger', 1000, 900).cents, 0);
  // first click keeps the credit inside the window
  var b = s.aff.join('fan2', 'creator', 'creator1').affiliate;
  assert.strictEqual(s.aff.attribute('buyer1', b.code).kept, false);
  assert.strictEqual(s.aff.creatorCut('creator1', 'buyer1', 1000, 900).meta.aff_id, a.id);
  s.c.t += 31 * 86400;
  assert.strictEqual(s.aff.creatorCut('creator1', 'buyer1', 1000, 900).cents, 0, 'window over');
});

test('commissions: recorded from payment, held, approved, paid, reversed on refund', function () {
  var s = setup();
  s.aff.setProgram('creator1', { ratePct: 20 });
  var a = s.aff.join('fan1', 'creator', 'creator1').affiliate;
  s.aff.attribute('buyer1', a.code);
  var cut = s.aff.creatorCut('creator1', 'buyer1', 20000, 18000);
  var pi = { id: 'pi_9', amount_received: 20000, metadata: Object.assign({ type: 'gift' }, cut.meta) };
  assert.ok(s.aff.recordCreatorSale(pi));
  assert.strictEqual(s.aff.recordCreatorSale(pi), null, 'idempotent');
  var sum = s.aff.summary('fan1').totals;
  assert.strictEqual(sum.pendingCents, 4000);
  assert.strictEqual(s.aff.payable().length, 0, 'held');
  s.c.t += 31 * 86400;
  assert.strictEqual(s.aff.payable()[0].cents, 4000);
  var paid = s.aff.markPaid('fan1', 'manual', 'chk-1');
  assert.strictEqual(paid.cents, 4000);
  assert.strictEqual(s.aff.summary('fan1').totals.paidCents, 4000);
  assert.strictEqual(s.aff.programStats('creator1').commissionCents, 4000);
  // a refunded sale is reversed while still held
  s.aff.attribute('buyer2', a.code);
  var cut2 = s.aff.creatorCut('creator1', 'buyer2', 1000, 900);
  s.aff.recordCreatorSale({ id: 'pi_10', amount: 1000, metadata: cut2.meta });
  assert.strictEqual(s.aff.reverse('pi_10'), 1);
  assert.strictEqual(s.aff.summary('fan1').totals.reversedCents, 200);
});

test('platform affiliates earn on plan payments; legacy referral codes count', function () {
  var s = setup();
  var a = s.aff.join('promoter', 'platform').affiliate;
  s.aff.attribute('creatorX', a.code);
  assert.ok(s.aff.recordPlanPayment('creatorX', 'in_1', 4900));
  assert.strictEqual(s.aff.summary('promoter').totals.pendingCents, 980);
  assert.ok(s.aff.recordPlanPayment('legacy-kid', 'in_2', 1900));
  assert.strictEqual(s.aff.summary('old-referrer').totals.pendingCents, 380);
  assert.strictEqual(s.aff.recordPlanPayment('nobody', 'in_3', 1900), null);
  s.c.t += 400 * 86400;
  assert.strictEqual(s.aff.recordPlanPayment('creatorX', 'in_4', 4900), null, '12 months over');
});

test('content links: https only, per-room, click counts', function () {
  var s = setup();
  assert.ok(s.aff.addLink('c1', { title: 'Mic', url: 'http://shop.test' }).error);
  var l = s.aff.addLink('c1', { title: 'My mic', url: 'https://shop.test/mic', roomId: 'r1', pinned: true }).link;
  s.aff.addLink('c1', { title: 'Every room', url: 'https://shop.test/any' });
  assert.strictEqual(s.aff.linksFor('c1', 'r1').length, 2);
  assert.strictEqual(s.aff.linksFor('c1', 'r2').length, 1);
  assert.strictEqual(s.aff.linksFor('c1', 'r1')[0].url, undefined, 'public view hides the raw link');
  assert.strictEqual(s.aff.clickLink(l.id), 'https://shop.test/mic');
  assert.ok(!s.aff.updateLink('someone-else', l.id, { active: false }));
  assert.ok(s.aff.updateLink('c1', l.id, { active: false }));
  assert.strictEqual(s.aff.clickLink(l.id), null);
});

test('stripe charge builders take the affiliate cut inside the platform fee', function () {
  var src = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  assert.strictEqual((src.match(/application_fee_amount: platformCents \+ _aff\.cents/g) || []).length, 2);
  assert.ok(/piOptions\.application_fee_amount = platformCents \+ _aff\.cents/.test(src));
  assert.ok(/Math\.floor\(creatorCents \/ 2\)/.test(src), 'cut capped at half the creator share');
});

test('stage promote honours the plan cap', function () {
  var sq = require('../lib/stageQueue');
  var room = { guests: new Map([['s1', { guestId: 'g1', role: 'guest' }]]), viewers: new Map(), stageApproved: new Set(['g1']) };
  var r = sq.promote({ io: { sockets: { adapter: { rooms: new Map() } } }, stageLimit: function () { return 1; } }, 'room', room, 'g2');
  assert.strictEqual(r.reason, 'plan_limit');
});

test('fan subscriptions: 10% fee plus the affiliate rate, carried to every renewal', function () {
  var stripeMod = require('../stripe');
  var s = setup();
  s.aff.setProgram('creator1', { ratePct: 20 });
  var a = s.aff.join('fan1', 'creator', 'creator1').affiliate;
  s.aff.attribute('buyer1', a.code);
  stripeMod.registerAffiliateCut(function (acct, buyer, amount, creatorCents) {
    return acct === 'acct_creator1xx' ? s.aff.creatorCut('creator1', buyer, amount, creatorCents) : null;
  });
  var plain = stripeMod.creatorSubscriptionTerms('acct_creator1xx', 'stranger', 999);
  assert.strictEqual(plain.application_fee_percent, 10);
  assert.strictEqual(plain.transfer_data.destination, 'acct_creator1xx');
  assert.deepStrictEqual(plain.metadata, {});
  var t = stripeMod.creatorSubscriptionTerms('acct_creator1xx', 'buyer1', 1000);
  assert.strictEqual(t.application_fee_percent, 30, '10% platform + the 20% affiliate rate (out of the creator share)');
  assert.strictEqual(t.metadata.aff_bps, '2000');
  assert.strictEqual(t.metadata.aff_id, a.id);
  // a renewal invoice records the commission from the subscription metadata
  var app = { use: function () {}, get: function () {}, post: function () {} };
  var pass = function (q, r, n) { n(); }; pass.requireRole = function () { return pass; }; pass.requireSiteOperator = pass;
  var onEvent = require('../routes/growth').register(app, { db: s.db, requireAuth: pass, billing: s.billing, marketing: s.mk,
    affiliates: s.aff, stripeModule: stripeMod, logger: { warn: function () {}, info: function () {} } });
  onEvent({ type: 'invoice.paid', data: { object: { id: 'in_77', subscription: 'sub_fan', amount_paid: 1000,
    subscription_details: { metadata: Object.assign({ type: 'creator_subscription' }, t.metadata) } } } });
  assert.strictEqual(s.aff.summary('fan1').totals.pendingCents, 200);
  stripeMod.registerAffiliateCut(null);
});
