'use strict';
// Stripe can deliver one event more than once: each is handled once. FUEL
// refunds take back what was refunded (in proportion), once.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whidem-'));
process.env.LOG_DIR = dir;
process.env.DB_PATH = path.join(dir, 'seewhy.db');
process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'x'.repeat(24);
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_idempotency';

var Stripe = require('stripe');
var stripeModule = require('../stripe');
var Database = require('better-sqlite3');

function sendEvent(id, type, object) {
  var payload = JSON.stringify({ id: id, object: 'event', type: type, data: { object: object } });
  var header = Stripe.webhooks.generateTestHeaderString({ payload: payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return stripeModule.handleStripeWebhook(Buffer.from(payload), header);
}
var n = 0;
function send(type, object) { return sendEvent('evt_t' + (++n), type, object); }

var db;
test.before(async function() {
  await send('customer.created', { id: 'cus_x' }); // opens the module's DB
  db = new Database(process.env.DB_PATH);
  // FUEL tables as index.js creates them.
  db.exec('CREATE TABLE IF NOT EXISTS fuel_balances (user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS fuel_transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, type TEXT NOT NULL, ref_id TEXT, created_at INTEGER NOT NULL)');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_fuel_tx_ref ON fuel_transactions(type, ref_id) WHERE ref_id IS NOT NULL');
});

function buyFuel(user, pi, amount) {
  db.prepare('INSERT INTO fuel_balances (user_id, balance, updated_at) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET balance = balance + excluded.balance').run(user, amount);
  db.prepare("INSERT INTO fuel_transactions (id, user_id, amount, type, ref_id, created_at) VALUES (?, ?, ?, 'purchase', ?, 1)").run('p_' + pi, user, amount, pi);
}
function balance(user) { return db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(user).balance; }

test('a repeated delivery of the same event is handled once', async function() {
  buyFuel('dup', 'pi_dup', 1000);
  var ch = { id: 'ch_dup', payment_intent: 'pi_dup', refunded: true, amount: 1000, amount_refunded: 1000 };
  var first = await sendEvent('evt_same', 'charge.refunded', ch);
  var again = await sendEvent('evt_same', 'charge.refunded', ch);
  assert.equal(first.duplicate, undefined);
  assert.equal(again.duplicate, true);
  assert.equal(balance('dup'), 0);
});

test('a full refund takes back all the FUEL it bought, once', async function() {
  buyFuel('full', 'pi_full', 500);
  buyFuel('full', 'pi_other', 300); // another purchase is untouched
  var ch = { id: 'ch_full', payment_intent: 'pi_full', refunded: true, amount: 999, amount_refunded: 999 };
  await send('charge.refunded', ch);
  assert.equal(balance('full'), 300);
  await send('charge.refunded', ch); // a second event for the same refund state
  assert.equal(balance('full'), 300, 'not taken twice');
});

test('a partial refund takes back its share; a later refund only the rest', async function() {
  buyFuel('part', 'pi_part', 1000);
  await send('charge.refunded', { id: 'ch_p', payment_intent: 'pi_part', refunded: false, amount: 2000, amount_refunded: 500 });
  assert.equal(balance('part'), 750, '25% refunded → 250 FUEL back');
  await send('charge.refunded', { id: 'ch_p', payment_intent: 'pi_part', refunded: true, amount: 2000, amount_refunded: 2000 });
  assert.equal(balance('part'), 0, 'the remaining 750');
  var row = db.prepare("SELECT amount FROM fuel_transactions WHERE type = 'refund' AND ref_id = 'pi_part'").get();
  assert.equal(row.amount, -1000, 'one ledger row with the running total');
});

test('handlers (subscriptions, tips…) run once per event, not per delivery', async function() {
  var runs = 0;
  stripeModule.registerEventHandler(function(evt) {
    if (evt.type === 'invoice.paid' && evt.data.object.id === 'in_once') runs++;
  });
  await sendEvent('evt_inv_once', 'invoice.paid', { id: 'in_once' });
  var again = await sendEvent('evt_inv_once', 'invoice.paid', { id: 'in_once' });
  assert.equal(again.duplicate, true);
  assert.equal(runs, 1);
  // A different event for the same invoice still runs.
  await sendEvent('evt_inv_twice', 'invoice.paid', { id: 'in_once' });
  assert.equal(runs, 2);
});
