'use strict';
var test = require('node:test');
var assert = require('node:assert');
var s = require('../lib/setupStatus');

var full = {
  DEPLOY_TOKEN: 'a'.repeat(64), STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: 'whsec_x',
  TURN_URL: 'turn:turn.example.com:3478', TURN_SECRET: 'sec', RESEND_API_KEY: 're_x', OPENROUTER_API_KEY: 'or_x',
  DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: '2', DISCORD_BOT_TOKEN: '3'
};
function byId(r) { var m = {}; r.items.forEach(function(i) { m[i.id] = i; }); return m; }

test('all set: ready, every item ok, no hints', function() {
  var r = s.status(full, { pgUp: true, nodeVersion: 'v22.3.0' });
  assert.strictEqual(r.ready, true);
  r.items.forEach(function(i) { assert.strictEqual(i.ok, true, i.id); assert.strictEqual(i.hint, null); });
});

test('never returns a value', function() {
  var json = JSON.stringify(s.status(full, { pgUp: true, nodeVersion: 'v22.3.0' }));
  ['a'.repeat(64), 'sk_test_abc', 'whsec_x', 'sec', 're_x', 'or_x'].forEach(function(v) { assert.ok(json.indexOf('"' + v) === -1 && json.indexOf(v + '"') === -1, v); });
});

test('missing database, old node, short deploy token: not ready, with hints', function() {
  var r = s.status(Object.assign({}, full, { DEPLOY_TOKEN: 'short' }), { pgUp: false, nodeVersion: 'v20.11.0' });
  var m = byId(r);
  assert.strictEqual(r.ready, false);
  assert.strictEqual(m.postgres.ok, false); assert.match(m.postgres.hint, /SUPABASE_DB_URL/);
  assert.strictEqual(m.node.ok, false);
  assert.strictEqual(m.deploy.ok, false);
});

test('recommended items do not block ready', function() {
  var env = Object.assign({}, full); delete env.TURN_SECRET; delete env.RESEND_API_KEY;
  var r = s.status(env, { pgUp: true, nodeVersion: 'v22.0.0' });
  assert.strictEqual(r.ready, true);
  assert.strictEqual(byId(r).turn.ok, false);
});

test('stripe mode from prefix only', function() {
  assert.strictEqual(s.stripeMode('sk_live_zzz'), 'live');
  assert.strictEqual(s.stripeMode('rk_test_zzz'), 'test');
  assert.strictEqual(s.stripeMode('nope'), 'unknown');
  assert.strictEqual(s.stripeMode(''), null);
  assert.match(byId(s.status(Object.assign({}, full, { STRIPE_SECRET_KEY: 'sk_live_q' }), {})) ['stripe-key'].label, /live mode/);
});

test('TURN needs a turn: URL', function() {
  assert.strictEqual(byId(s.status(Object.assign({}, full, { TURN_URL: 'http://x' }), {})).turn.ok, false);
  assert.strictEqual(byId(s.status(Object.assign({}, full, { TURN_URL: '', TURNS_URL: 'turns:x:443' }), {})).turn.ok, true);
});

test('stripe events: counted by type, junk ignored, capped', function() {
  s._reset();
  s.noteStripeEvent('checkout.session.completed');
  s.noteStripeEvent('checkout.session.completed');
  s.noteStripeEvent('bad type!');
  var r = s.status(full, {});
  assert.strictEqual(r.stripeEvents.checkoutCompleted, true);
  assert.strictEqual(r.stripeEvents.events.length, 1);
  assert.strictEqual(r.stripeEvents.events[0].count, 2);
  for (var i = 0; i < 80; i++) s.noteStripeEvent('t.e' + i);
  assert.ok(s.status(full, {}).stripeEvents.events.length <= 50);
  s._reset();
  assert.strictEqual(s.status(full, {}).stripeEvents.checkoutCompleted, false);
});
