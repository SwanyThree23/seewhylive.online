'use strict';
// The server must start: these broke boot on main (every route file below
// imports { requireAuth }; notifications.js created an old table shape first).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('auth middleware works both as the default and as { requireAuth }', () => {
  const auth = require('../middleware/auth');
  assert.strictEqual(typeof auth, 'function');
  assert.strictEqual(auth.requireAuth, auth);
  const dir = path.join(__dirname, '..', 'routes');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const m = src.match(/var \{ ([^}]+) \} = require\('\.\.\/middleware\/auth'\)/);
    if (!m) continue;
    for (const name of m[1].split(',').map((x) => x.trim().split(':')[0].trim())) {
      assert.strictEqual(typeof auth[name], 'function', f + ' imports ' + name);
    }
  }
});

test('notifications.js creates the same push_subscriptions table as index.js', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'notifications.js'), 'utf8');
  const create = src.match(/CREATE TABLE IF NOT EXISTS push_subscriptions \([\s\S]*?\);'/)[0];
  for (const col of ['endpoint TEXT UNIQUE NOT NULL', 'p256dh', 'auth', 'user_id', 'device_id']) assert.ok(create.includes(col), col);
  assert.ok(!create.includes('subscription_json'));
});
