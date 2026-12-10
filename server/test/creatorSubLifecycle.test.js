'use strict';
// A fan's subscription to a creator follows Stripe: access stays through a
// failed renewal Stripe is still retrying, and ends when the subscription is
// cancelled, unpaid or deleted.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');

var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csublife-'));
process.env.LOG_DIR = dir;
process.env.DB_PATH = path.join(dir, 'seewhy.db');
process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'x'.repeat(24);
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_csub';

var Stripe = require('stripe');
var stripeModule = require('../stripe');
var moderation = require('../moderation');

var n = 0;
function send(type, object) {
  var payload = JSON.stringify({ id: 'evt_c' + (++n), object: 'event', type: type, data: { object: object } });
  var header = Stripe.webhooks.generateTestHeaderString({ payload: payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return stripeModule.handleStripeWebhook(Buffer.from(payload), header);
}
function subscribe(fan, creator, subId) {
  return send('checkout.session.completed', {
    id: 'cs_' + subId, subscription: subId,
    metadata: { type: 'creator_subscription', subscriberId: fan, creatorId: creator, tier: 'fan', amountCents: '499' }
  });
}

test('status map: who keeps access', function() {
  assert.equal(moderation.subscriptionStatusFor('active'), 'active');
  assert.equal(moderation.subscriptionStatusFor('trialing'), 'active');
  assert.equal(moderation.subscriptionStatusFor('past_due'), 'active', 'grace while Stripe retries');
  assert.equal(moderation.subscriptionStatusFor('canceled'), 'cancelled');
  assert.equal(moderation.subscriptionStatusFor('unpaid'), 'ended');
  assert.equal(moderation.subscriptionStatusFor('incomplete_expired'), 'ended');
  assert.equal(moderation.subscriptionStatusFor('paused'), 'ended');
  assert.equal(moderation.subscriptionStatusFor('incomplete'), null);
  assert.equal(moderation.subscriptionStatusFor('active', true), 'cancelled');
});

test('subscribe → failed renewal (still in) → cancelled at period end (still in) → deleted (out)', async function() {
  await subscribe('fan1', 'creatorA', 'sub_life1');
  assert.ok(moderation.isSubscribed('fan1', 'creatorA'));

  await send('customer.subscription.updated', { id: 'sub_life1', status: 'past_due', current_period_end: 2000000000 });
  assert.ok(moderation.isSubscribed('fan1', 'creatorA'), 'past_due keeps access');

  await send('customer.subscription.updated', { id: 'sub_life1', status: 'active', cancel_at_period_end: true });
  assert.ok(moderation.isSubscribed('fan1', 'creatorA'), 'cancelling at period end keeps access until then');

  await send('customer.subscription.deleted', { id: 'sub_life1', status: 'canceled' });
  assert.ok(!moderation.isSubscribed('fan1', 'creatorA'), 'ended');
  assert.ok(!moderation.getSubscribers('creatorA').some(function(s) { return s.subscriber_id === 'fan1'; }), 'off the creator\'s list');
});

test('unpaid ends access; only that subscription changes', async function() {
  await subscribe('fan2', 'creatorB', 'sub_unpaid');
  await subscribe('fan3', 'creatorB', 'sub_other');
  await send('customer.subscription.updated', { id: 'sub_unpaid', status: 'unpaid' });
  assert.ok(!moderation.isSubscribed('fan2', 'creatorB'));
  assert.ok(moderation.isSubscribed('fan3', 'creatorB'), 'other fans untouched');
});
