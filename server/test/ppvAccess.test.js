'use strict';
var test = require('node:test');
var assert = require('node:assert');
var os = require('os');
var path = require('path');
var fs = require('fs');
var Database = require('better-sqlite3');

// Point the routes' SQLite at a throwaway file before loading them.
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seewhy-test-'));
process.env.DB_PATH = path.join(dir, 'test.db');
var h = require('./helpers');
var router = require('../routes');

var ME = '11111111-1111-4111-8111-111111111111';
var OTHER = '22222222-2222-4222-8222-222222222222';

var api;
test.before(async function() {
  var db = new Database(process.env.DB_PATH);
  db.exec("CREATE TABLE ppv_unlocks (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, viewer_id TEXT NOT NULL, payment_intent_id TEXT NOT NULL UNIQUE, amount_cents INTEGER NOT NULL, creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, completed_at INTEGER, token_issued INTEGER NOT NULL DEFAULT 0)");
  var ins = db.prepare('INSERT INTO ppv_unlocks VALUES (?,?,?,?,?,?,?,?,?,?,0)');
  ins.run('1', 'paid-room', ME, 'pi_1', 499, 449, 50, 'succeeded', 100, 200);
  ins.run('2', 'pending-room', ME, 'pi_2', 499, 449, 50, 'pending', 100, null);
  ins.run('3', 'other-room', OTHER, 'pi_3', 499, 449, 50, 'succeeded', 100, 200);
  db.close();
  api = await h.startApi(router);
});
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });

test('buyers see the streams they paid for (from ppv_unlocks)', async function() {
  var res = await h.call(api.base, 'GET', '/ppv/my-access', { user: ME });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), [{ event_id: 'paid-room', amount_cents: 499, purchased_at: 200 }]);
});

test('BYPASS: unpaid (pending) unlocks and other users\' purchases are not included', async function() {
  var res = await h.call(api.base, 'GET', '/ppv/my-access', { user: ME });
  var ids = (await res.json()).map(function(r) { return r.event_id; });
  assert.ok(!ids.includes('pending-room'));
  assert.ok(!ids.includes('other-room'));
});
