'use strict';
// Merch orders are priced from the creator's catalog, not from the buyer's app.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const merchCart = require('../lib/merchCart');

function shop() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE merch_items (id TEXT PRIMARY KEY, creator_id TEXT, name TEXT, price_cents INTEGER, stock INTEGER, sold INTEGER DEFAULT 0, active INTEGER DEFAULT 1, updated_at INTEGER)');
  const ins = db.prepare('INSERT INTO merch_items (id, creator_id, name, price_cents, stock, active) VALUES (?, ?, ?, ?, ?, ?)');
  ins.run('hoodie', 'host', 'Hoodie', 3000, 2, 1);
  ins.run('mug', 'host', 'Mug', 1200, 10, 1);
  ins.run('old', 'host', 'Retired tee', 500, 5, 0);
  ins.run('theirs', 'other', 'Someone else\'s hat', 100, 5, 1);
  return db;
}

test('prices come from the catalog', () => {
  const r = merchCart.priceCart(shop(), 'host', [{ id: 'hoodie', qty: 1 }, { id: 'mug', qty: 2 }, { id: 'mug', qty: 1 }]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.totalCents, 3000 + 3 * 1200);
  assert.strictEqual(r.name, '4 items');
  assert.strictEqual(merchCart.priceCart(shop(), 'host', [{ id: 'mug', qty: 2 }]).name, '2 × Mug');
});

test('what the buyer cannot choose', () => {
  const db = shop();
  assert.match(merchCart.priceCart(db, 'host', [{ id: 'theirs', qty: 1 }]).error, /no longer for sale/, "another creator's item");
  assert.match(merchCart.priceCart(db, 'host', [{ id: 'old', qty: 1 }]).error, /no longer for sale/, 'inactive');
  assert.match(merchCart.priceCart(db, 'host', [{ id: 'hoodie', qty: 3 }]).error, /only 2 left/);
  assert.match(merchCart.priceCart(db, 'host', [{ id: 'hoodie', qty: 0 }]).error, /could not read/);
  assert.match(merchCart.priceCart(db, 'host', [{ id: 'hoodie', qty: 11 }]).error, /could not read/);
  assert.match(merchCart.priceCart(db, 'host', []).error, /empty/);
  assert.match(merchCart.priceCart(db, 'host', undefined).error, /empty/, 'old clients sending a price');
  assert.match(merchCart.priceCart(db, null, [{ id: 'hoodie', qty: 1 }]).error, /no host/);
  assert.match(merchCart.priceCart(new Database(':memory:'), 'host', [{ id: 'hoodie', qty: 1 }]).error, /no merch/);
});

test('stock is taken after payment, never below zero', () => {
  const db = shop();
  merchCart.takeStock(db, [{ id: 'hoodie', qty: 1 }]);
  assert.deepStrictEqual(db.prepare('SELECT stock, sold FROM merch_items WHERE id = ?').get('hoodie'), { stock: 1, sold: 1 });
  merchCart.takeStock(db, [{ id: 'hoodie', qty: 5 }]);
  assert.strictEqual(db.prepare('SELECT stock FROM merch_items WHERE id = ?').get('hoodie').stock, 0);
});

test('the socket order uses the catalog price', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  const i = src.indexOf("socket.on('merch-order'");
  const body = src.slice(i, src.indexOf('stripeModule.createGiftCharge', i));
  assert.doesNotMatch(body, /data\.priceCents|data\.itemName/);
  assert.match(body, /merchCart\.priceCart\(db, _moHostId, data\.items\)/);
  assert.match(body, /merchCart\.takeStock\(db, _moCart\.lines\)/);
});
