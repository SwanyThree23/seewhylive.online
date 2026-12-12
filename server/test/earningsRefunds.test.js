'use strict';
// Refunds and lost disputes take the money back off a creator's earnings,
// once, in proportion, and only for the payment Stripe names.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refund-'));
const prev = process.env.DB_PATH; process.env.DB_PATH = path.join(dir, 'seewhy.db');
delete require.cache[require.resolve('../analytics')];
const a = require('../analytics');
process.env.DB_PATH = prev;
const total = (c) => a.getCreatorAnalytics(c, 'month').creatorCents;

test('partial then full refund of a live-room payment, replays ignored', () => {
  a.recordEarning('c1', 'r1', 'gift', 1000, 'Rose from Finn', 'gift-1');
  a.linkPayment('pi_gift', 'gift-1');
  assert.strictEqual(total('c1'), 900);
  assert.strictEqual(a.reverseEarning(['pi_gift'], 250, 1000, 'refund'), 250);
  assert.strictEqual(a.reverseEarning(['pi_gift'], 250, 1000, 'refund'), 0, 'same refund event twice');
  assert.strictEqual(total('c1'), 675);
  assert.strictEqual(a.reverseEarning(['pi_gift'], 1000, 1000, 'refund'), 750);
  assert.strictEqual(a.reverseEarning(['pi_gift'], null, null, 'chargeback'), 0, 'nothing left to take back');
  assert.strictEqual(total('c1'), 0);
  assert.strictEqual(a.getCreatorAnalytics('c1', 'month').byType.gift, 0);
});

test('lost dispute on paid entry, and a first subscription payment found through its invoice', () => {
  a.recordEarning('c2', 'r2', 'paywall', 300, 'Paid entry', 'ppv:pi_ppv');
  assert.strictEqual(a.reverseEarning(['pi_ppv'], null, null, 'chargeback'), 300);
  a.recordEarning('c2', null, 'subscription', 999, 'supporter', 'cs:cs_1');
  a.linkPayment('in_1', 'cs:cs_1');
  a.linkPayment('pi_sub', 'in_1');
  assert.strictEqual(a.reverseEarning(['pi_sub'], null, null, 'chargeback'), 999);
  assert.strictEqual(total('c2'), 0);
});

test('an unknown payment changes nothing', () => {
  a.recordEarning('c3', 'r3', 'super_chat', 500, 'sc', 'sc-3');
  assert.strictEqual(a.reverseEarning(['pi_other', 'in_other'], 500, 500, 'refund'), 0);
  assert.strictEqual(total('c3'), 450);
});

test('the webhook and live-room payments are wired to the ledger', () => {
  const stripe = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  assert.match(stripe, /reverseEarning\(\[_rvPi, _rvInv\][^)]*\), _rv\.amount_refunded, _rv\.amount, 'refund'\)/);
  assert.match(stripe, /status === 'lost'\)\)/);
  assert.match(stripe, /linkPayment\(session\.invoice, 'cs:' \+ session\.id\)/);
  assert.match(stripe, /linkPayment\(_invPi, inv\.id\)/);
  const index = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(index, /analytics\.linkPayment\(piId, record\.earning\.sourceId\)/);
});
