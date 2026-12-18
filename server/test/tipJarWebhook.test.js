'use strict';
// A paid tip jar checkout is recorded once as the creator's earning and
// announced once, however many times Stripe delivers the event.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tipjarwh-'));
process.env.LOG_DIR = dir;
process.env.DB_PATH = path.join(dir, 'seewhy.db');
process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'x'.repeat(24);
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_tipjar';

var Stripe = require('stripe');
var stripeModule = require('../stripe');
require('../analytics');
var db = new (require('better-sqlite3'))(process.env.DB_PATH);
var n = 0;
function send(object) {
  var payload = JSON.stringify({ id: 'evt_tj' + (++n), object: 'event', type: 'checkout.session.completed', data: { object: object } });
  var header = Stripe.webhooks.generateTestHeaderString({ payload: payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return stripeModule.handleStripeWebhook(Buffer.from(payload), header);
}
var heard = [];
stripeModule.onTipJarTip(function (t) { heard.push(t); });
var meta = { type: 'tipjar', creatorId: 'creator-tj', tenantId: 't1', senderName: 'Ana', message: 'gg', creatorCents: '900', platformCents: '100' };

test('paid tip: one earning, one announcement, even when redelivered', async function () {
  var s = { id: 'cs_test_tipjar1', amount_total: 1000, payment_status: 'paid', payment_intent: 'pi_tj1', metadata: meta };
  await send(s);
  await send(s);
  var rows = db.prepare("SELECT * FROM creator_earnings WHERE creator_id = 'creator-tj'").all();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].amount_cents, 1000);
  assert.strictEqual(rows[0].creator_cents, 900);
  assert.strictEqual(rows[0].payment_type, 'tip');
  assert.strictEqual(heard.length, 1);
  assert.deepStrictEqual([heard[0].creatorId, heard[0].tenantId, heard[0].senderName, heard[0].amountCents, heard[0].creatorCents], ['creator-tj', 't1', 'Ana', 1000, 900]);
});

test('unpaid (delayed payment method) is not recorded', async function () {
  await send({ id: 'cs_test_tipjar2', amount_total: 500, payment_status: 'unpaid', metadata: meta });
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM creator_earnings WHERE source_id = 'cs:cs_test_tipjar2'").get().c, 0);
  assert.strictEqual(heard.length, 1);
});
