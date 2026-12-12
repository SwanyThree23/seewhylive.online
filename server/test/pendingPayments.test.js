'use strict';
// Paid live-room items are saved while Stripe confirms them, so a payment that
// succeeds after a restart (or after the live callback expired) is still
// recorded, and every payment is recorded once.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const pp = require('../lib/pendingPayments');

test('the live callback claims once; the webhook fallback then finds nothing', () => {
  const s = pp.create({ db: new Database(':memory:') });
  s.save('pi_1', 'gift', { table: 'gifts', row: { id: 'g1' } });
  assert.strictEqual(s.claimLive('pi_1'), true);
  assert.strictEqual(s.claimLive('pi_1'), false);
  assert.strictEqual(s.claimSaved('pi_1'), null);
});

test('after a restart the webhook fallback claims the saved record once', () => {
  const db = new Database(':memory:');
  pp.create({ db }).save('pi_2', 'merch', { table: 'gifts', row: { id: 'm1' }, stockLines: [{ id: 'i', qty: 1 }] });
  const fresh = pp.create({ db }); // a new process on the same database
  const rec = fresh.claimSaved('pi_2');
  assert.strictEqual(rec.kind, 'merch');
  assert.strictEqual(rec.row.id, 'm1');
  assert.strictEqual(fresh.claimSaved('pi_2'), null);
  assert.strictEqual(fresh.claimLive('pi_2'), false);
});

test('a payment that could not be saved still commits live', () => {
  const s = pp.create({ db: new Database(':memory:') });
  assert.strictEqual(s.claimLive('pi_never_saved'), true);
});

test('old records are pruned', () => {
  const s = pp.create({ db: new Database(':memory:') });
  s.save('pi_3', 'gift', {});
  assert.strictEqual(s.prune(Date.now() + 15 * 24 * 3600 * 1000), 1);
});

test('all four paid items go through _payLater, and the webhook has the fallback', () => {
  const idx = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const stripe = fs.readFileSync(path.join(__dirname, '../stripe.js'), 'utf8');
  for (const c of ['_commitGift', '_commitMerchOrder', '_commitSuperChat', '_commitTtsSuperChat']) {
    assert.doesNotMatch(idx, new RegExp('registerPaymentCallback\\(piResult\\.paymentIntentId, ' + c + '\\)'), c);
    assert.match(idx, new RegExp('\\}, ' + c + '\\);'), c);
  }
  assert.match(idx, /stripeModule\.onUnclaimedPayment\(/);
  assert.match(stripe, /_unclaimedHooks\.forEach/);
});
