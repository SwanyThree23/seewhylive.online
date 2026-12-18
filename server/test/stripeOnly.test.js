'use strict';
// Every payment goes through Stripe (90% creator / 10% platform). Off-platform
// handles (Cash App, PayPal, Venmo, Zelle, Chime) are retired, and paid entry
// is unlocked only by a succeeded Stripe PaymentIntent.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var h = require('./helpers');

var ME = '11111111-1111-4111-8111-111111111111';
var INDEX = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

var api;
test.before(async function() {
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.invalid';
  var express = require('express');
  var router = express.Router();
  router.use('/creator/direct-pay', require('../routes/directPay'));
  api = await h.startApi(router);
});
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });

test('saving off-platform pay handles is refused (410)', async function() {
  var res = await h.call(api.base, 'POST', '/creator/direct-pay', { user: ME, body: { handles: { cashapp: '$someone' } } });
  assert.strictEqual(res.status, 410);
  assert.match((await res.json()).error, /Stripe/);
});

test('saving handles still needs sign-in', async function() {
  var res = await h.call(api.base, 'POST', '/creator/direct-pay', { body: { handles: { paypal: 'x' } } });
  assert.strictEqual(res.status, 401);
});

test('PPV join gate reads viewer_id and fails closed', function() {
  assert.ok(!/FROM ppv_unlocks WHERE room_id = \? AND user_id = \?/.test(INDEX), 'ppv_unlocks has no user_id column');
  var fn = INDEX.slice(INDEX.indexOf('function _ppvUnlocked('), INDEX.indexOf('function _ppvUnlocked(') + 500);
  assert.match(fn, /viewer_id = \? AND status = 'succeeded'/);
  assert.match(fn, /catch \(e\) \{[\s\S]*return false;/, 'a failed check must not let the viewer in');
  var gate = INDEX.slice(INDEX.indexOf('// PPV paywall gate'), INDEX.indexOf('// PPV paywall gate') + 2200);
  assert.match(gate, /if \(!_ppvUnlocked\(roomId, _pwUserId\)\)/);
  assert.match(gate, /ppv: true/);
});

test('paid entry can only be switched on with Stripe connected and >= 50c', function() {
  var h2 = INDEX.slice(INDEX.indexOf("socket.on('room-paywall',"), INDEX.indexOf("socket.on('room-paywall',") + 1200);
  assert.match(h2, /amountCents < 50/);
  assert.match(h2, /!_hostStripeAccount\(roomId\)/);
  assert.match(h2, /room-paywall-error/);
});

test('PPV intent is a Stripe Connect PaymentIntent with the 10% application fee', function() {
  var ep = INDEX.slice(INDEX.indexOf("app.post('/api/rooms/:roomId/ppv-intent'"), INDEX.indexOf("app.post('/api/rooms/:roomId/ppv-intent'") + 1500);
  assert.match(ep, /stripeModule\.createPPVPaymentIntent\(roomId, viewerId, pw\.amountCents \/ 100, acct, \{ shareEmail: !!\(req\.body && req\.body\.shareEmail === true\) \}\)/);
  var stripeSrc = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  var fn = stripeSrc.slice(stripeSrc.indexOf('async function createPPVPaymentIntent'), stripeSrc.indexOf('async function verifyPPVPayment'));
  assert.match(fn, /Math\.round\(priceUsd \* 100\)/, 'no float truncation (0.29 * 100 = 28.999…)');
  assert.match(fn, /application_fee_amount: platformCents/);
  assert.match(fn, /destination: creatorStripeAccountId/);
});

test('no client code links to off-platform payment apps', function() {
  var root = path.join(__dirname, '..', '..');
  var bad = /paypal\.me\/|cash\.app\/|venmo\.com\/|zellepay\.com|chime\.com\//;
  var hits = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach(function(e) {
      var p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'dist') walk(p); return; }
      if (/\.(jsx?|tsx?)$/.test(e.name) && bad.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(root, p));
    });
  })(path.join(root, 'frontend', 'src'));
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach(function(e) {
      var p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); return; }
      if (/\.(jsx?|tsx?)$/.test(e.name) && bad.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(root, p));
    });
  })(path.join(root, 'src'));
  assert.deepStrictEqual(hits, []);
});

test('claiming "guest" only skips paid entry for someone the host put on stage', function() {
  var gate = INDEX.slice(INDEX.indexOf('var _pwStaged = '), INDEX.indexOf('var _pwStaged = ') + 700);
  assert.match(gate, /stageQueue\.isOnStage\(_pwRoom, guestId\)/);
  assert.match(gate, /stageApproved\.has\(guestId\)/);
  assert.match(gate, /reconnecting\.has\(guestId\)/);
  assert.match(gate, /role !== 'host' && role !== 'cohost' && !_pwStaged && roomPaywallMap\.has\(roomId\)/);
});
