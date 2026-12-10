'use strict';
// Paid entry follows the money: a full refund or an open dispute takes the
// unlock away; a won dispute gives it back; a partial refund leaves it.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppvrefund-'));
process.env.LOG_DIR = dir;
process.env.DB_PATH = path.join(dir, 'seewhy.db');
process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'x'.repeat(24);
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_ppv_refund';

var Stripe = require('stripe');
var stripeModule = require('../stripe');
var Database = require('better-sqlite3');

function send(type, object) {
  var payload = JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), object: 'event', type: type, data: { object: object } });
  var header = Stripe.webhooks.generateTestHeaderString({ payload: payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return stripeModule.handleStripeWebhook(Buffer.from(payload), header);
}

var db;
function unlock(pi, status) {
  db.prepare('INSERT INTO ppv_unlocks (id, room_id, viewer_id, payment_intent_id, amount_cents, creator_cents, platform_cents, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run('u_' + pi, 'room1', 'viewer1', pi, 1500, 1350, 150, status || 'succeeded', 1);
}
function status(pi) { return db.prepare('SELECT status FROM ppv_unlocks WHERE payment_intent_id = ?').get(pi).status; }

test.before(async function () {
  // Opening the module's DB creates the table; a harmless event does that.
  await send('customer.created', { id: 'cus_x' });
  db = new Database(process.env.DB_PATH);
});

test('a full refund takes paid entry away', async function () {
  unlock('pi_fullRefund01');
  await send('charge.refunded', { id: 'ch_1', payment_intent: 'pi_fullRefund01', refunded: true, amount: 1500, amount_refunded: 1500 });
  assert.strictEqual(status('pi_fullRefund01'), 'refunded');
});

test('a partial refund leaves it', async function () {
  unlock('pi_partRefund01');
  await send('charge.refunded', { id: 'ch_2', payment_intent: 'pi_partRefund01', refunded: false, amount: 1500, amount_refunded: 500 });
  assert.strictEqual(status('pi_partRefund01'), 'succeeded');
});

test('a dispute suspends it; won restores it, lost ends it', async function () {
  unlock('pi_disputeWon01');
  unlock('pi_disputeLost1');
  await send('charge.dispute.created', { id: 'dp_1', payment_intent: 'pi_disputeWon01', status: 'needs_response' });
  await send('charge.dispute.created', { id: 'dp_2', payment_intent: 'pi_disputeLost1', status: 'needs_response' });
  assert.strictEqual(status('pi_disputeWon01'), 'disputed');
  await send('charge.dispute.closed', { id: 'dp_1', payment_intent: 'pi_disputeWon01', status: 'won' });
  await send('charge.dispute.closed', { id: 'dp_2', payment_intent: 'pi_disputeLost1', status: 'lost' });
  assert.strictEqual(status('pi_disputeWon01'), 'succeeded');
  assert.strictEqual(status('pi_disputeLost1'), 'charged_back');
});

test('a won dispute does not unlock something that was refunded', async function () {
  unlock('pi_refundedOnce', 'refunded');
  await send('charge.dispute.closed', { id: 'dp_3', payment_intent: 'pi_refundedOnce', status: 'won' });
  assert.strictEqual(status('pi_refundedOnce'), 'refunded');
});
