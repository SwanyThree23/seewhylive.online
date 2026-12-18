'use strict';
// Paid entry (PPV) → one ticket.purchased announcement, with no payment or
// contact details in it.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketev-'));
process.env.LOG_DIR = dir;
process.env.DB_PATH = path.join(dir, 'seewhy.db');
process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'x'.repeat(24);
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_ticket';

var Stripe = require('stripe');
var stripeModule = require('../stripe');
require('../analytics');
var ticketEvent = require('../lib/ticketEvent');
var db = new (require('better-sqlite3'))(process.env.DB_PATH);
var n = 0;
function send(type, object) {
  var payload = JSON.stringify({ id: 'evt_tk' + (++n), object: 'event', type: type, data: { object: object } });
  var header = Stripe.webhooks.generateTestHeaderString({ payload: payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return stripeModule.handleStripeWebhook(Buffer.from(payload), header);
}
var heard = [];
stripeModule.onPaidEntry(function (t) { heard.push(t); });

test('a paid entry is announced once, even when Stripe redelivers', async function () {
  db.exec('CREATE TABLE IF NOT EXISTS rooms (room_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER, ended_at INTEGER)');
  db.exec("CREATE TABLE IF NOT EXISTS ppv_unlocks (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, viewer_id TEXT NOT NULL, payment_intent_id TEXT NOT NULL UNIQUE, amount_cents INTEGER NOT NULL, creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, completed_at INTEGER, token_issued INTEGER NOT NULL DEFAULT 0)");
  db.prepare('INSERT OR IGNORE INTO rooms (room_id, host_id, created_at) VALUES (?, ?, ?)').run('room-tk', 'host-tk', 1);
  db.prepare("INSERT INTO ppv_unlocks (id, room_id, viewer_id, payment_intent_id, amount_cents, creator_cents, platform_cents, status, created_at) VALUES ('u1','room-tk','fan-tk','pi_ticket1',1500,1350,150,'pending',1)").run();
  var pi = { id: 'pi_ticket1', object: 'payment_intent', amount: 1500, metadata: { roomId: 'room-tk', viewerId: 'fan-tk' } };
  await send('payment_intent.succeeded', pi);
  await send('payment_intent.succeeded', pi);
  assert.strictEqual(heard.length, 1);
  assert.deepStrictEqual(heard[0], { hostId: 'host-tk', roomId: 'room-tk', viewerId: 'fan-tk', amountCents: 1500, paymentIntentId: 'pi_ticket1', shareEmail: false });
});

test('payload: stable ticket id, no payment id, split adds up', function () {
  var p = ticketEvent.payload({ roomId: 'r1', roomTitle: 'Finals\u0000 night', buyerId: 'fan', buyerName: '', amountCents: 1500, creatorCents: 1350, paymentIntentId: 'pi_ticket1', now: 2000 });
  assert.strictEqual(p.ticketId.length, 24);
  assert.strictEqual(p.ticketId, ticketEvent.payload({ paymentIntentId: 'pi_ticket1' }).ticketId);
  assert.notStrictEqual(p.ticketId, ticketEvent.payload({ paymentIntentId: 'pi_ticket2' }).ticketId);
  assert.ok(JSON.stringify(p).indexOf('pi_') < 0);
  assert.deepStrictEqual([p.kind, p.roomTitle, p.buyerName, p.amountCents, p.creatorCents, p.platformCents, p.ts], ['paid_entry', 'Finals  night', 'Viewer', 1500, 1350, 150, 2]);
  assert.ok(!('email' in p));
});

test('the buyer opted in to sharing their email: the hook says so', async function () {
  require('../stripe');
  db.prepare("INSERT INTO ppv_unlocks (id, room_id, viewer_id, payment_intent_id, amount_cents, creator_cents, platform_cents, status, created_at, share_email) VALUES ('u2','room-tk','fan-2','pi_ticket2',1500,1350,150,'pending',1,1)").run();
  await send('payment_intent.succeeded', { id: 'pi_ticket2', object: 'payment_intent', amount: 1500, metadata: {} });
  assert.strictEqual(heard.length, 2);
  assert.strictEqual(heard[1].shareEmail, true);
  assert.strictEqual(heard[1].viewerId, 'fan-2');
});

test('payload email: only a valid address, lowercased, and only when given', function () {
  assert.strictEqual(ticketEvent.payload({ paymentIntentId: 'x', buyerEmail: ' Fan@Example.COM ' }).buyerEmail, 'fan@example.com');
  assert.ok(!('buyerEmail' in ticketEvent.payload({ paymentIntentId: 'x', buyerEmail: null })));
  assert.ok(!('buyerEmail' in ticketEvent.payload({ paymentIntentId: 'x', buyerEmail: 'not an email' })));
  assert.ok(!('buyerEmail' in ticketEvent.payload({ paymentIntentId: 'x', buyerEmail: '<a>@x.com' })));
});
