'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
// Fan subscriptions are the SQLite table the Stripe checkout webhook fills.
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subs-'));
process.env.DB_PATH = path.join(dir, 'seewhy.db');
var h = require('./helpers');
var router = require('../routes');
require('../moderation');
var Database = require('better-sqlite3');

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

function seed() {
  var db = new Database(process.env.DB_PATH);
  db.prepare('DELETE FROM subscriptions').run();
  var ins = db.prepare("INSERT INTO subscriptions (id, subscriber_id, creator_id, tier, amount_cents, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', 1, 1)");
  ins.run('aaaaaaaa-0000-4000-8000-000000000001', ME, CREATOR, 'fan', 499);
  ins.run('aaaaaaaa-0000-4000-8000-000000000002', OTHER, CREATOR, 'supporter', 999);
  ins.run('aaaaaaaa-0000-4000-8000-000000000003', OTHER, ME, 'fan', 499);
  db.close();
}

test('BYPASS: cannot list another user\'s subscriptions', async function() {
  seed();
  var res = await h.call(api.base, 'GET', '/subscriptions?user_id=' + OTHER, { user: ME });
  assert.strictEqual(res.status, 403);
});

test('BYPASS: asking about another creator only returns my own subscription to them', async function() {
  seed();
  var res = await h.call(api.base, 'GET', '/subscriptions?creator_id=' + CREATOR, { user: ME });
  assert.strictEqual(res.status, 200);
  var rows = await res.json();
  assert.deepStrictEqual(rows.map(function(r) { return r.user_id; }), [ME]);
});

test('a creator can list their own subscribers', async function() {
  seed();
  var res = await h.call(api.base, 'GET', '/subscriptions?creator_id=' + ME, { user: ME });
  assert.strictEqual(res.status, 200);
  var rows = await res.json();
  assert.deepStrictEqual(rows.map(function(r) { return r.user_id; }), [OTHER]);
});

test('a user can list their own subscriptions', async function() {
  seed();
  var res = await h.call(api.base, 'GET', '/subscriptions?user_id=' + ME, { user: ME });
  assert.strictEqual(res.status, 200);
  var rows = await res.json();
  assert.deepStrictEqual(rows.map(function(r) { return r.creator_id; }), [CREATOR]);
});
