'use strict';
const test = require('node:test');
const assert = require('node:assert');
const shop = require('../lib/liveShop');

const hoodie = { id: 'l1', title: 'Tour Hoodie', merchant: 'My store', priceText: '$45', imageUrl: 'https://x.example/h.jpg', url: 'https://secret-affiliate.example/?tag=me' };
const cap = { id: 'l2', title: 'Cap', priceText: '$20', imageUrl: 'javascript:alert(1)' };

test('spotlight a product; the card never carries the raw affiliate link', () => {
  shop.forget('r1');
  assert.strictEqual(shop.spotlight('r1', null).ok, false);
  assert.match(shop.spotlight('r1', hoodie, 'no spaces!').error, /chat word/);
  assert.ok(shop.spotlight('r1', hoodie, '#hoodie', 1000).ok);
  const v = shop.view('r1', 1000);
  assert.strictEqual(v.now.keyword, 'HOODIE');
  assert.strictEqual(v.now.product.buyUrl, '/api/content-links/l1/go');
  assert.ok(!JSON.stringify(v).includes('secret-affiliate'), 'the real link stays on the server');
  shop.spotlight('r1', cap, '', 2000);
  assert.strictEqual(shop.view('r1').now.keyword, 'LINK', 'default word');
  assert.strictEqual(shop.view('r1').now.product.imageUrl, '', 'only https pictures');
  shop.spotlight('r1', hoodie, 'hoodie', 3000);
  assert.deepStrictEqual(shop.view('r1').shown.map((s) => s.id), ['l1', 'l2'], 'shown so far: newest first, no repeats');
  shop.clearSpotlight('r1');
  assert.strictEqual(shop.view('r1').now, null);
  assert.strictEqual(shop.view('r1').shown.length, 2, 'recap stays after the spotlight ends');
});

test('typing the word gets the card privately, counted once per person, 20 s cooldown', () => {
  shop.forget('r2');
  assert.strictEqual(shop.ask('r2', 'LINK', 'u1'), null, 'nothing shown yet');
  shop.spotlight('r2', hoodie, 'hoodie', 0);
  assert.strictEqual(shop.ask('r2', 'love this hoodie', 'u1', 1000), null, 'only the word on its own');
  assert.strictEqual(shop.ask('r2', ' hoodie! ', 'u1', 1000).product.id, 'l1');
  assert.deepStrictEqual(shop.ask('r2', 'HOODIE', 'u1', 5000), { already: true });
  assert.strictEqual(shop.ask('r2', '#Hoodie', 'u2', 5000).product.id, 'l1');
  assert.strictEqual(shop.ask('r2', 'hoodie', 'u1', 30000).product.id, 'l1', 'again after the cooldown');
  assert.strictEqual(shop.view('r2').now.asks, 2, 'two people asked');
  assert.strictEqual(shop.ask('r2', 'hoodie', null, 30000), null, 'signed-in only');
});

test('live-only offer with a countdown that ends by itself', () => {
  shop.forget('r3');
  assert.match(shop.setOffer('r3', { text: '', minutes: 10 }).error, /offer/);
  assert.match(shop.setOffer('r3', { text: '20% off', code: 'bad code', minutes: 10 }).error, /code/);
  assert.match(shop.setOffer('r3', { text: '20% off', minutes: 0 }).error, /long/);
  assert.ok(shop.setOffer('r3', { text: '20% off while we\u2019re live', code: 'live20', minutes: 15 }, 0).ok);
  assert.deepStrictEqual(shop.view('r3', 60000).offer, { text: '20% off while we\u2019re live', code: 'LIVE20', endsAt: 900000 });
  assert.strictEqual(shop.view('r3', 900000).offer, null, 'gone when the time is up');
  shop.setOffer('r3', { text: 'Free shipping', minutes: 5 }, 0);
  shop.clearOffer('r3');
  assert.strictEqual(shop.view('r3', 1).offer, null);
});
