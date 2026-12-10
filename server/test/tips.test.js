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
};

var base, server;
test.before(function () {
  var app = express();
  app.use(express.json());
  tips.register(app, { getStripe: function () { return fakeStripe; }, logger: { warn: function () {} }, createMax: 1000,
    env: { FRONTEND_ORIGIN: 'https://seewhylive.online', TIP_RETURN_ORIGINS: 'https://app.example.test' } });
  return new Promise(function (r) { server = app.listen(0, function () { base = 'http://127.0.0.1:' + server.address().port + '/api'; r(); }); });
});
test.after(function () { server.close(); });
test.beforeEach(function () { sessions.length = 0; });

function post(body) {
  return fetch(base + '/tips/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
}
var ok = { creatorAccount: 'acct_1ReadyCreator', amountCents: 1000, kind: 'tip', creatorId: 'c1', roomId: 'r1', senderName: 'Ana', message: 'gg', returnUrl: 'https://app.example.test/LiveRoom?id=r1' };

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
