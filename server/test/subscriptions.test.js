'use strict';
var test = require('node:test');
var assert = require('node:assert');
var h = require('./helpers');
var router = require('../routes');

var api;
test.before(async function() { api = await h.startApi(router); });
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });
test.beforeEach(function() { h.reset(); });

var ME = '11111111-1111-4111-8111-111111111111';
var CREATOR = '22222222-2222-4222-8222-222222222222';
var OTHER = '33333333-3333-4333-8333-333333333333';

test('BYPASS: POST /subscriptions cannot create an active subscription without paying', async function() {
  var res = await h.call(api.base, 'POST', '/subscriptions', { user: ME, body: { creator_id: CREATOR, tier_name: 'VIP', price: 0 } });
  assert.strictEqual(res.status, 402);
  assert.ok(!h.queries.some(function(q) { return /INSERT INTO creator_subscriptions/i.test(q.sql); }), 'no subscription row written');
});

test('BYPASS: cannot list another user\'s subscriptions', async function() {
  var res = await h.call(api.base, 'GET', '/subscriptions?user_id=' + OTHER, { user: ME });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(h.queries.length, 0);
});

test('BYPASS: asking about another creator only returns my own subscription to them', async function() {
  var res = await h.call(api.base, 'GET', '/subscriptions?creator_id=' + CREATOR, { user: ME });
  assert.strictEqual(res.status, 200);
  var q = h.queries[0];
  assert.match(q.sql, /s\.creator_id=\$2/);
  assert.match(q.sql, /s\.user_id=\$3/);
  assert.deepStrictEqual(q.params.slice(1), [CREATOR, ME]);
});

test('a creator can list their own subscribers', async function() {
  var res = await h.call(api.base, 'GET', '/subscriptions?creator_id=' + ME, { user: ME });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(h.queries[0].params.slice(1), [ME]);
  assert.doesNotMatch(h.queries[0].sql, /s\.user_id=\$/);
});

test('a user can list their own subscriptions', async function() {
  var res = await h.call(api.base, 'GET', '/subscriptions?user_id=' + ME, { user: ME });
  assert.strictEqual(res.status, 200);
});
