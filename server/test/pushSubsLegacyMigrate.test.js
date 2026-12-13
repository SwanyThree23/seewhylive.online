'use strict';
// A database with the old one-row-per-user push_subscriptions table must
// not stop the server: the table is converted and saved subscriptions kept.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

test('old push_subscriptions table is converted on load', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushmig-'));
  const dbPath = path.join(dir, 'seewhy.db');
  const old = new Database(dbPath);
  old.exec('CREATE TABLE push_subscriptions (user_id TEXT PRIMARY KEY, subscription_json TEXT NOT NULL, updated_at INTEGER NOT NULL)');
  old.prepare('INSERT INTO push_subscriptions VALUES (?, ?, ?)').run('u1', JSON.stringify({ endpoint: 'https://push.example/abc', keys: { p256dh: 'P', auth: 'A' } }), 1700000000);
  old.prepare('INSERT INTO push_subscriptions VALUES (?, ?, ?)').run('u2', 'not json', 1700000000);
  old.close();
  const prev = process.env.DB_PATH, prevLog = process.env.LOG_DIR;
  process.env.DB_PATH = dbPath; process.env.LOG_DIR = dir;
  try {
    delete require.cache[require.resolve('../notifications')];
    assert.doesNotThrow(() => require('../notifications'));
  } finally {
    if (prev === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = prev;
    if (prevLog === undefined) delete process.env.LOG_DIR; else process.env.LOG_DIR = prevLog;
  }
  const d = new Database(dbPath);
  const rows = d.prepare('SELECT endpoint, user_id, p256dh, auth FROM push_subscriptions').all();
  assert.deepStrictEqual(rows, [{ endpoint: 'https://push.example/abc', user_id: 'u1', p256dh: 'P', auth: 'A' }]);
  assert.strictEqual(d.prepare('SELECT COUNT(*) c FROM push_subscriptions_legacy').get().c, 2, 'old rows kept aside');
});
