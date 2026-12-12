'use strict';
// Every kind of creator revenue lands in creator_earnings once, older
// databases are migrated, and the analytics call works with a tenant.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'earn-'));
const dbPath = path.join(dir, 'seewhy.db');
// an old database: payment_type limited by a CHECK, one existing row
const old = new Database(dbPath);
old.exec("CREATE TABLE creator_earnings (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, stream_id TEXT, payment_type TEXT NOT NULL CHECK(payment_type IN ('tip','subscription','paywall','gift','payout')), amount_cents INTEGER NOT NULL, creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, note TEXT, created_at INTEGER NOT NULL)");
old.prepare("INSERT INTO creator_earnings VALUES ('old', 'c1', null, 'gift', 200, 180, 20, 'x', ?)").run(Date.now());
old.close();

test('migration keeps rows and allows merch and Super Chats', () => {
  const prev = process.env.DB_PATH; process.env.DB_PATH = dbPath;
  delete require.cache[require.resolve('../analytics')];
  const a = require('../analytics');
  process.env.DB_PATH = prev;
  assert.strictEqual(a.recordEarning('c1', 'r1', 'merch', 500, 'tee', 'order-1'), true);
  assert.strictEqual(a.recordEarning('c1', 'r1', 'super_chat', 1000, 'sc', 'sc-1'), true);
  assert.strictEqual(a.recordEarning('c1', 'r1', 'super_chat', 1000, 'sc again', 'sc-1'), false, 'same payment once');
  const r = a.getCreatorAnalytics('c1', 'month', 'some-tenant');
  assert.strictEqual(r.totalEarningsCents, 1700);
  assert.strictEqual(r.byType.super_chat, 900);
  assert.strictEqual(r.byType.merch, 450);
  assert.strictEqual(r.byType.gift, 180);
});

test('Super Chats, paid entry and renewals are recorded', () => {
  const idx = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const st = fs.readFileSync(path.join(__dirname, '../stripe.js'), 'utf8');
  assert.match(idx, /recordEarning\(_scHost, roomId, 'super_chat'/);
  assert.match(idx, /recordEarning\(_ttsHost, roomId, 'super_chat'/);
  assert.match(st, /'paywall', _ppv\.amount_cents, 'Paid entry', 'ppv:' \+ pi\.id/);
  assert.match(st, /billing_reason === 'subscription_cycle'/);
  assert.match(st, /'inv:' \+ inv\.id/);
});
