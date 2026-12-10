'use strict';
var test = require('node:test');
var assert = require('node:assert');
var os = require('os');
var path = require('path');
var fs = require('fs');
var Database = require('better-sqlite3');

// The creator's connected Stripe account lives in the routes' SQLite.
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seewhy-sub-'));
process.env.DB_PATH = path.join(dir, 'test.db');
var h = require('./helpers');

// Stub Stripe: record the checkout session instead of calling the API.
var sessions = [];
var stripePath = require.resolve('../stripe');
require.cache[stripePath] = {
  id: stripePath, filename: stripePath, loaded: true,
  exports: {
    getStripe: function() { return { checkout: { sessions: { create: async function(o) { sessions.push(o); return { url: 'https://checkout.test/s' }; } } } }; },
    creatorSubscriptionTerms: function(acct) { return { application_fee_percent: 10, transfer_data: { destination: acct }, metadata: {} }; },
  },
};
var router = require('../routes');

var api;
var NO_STRIPE = '55555555-5555-4555-8555-555555555555';
test.before(async function() {
  var db = new Database(process.env.DB_PATH);
  db.exec('CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, stripe_account_id TEXT)');
  db.prepare('INSERT INTO user_profiles VALUES (?, ?)').run('22222222-2222-4222-8222-222222222222', 'acct_1TestCreator00');
  db.close();
  api = await h.startApi(router);
});
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });
test.beforeEach(function() { h.reset(); sessions.length = 0; });

var ME = '11111111-1111-4111-8111-111111111111';
var CREATOR = '22222222-2222-4222-8222-222222222222';
var TIER = '44444444-4444-4444-8444-444444444444';

function sub(body) { return h.call(api.base, 'POST', '/payments/subscribe', { user: ME, body: body }); }

test('BYPASS: client-sent amountCents is ignored for default tiers', async function() {
  var res = await sub({ creatorId: CREATOR, tier: 'ride_or_die', amountCents: 100 });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(sessions[0].line_items[0].price_data.unit_amount, 2499);
  assert.strictEqual(sessions[0].metadata.amountCents, '2499');
  assert.strictEqual(sessions[0].metadata.tier, 'ride_or_die');
});

test('fan subscriptions pay the creator 90% through Stripe Connect', async function() {
  var res = await sub({ creatorId: CREATOR, tier: 'fan' });
  assert.strictEqual(res.status, 200);
  var sd = sessions[0].subscription_data;
  assert.strictEqual(sd.transfer_data.destination, 'acct_1TestCreator00');
  assert.strictEqual(sd.application_fee_percent, 10);
  assert.strictEqual(sd.metadata.creatorId, CREATOR);
});

test('no subscription checkout when the creator has not connected Stripe', async function() {
  var res = await sub({ creatorId: NO_STRIPE, tier: 'fan' });
  assert.strictEqual(res.status, 409);
  assert.strictEqual(sessions.length, 0);
});

test('default tier prices: fan 499, supporter 999', async function() {
  await sub({ creatorId: CREATOR, tier: 'fan' });
  await sub({ creatorId: CREATOR, tier: 'supporter' });
  assert.deepStrictEqual(sessions.map(function(s) { return s.line_items[0].price_data.unit_amount; }), [499, 999]);
});

test('unknown tier is refused', async function() {
  var res = await sub({ creatorId: CREATOR, tier: 'superfan' });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(sessions.length, 0);
});

test('BYPASS: creator tier price comes from the database, scoped to creator and tenant', async function() {
  h.setRows([{ id: TIER, name: 'Inner Circle', price: '15.00' }]);
  var res = await sub({ creatorId: CREATOR, tierId: TIER, amountCents: 100 });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(h.queries[0].params, [TIER, CREATOR, 'tenant-1']);
  var s = sessions[0];
  assert.strictEqual(s.line_items[0].price_data.unit_amount, 1500);
  assert.strictEqual(s.line_items[0].price_data.product_data.name, 'Inner Circle Subscription');
  assert.strictEqual(s.metadata.tier, 'supporter');
  assert.strictEqual(s.metadata.tierId, TIER);
});

test('a tier of another creator (or missing) is 404', async function() {
  h.setRows([]);
  var res = await sub({ creatorId: CREATOR, tierId: TIER });
  assert.strictEqual(res.status, 404);
  assert.strictEqual(sessions.length, 0);
});

test('a creator tier under $1 is refused', async function() {
  h.setRows([{ id: TIER, name: 'Free', price: '0' }]);
  var res = await sub({ creatorId: CREATOR, tierId: TIER });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(sessions.length, 0);
});

test('cannot subscribe to yourself', async function() {
  var res = await sub({ creatorId: ME, tier: 'fan' });
  assert.strictEqual(res.status, 400);
});
