'use strict';
// Fan subscriptions from a live room go through Stripe Checkout; the room is
// told by the webhook, never by an unpaid socket event.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const index = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
const routes = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');

test('the subscribe socket event announces nothing', () => {
  const i = index.indexOf("socket.on('subscribe', function(data, ack) {");
  assert.ok(i > 0);
  const body = index.slice(i, index.indexOf('\n  });', i));
  assert.doesNotMatch(body, /new-subscription|_overlayAlert|awardPoints|triggerTip/);
  assert.match(body, /checkout_required/);
});

test('paid subscriptions are announced from the webhook hook', () => {
  assert.match(index, /stripeModule\.onCreatorSubscription\(_announceCreatorSubscription\)/);
  const stripe = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  const i = stripe.indexOf("sessionType === 'creator_subscription'");
  const block = stripe.slice(i, stripe.indexOf('} else {', i));
  assert.ok(block.indexOf('moderation.addSubscription') < block.indexOf('_creatorSubHooks.forEach'), 'after the subscription is stored');
});

test('checkout return paths stay on this site', () => {
  const src = routes.slice(routes.indexOf('function _subReturnPath'), routes.indexOf('\n}\n', routes.indexOf('function _subReturnPath')) + 2);
  const back = new Function(src + '\nreturn _subReturnPath;')();
  assert.strictEqual(back('/room/abc?x=1'), '/room/abc?x=1');
  assert.strictEqual(back(''), '/');
  assert.strictEqual(back('//evil.example/x'), '/');
  assert.strictEqual(back('https://evil.example'), '/');
  assert.strictEqual(back('/\\evil.example'), '/');
  assert.strictEqual(back('/a"><script>'), '/');
  assert.strictEqual(back('/' + 'a'.repeat(250)), '/');
});

test('a room checkout subscribes to the room host', () => {
  assert.match(routes, /creatorId = String\(req\.app\.locals\.liveRoomHost\(subRoomId\) \|\| ''\)/);
  assert.match(routes, /roomId: subRoomId,/);
});

test('frontend helper: prices, return path, result', async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'subscribeCheckout.js')).href);
  const tiers = Object.fromEntries(m.SUBSCRIBE_TIERS.map((t) => [t.id, t.cents]));
  const def = routes.slice(routes.indexOf('var _DEFAULT_SUBSCRIBER_TIERS'), routes.indexOf('];', routes.indexOf('var _DEFAULT_SUBSCRIBER_TIERS')));
  for (const [id, cents] of Object.entries(tiers)) assert.match(def, new RegExp("tier: '" + id + "',\\s+amountCents: " + cents + ','), id + ' matches the server price');
  assert.strictEqual(m.priceLabel(499), '$4.99');
  assert.strictEqual(m.priceLabel(2000), '$20');
  assert.strictEqual(m.returnPathFrom({ pathname: '/room/r', search: '?sub=success&tier=fan&x=1' }), '/room/r?x=1');
  assert.deepStrictEqual(m.checkoutResult('?sub=success&tier=supporter'), { ok: true, tier: 'supporter' });
  assert.deepStrictEqual(m.checkoutResult('?sub=cancel'), { ok: false });
  assert.strictEqual(m.checkoutResult('?x=1'), null);
});
