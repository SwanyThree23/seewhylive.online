'use strict';
var test = require('node:test');
var assert = require('node:assert');
var express = require('express');
var tips = require('../routes/tips');

var sessions = [];
var stored = {};
var accounts = { acct_1ReadyCreator: { charges_enabled: true }, acct_1NotReadyYet: { charges_enabled: false } };
var fakeStripe = {
  accounts: { retrieve: async function (id) { if (!accounts[id]) throw new Error('No such account'); return accounts[id]; } },
  checkout: { sessions: {
    create: async function (o) { var s = Object.assign({ id: 'cs_test_' + 'a'.repeat(20) + sessions.length, url: 'https://checkout.test/x', payment_status: 'unpaid', amount_total: o.line_items[0].price_data.unit_amount }, o); sessions.push(o); stored[s.id] = s; return s; },
    retrieve: async function (id) { if (!stored[id]) throw new Error('nope'); return stored[id]; },
  } },
  disputes: { list: async function (q) { return { data: disputes[q.charge] ? [disputes[q.charge]] : [] }; } },
  subscriptions: { retrieve: async function (id) { subCalls++; if (!subs[id]) throw new Error('No such subscription'); return subs[id]; } },
};
var subs = {};
var disputes = {};
var subCalls = 0;

var base, server;
test.before(function () {
  var app = express();
  app.use(express.json());
  tips.register(app, { getStripe: function () { return fakeStripe; }, logger: { warn: function () {} }, createMax: 1000,
    env: { FRONTEND_ORIGIN: 'https://seewhylive.online', TIP_RETURN_ORIGINS: 'https://app.example.test', STRIPE_PORTAL_LOGIN_URL: 'https://billing.stripe.com/p/login/test_abc' } });
  return new Promise(function (r) { server = app.listen(0, function () { base = 'http://127.0.0.1:' + server.address().port + '/api'; r(); }); });
});
test.after(function () { server.close(); });
test.beforeEach(function () { sessions.length = 0; });

function post(body) {
  return fetch(base + '/tips/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
}
var ok = { creatorAccount: 'acct_1ReadyCreator', amountCents: 1000, kind: 'tip', creatorId: 'c1', roomId: 'r1', creatorName: 'Sam', senderName: 'Ana', message: 'gg', returnUrl: 'https://app.example.test/LiveRoom?id=r1' };

test('a tip is a Connect destination charge: 90% creator, 10% platform', async function () {
  var r = await post(ok);
  assert.strictEqual(r._status, 200);
  assert.strictEqual(r.creatorCents, 900);
  var s = sessions[0];
  assert.strictEqual(s.mode, 'payment');
  assert.strictEqual(s.payment_intent_data.application_fee_amount, 100);
  assert.strictEqual(s.payment_intent_data.transfer_data.destination, 'acct_1ReadyCreator');
  assert.strictEqual(s.line_items[0].price_data.unit_amount, 1000);
  assert.strictEqual(s.metadata.type, 'base44_tip');
  assert.ok(s.success_url.indexOf('https://app.example.test/LiveRoom?id=r1&tip_session={CHECKOUT_SESSION_ID}') === 0);
});

test('the creator share is whole cents (floor); the platform fee is the rest', async function () {
  await post(Object.assign({}, ok, { amountCents: 499 }));
  assert.strictEqual(sessions[0].payment_intent_data.application_fee_amount, 50);
});

test('refused: no Stripe account, account not ready, unknown account, bad amounts', async function () {
  assert.strictEqual((await post(Object.assign({}, ok, { creatorAccount: '' })))._status, 409);
  assert.strictEqual((await post(Object.assign({}, ok, { creatorAccount: 'acct_1NotReadyYet' })))._status, 409);
  assert.strictEqual((await post(Object.assign({}, ok, { creatorAccount: 'acct_1SomeoneElse0' })))._status, 409);
  assert.strictEqual((await post(Object.assign({}, ok, { amountCents: 50 })))._status, 400);
  assert.strictEqual((await post(Object.assign({}, ok, { amountCents: 60000 })))._status, 400);
  assert.strictEqual((await post(Object.assign({}, ok, { amountCents: 'abc' })))._status, 400);
  assert.strictEqual(sessions.length, 0);
});

test('no open redirect: foreign return URLs fall back to the app', async function () {
  await post(Object.assign({}, ok, { returnUrl: 'https://evil.test/steal' }));
  assert.ok(sessions[0].success_url.indexOf('https://seewhylive.online/?tip_session=') === 0);
  assert.strictEqual(tips.safeReturnUrl('javascript:alert(1)', { FRONTEND_ORIGIN: 'https://seewhylive.online' }), 'https://seewhylive.online/');
});

test('status check: paid only when Stripe says so; other sessions are not exposed', async function () {
  var r = await post(ok);
  var get = function (id) { return fetch(base + '/tips/checkout/' + id).then(function (x) { return x.json().then(function (j) { j._status = x.status; return j; }); }); };
  var s1 = await get(r.id);
  assert.strictEqual(s1.paid, false);
  stored[r.id].payment_status = 'paid'; stored[r.id].status = 'complete';
  var s2 = await get(r.id);
  assert.strictEqual(s2.paid, true);
  assert.strictEqual(s2.amountCents, 1000);
  assert.strictEqual(s2.creatorCents, 900);
  assert.strictEqual(s2.senderName, 'Ana');
  assert.strictEqual(s2.creatorName, 'Sam');
  stored['cs_test_' + 'b'.repeat(20)] = { id: 'cs_test_' + 'b'.repeat(20), payment_status: 'paid', metadata: { type: 'boost' } };
  assert.strictEqual((await get('cs_test_' + 'b'.repeat(20)))._status, 404);
  assert.strictEqual((await get('nope'))._status, 400);
});

test('monthly subscriptions: 10% application fee on every invoice, paid out to the creator', async function () {
  var r = await post(Object.assign({}, ok, { kind: 'subscription', tier: 'silver', amountCents: 999 }));
  assert.strictEqual(r._status, 200);
  var s = sessions[0];
  assert.strictEqual(s.mode, 'subscription');
  assert.strictEqual(s.line_items[0].price_data.recurring.interval, 'month');
  assert.strictEqual(s.subscription_data.application_fee_percent, 10);
  assert.strictEqual(s.subscription_data.transfer_data.destination, 'acct_1ReadyCreator');
  assert.strictEqual(s.metadata.tier, 'silver');
  assert.strictEqual(s.payment_intent_data, undefined);
  stored[r.id].status = 'complete'; stored[r.id].payment_status = 'paid'; stored[r.id].subscription = 'sub_123';
  var got = await fetch(base + '/tips/checkout/' + r.id).then(function (x) { return x.json(); });
  assert.strictEqual(got.paid, true);
  assert.strictEqual(got.subscriptionId, 'sub_123');
  assert.strictEqual(got.tier, 'silver');
});

function subStatus(ids) {
  return fetch(base + '/tips/subscriptions/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids }) })
    .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
}

test('subscription status: cancellations and failed renewals reach the app', async function () {
  var fan = { type: 'base44_tip', kind: 'subscription' };
  subs.sub_activeFan01 = { id: 'sub_activeFan01', status: 'active', cancel_at_period_end: true, current_period_end: 1800000000, metadata: fan, customer: 'cus_secret' };
  subs.sub_cardFailed1 = { id: 'sub_cardFailed1', status: 'past_due', items: { data: [{ current_period_end: 1790000000 }] }, metadata: fan };
  subs.sub_cancelled1 = { id: 'sub_cancelled1', status: 'canceled', ended_at: 1780000000, metadata: fan };
  subs.sub_gaveUpOn01 = { id: 'sub_gaveUpOn01', status: 'unpaid', metadata: fan };
  subs.sub_otherKind1 = { id: 'sub_otherKind1', status: 'active', metadata: { type: 'creator_plan' } };
  var r = await subStatus(['sub_activeFan01', 'sub_cardFailed1', 'sub_cancelled1', 'sub_gaveUpOn01', 'sub_otherKind1', 'sub_missingOne1', 'bad id', 'sub_activeFan01']);
  assert.strictEqual(r._status, 200);
  var by = {};
  r.subscriptions.forEach(function (x) { by[x.id] = x; });
  assert.strictEqual(r.subscriptions.length, 6);   // bad id and the repeat dropped
  assert.deepStrictEqual([by.sub_activeFan01.status, by.sub_activeFan01.active, by.sub_activeFan01.cancelAtPeriodEnd], ['active', true, true]);
  assert.strictEqual(by.sub_activeFan01.currentPeriodEnd, new Date(1800000000 * 1000).toISOString());
  assert.strictEqual(by.sub_activeFan01.manageUrl, 'https://billing.stripe.com/p/login/test_abc');
  assert.strictEqual(by.sub_activeFan01.customer, undefined);
  assert.deepStrictEqual([by.sub_cardFailed1.status, by.sub_cardFailed1.active, by.sub_cardFailed1.paymentFailed], ['past_due', true, true]);
  assert.strictEqual(by.sub_cardFailed1.currentPeriodEnd, new Date(1790000000 * 1000).toISOString());
  assert.deepStrictEqual([by.sub_cancelled1.status, by.sub_cancelled1.active], ['cancelled', false]);
  assert.strictEqual(by.sub_cancelled1.endedAt, new Date(1780000000 * 1000).toISOString());
  assert.deepStrictEqual([by.sub_gaveUpOn01.status, by.sub_gaveUpOn01.active, by.sub_gaveUpOn01.paymentFailed], ['expired', false, true]);
  assert.deepStrictEqual(by.sub_otherKind1, { id: 'sub_otherKind1', status: 'unknown' });   // not a fan subscription
  assert.deepStrictEqual(by.sub_missingOne1, { id: 'sub_missingOne1', status: 'unknown' });
});

test('subscription status: cached for a minute, batch size capped, ids required', async function () {
  var before = subCalls;
  await subStatus(['sub_activeFan01']);
  assert.strictEqual(subCalls, before);   // served from the cache filled above
  var many = [];
  for (var i = 0; i < tips.MAX_SUB_BATCH + 1; i++) many.push('sub_manyMany' + String(i).padStart(3, '0'));
  assert.strictEqual((await subStatus(many))._status, 400);
  assert.strictEqual((await subStatus([]))._status, 400);
  assert.strictEqual(tips.appStatus('incomplete'), 'pending');
  assert.strictEqual(tips.appStatus('trialing'), 'active');
});

test('the creator tier id rides along to the app', async function () {
  var r = await post(Object.assign({}, ok, { kind: 'subscription', tier: 'gold', tierId: 'tier_abc', amountCents: 1500 }));
  stored[r.id].status = 'complete'; stored[r.id].payment_status = 'paid';
  var got = await fetch(base + '/tips/checkout/' + r.id).then(function (x) { return x.json(); });
  assert.strictEqual(got.tierId, 'tier_abc');
});

test('pay-per-view: a one-off 90/10 charge that names the event it unlocks', async function () {
  var r = await post(Object.assign({}, ok, { kind: 'ppv', itemId: 'evt_42', label: 'Finale night', amountCents: 1500 }));
  assert.strictEqual(r._status, 200);
  var s = sessions[0];
  assert.strictEqual(s.mode, 'payment');
  assert.strictEqual(s.payment_intent_data.application_fee_amount, 150);
  stored[r.id].status = 'complete'; stored[r.id].payment_status = 'paid';
  var got = await fetch(base + '/tips/checkout/' + r.id).then(function (x) { return x.json(); });
  assert.deepStrictEqual([got.kind, got.itemId, got.amountCents], ['ppv', 'evt_42', 1500]);
});

test('payment state: refunds and disputes are reported, nothing else leaks', async function () {
  var tip = { type: 'base44_tip', kind: 'ppv' };
  function sess(id, charge, extra) {
    stored[id] = Object.assign({ id: id, status: 'complete', payment_status: 'paid', metadata: tip,
      payment_intent: charge ? { id: 'pi_' + id.slice(-6), latest_charge: charge } : null, customer_details: { email: 'secret@x.test' } }, extra || {});
  }
  var ids = ['cs_test_paidOkay00001', 'cs_test_refunded00001', 'cs_test_partialRef0001', 'cs_test_disputeOpen001', 'cs_test_disputeWon0001', 'cs_test_unpaidSess0001', 'cs_test_otherKind00001'];
  sess(ids[0], { id: 'ch_a', refunded: false, amount_refunded: 0, disputed: false });
  sess(ids[1], { id: 'ch_b', refunded: true, amount_refunded: 1500, disputed: false });
  sess(ids[2], { id: 'ch_c', refunded: false, amount_refunded: 200, disputed: false });
  sess(ids[3], { id: 'ch_d', refunded: false, amount_refunded: 0, disputed: true });
  sess(ids[4], { id: 'ch_e', refunded: false, amount_refunded: 0, disputed: true });
  sess(ids[5], null, { status: 'open', payment_status: 'unpaid' });
  sess(ids[6], { id: 'ch_g', refunded: true }, { metadata: { type: 'boost' } });
  disputes.ch_d = { status: 'needs_response' };
  disputes.ch_e = { status: 'won' };
  var r = await fetch(base + '/tips/payments/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids.concat(['bad']) }) })
    .then(function (x) { return x.json(); });
  var by = {};
  r.payments.forEach(function (p) { by[p.id] = p; });
  assert.deepStrictEqual(ids.map(function (id) { return by[id].state; }), ['paid', 'refunded', 'partially_refunded', 'disputed', 'paid', 'unpaid', 'unknown']);
  assert.strictEqual(r.payments.length, ids.length);
  assert.deepStrictEqual(Object.keys(by[ids[1]]).sort(), ['id', 'state']);
});

test('store items: in a room the host gets 90%; outside a room the platform keeps it all', async function () {
  var inRoom = await post(Object.assign({}, ok, { kind: 'virtual_good', itemId: 'vg_1', amountCents: 500 }));
  assert.strictEqual(inRoom._status, 200);
  assert.strictEqual(sessions[0].payment_intent_data.transfer_data.destination, 'acct_1ReadyCreator');
  assert.strictEqual(sessions[0].payment_intent_data.application_fee_amount, 50);
  sessions.length = 0;
  var platform = await post({ kind: 'virtual_good', platformOnly: true, itemId: 'vg_1', amountCents: 500, senderId: 'u1', returnUrl: 'https://app.example.test/Store' });
  assert.strictEqual(platform._status, 200);
  assert.deepStrictEqual([platform.creatorCents, platform.platformCents], [0, 500]);
  var s = sessions[0];
  assert.strictEqual(s.payment_intent_data.transfer_data, undefined);
  assert.strictEqual(s.payment_intent_data.application_fee_amount, undefined);
  assert.strictEqual(s.metadata.creatorCents, '0');
  sessions.length = 0;
  // Only store items may skip the creator.
  assert.strictEqual((await post({ kind: 'tip', platformOnly: true, amountCents: 500 }))._status, 409);
  assert.strictEqual(sessions.length, 0);
});
