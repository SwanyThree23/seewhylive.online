'use strict';
var test = require('node:test');
var assert = require('node:assert');
var h = require('./helpers');

// Stub Stripe: record the checkout session instead of calling the API.
var sessions = [];
var stripePath = require.resolve('../stripe');
require.cache[stripePath] = {
  id: stripePath, filename: stripePath, loaded: true,
  exports: { getStripe: function() { return { checkout: { sessions: { create: async function(o) { sessions.push(o); return { url: 'https://checkout.test/s' }; } } } }; } },
};
var router = require('../routes');

var api;
test.before(async function() { api = await h.startApi(router); });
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
