'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var express = require('express');
var tipJar = require('../routes/tipJar');

var sessions = [];
var stored = {};
var accounts = { acct_1ReadyCreator: { charges_enabled: true }, acct_1NotReadyYet: { charges_enabled: false } };
var fakeStripe = {
  accounts: { retrieve: async function (id) { if (!accounts[id]) throw new Error('No such account'); return accounts[id]; } },
  checkout: { sessions: {
    create: async function (o) { var s = Object.assign({ id: 'cs_test_' + 'a'.repeat(20) + sessions.length, url: 'https://checkout.stripe.com/c/pay/x', status: 'open', payment_status: 'unpaid', amount_total: o.line_items[0].price_data.unit_amount }, o); sessions.push(o); stored[s.id] = s; return s; },
    retrieve: async function (id) { if (!stored[id]) throw new Error('nope'); return stored[id]; },
  } },
};
var creators = {
  sam: { id: 'u-sam', name: 'Sam', avatarUrl: 'https://cdn.example/a.png', avatarEmoji: null, acct: 'acct_1ReadyCreator' },
  newbie: { id: 'u-new', name: 'Newbie', avatarUrl: 'javascript:alert(1)', acct: 'acct_1NotReadyYet' },
};
var lookups = [];
var base, server;
test.before(function () {
  var app = express();
  app.use(express.json());
  app.use(function (req, res, next) { req.tenantId = 'tenant-1'; next(); });
  app.use('/api/tipjar', tipJar.create({
    getStripe: function () { return fakeStripe; }, origin: 'https://seewhylive.online', logger: { warn: function () {} }, payMax: 1000,
    requireAuth: function (req, res, next) { if (req.headers.authorization !== 'Bearer ok') return res.status(401).json({}); req.user = { id: 'u-sam' }; next(); },
    lookupSelf: async function (id) { return id === 'u-sam' ? { username: 'sam', acct: 'acct_1ReadyCreator' } : null; },
    lookupCreator: async function (u, t) { lookups.push([u, t]); return creators[u.toLowerCase()] || null; },
  }));
  return new Promise(function (r) { server = app.listen(0, function () { base = 'http://127.0.0.1:' + server.address().port + '/api/tipjar'; r(); }); });
});
test.after(function () { server.close(); });

function j(r) { return r.json().then(function (x) { x._status = r.status; return x; }); }
function pay(u, body) { return fetch(base + '/' + u + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(j); }

test('info: public fields only, never the Stripe account; tenant-scoped lookup', async function () {
  var r = await fetch(base + '/sam?amounts=2,5,5,1000,abc').then(j);
  assert.strictEqual(r._status, 200);
  assert.strictEqual(r.name, 'Sam');
  assert.strictEqual(r.open, true);
  assert.deepStrictEqual(r.amounts, [200, 500]);
  assert.strictEqual(r.creatorShare, 90);
  assert.ok(JSON.stringify(r).indexOf('acct_') < 0);
  assert.deepStrictEqual(lookups[lookups.length - 1], ['sam', 'tenant-1']);
  var n = await fetch(base + '/newbie').then(j);
  assert.strictEqual(n.open, false);
  assert.strictEqual(n.avatarUrl, null, 'only https avatars');
  assert.strictEqual((await fetch(base + '/nobody').then(j))._status, 404);
  assert.strictEqual((await fetch(base + '/' + encodeURIComponent('bad name!')).then(j))._status, 404);
});

test('checkout: 90/10 destination charge to the looked-up account, back to the tip jar', async function () {
  sessions.length = 0;
  var r = await pay('sam', { amountCents: 1000, name: 'Ana\u0000', message: '  great   show ', creatorAccount: 'acct_1Attacker' });
  assert.strictEqual(r._status, 200);
  assert.ok(/^https:\/\/checkout\.stripe\.com\//.test(r.url));
  var s = sessions[0];
  assert.strictEqual(s.payment_intent_data.transfer_data.destination, 'acct_1ReadyCreator');
  assert.strictEqual(s.payment_intent_data.application_fee_amount, 100);
  assert.strictEqual(s.metadata.type, 'tipjar');
  assert.strictEqual(s.metadata.creatorId, 'u-sam');
  assert.strictEqual(s.metadata.tenantId, 'tenant-1');
  assert.strictEqual(s.metadata.senderName, 'Ana');
  assert.strictEqual(s.metadata.message, 'great show');
  assert.strictEqual(s.success_url, 'https://seewhylive.online/tipjar.html?u=sam&tip_session={CHECKOUT_SESSION_ID}');
  assert.strictEqual(s.cancel_url, 'https://seewhylive.online/tipjar.html?u=sam&tip=cancel');
});

test('checkout refused: bad amounts, tips not open, unknown creator', async function () {
  assert.strictEqual((await pay('sam', { amountCents: 99 }))._status, 400);
  assert.strictEqual((await pay('sam', { amountCents: 50001 }))._status, 400);
  assert.strictEqual((await pay('sam', { amountCents: 'x' }))._status, 400);
  assert.strictEqual((await pay('newbie', { amountCents: 500 }))._status, 409);
  assert.strictEqual((await pay('nobody', { amountCents: 500 }))._status, 404);
});

test('session status: tip jar sessions only, no payer details', async function () {
  sessions.length = 0;
  await pay('sam', { amountCents: 700, name: 'Ana' });
  var id = Object.keys(stored).pop();
  var r = await fetch(base + '/session/' + id).then(j);
  assert.deepStrictEqual([r.paid, r.amountCents, r.creatorName, r.senderName], [false, 700, 'Sam', 'Ana']);
  stored[id].status = 'complete'; stored[id].payment_status = 'paid'; stored[id].customer_details = { email: 'fan@example.com' };
  r = await fetch(base + '/session/' + id).then(j);
  assert.strictEqual(r.paid, true);
  assert.ok(JSON.stringify(r).indexOf('@') < 0);
  stored.cs_test_otherkindxxxxxxxxx = { metadata: { type: 'base44_tip' } };
  assert.strictEqual((await fetch(base + '/session/cs_test_otherkindxxxxxxxxx').then(j))._status, 404);
  assert.strictEqual((await fetch(base + '/session/nope').then(j))._status, 400);
});

test('me/link: signed-in creator gets their link', async function () {
  assert.strictEqual((await fetch(base + '/me/link').then(j))._status, 401);
  var r = await fetch(base + '/me/link', { headers: { Authorization: 'Bearer ok' } }).then(j);
  assert.deepStrictEqual([r.username, r.url, r.open], ['sam', 'https://seewhylive.online/tipjar.html?u=sam', true]);
});

test('page options and amount parsing', async function () {
  var o = await import(path.join(__dirname, '..', '..', 'frontend', 'src', 'tipjar', 'options.js'));
  var p = o.parseTipJar({ pathname: '/tipjar/sam', search: '?theme=light&compact=1&amounts=3,5<x>&tip_session=cs_test_aaaaaaaaaaaa' });
  assert.deepStrictEqual([p.username, p.theme, p.compact, p.amounts, p.session], ['sam', 'light', true, '3,5', 'cs_test_aaaaaaaaaaaa']);
  assert.strictEqual(o.parseTipJar({ pathname: '/tipjar/%3Cscript%3E', search: '?tip_session=bad' }).username, '');
  assert.strictEqual(o.parseTipJar({ pathname: '/tipjar/sam', search: '?tip_session=bad' }).session, '');
  assert.strictEqual(o.dollars(500), '$5');
  assert.strictEqual(o.dollars(450), '$4.50');
  assert.strictEqual(o.centsFrom('$4.50', 100, 50000), 450);
  assert.strictEqual(o.centsFrom('0.5', 100, 50000), 0);
  assert.strictEqual(o.centsFrom('abc', 100, 50000), 0);
  assert.deepStrictEqual(tipJar.parseAmounts(''), [300, 500, 1000, 2000]);
});
