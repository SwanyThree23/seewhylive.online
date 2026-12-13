'use strict';
// SQLite rows get the right workspace: new rows from the cache via triggers,
// old rows by the background sync, and a room's rows follow the room.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const WD = require('../lib/workspaceData');

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NOPE = '33333333-3333-4333-8333-333333333333';

function schema(db) {
  db.exec('CREATE TABLE rooms (room_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER, ended_at INTEGER)');
  db.exec('CREATE TABLE broadcasts (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, host_id TEXT NOT NULL, title TEXT, source TEXT, started_at INTEGER NOT NULL, ended_at INTEGER,' +
    ' peak_viewers INTEGER DEFAULT 0, unique_viewers INTEGER DEFAULT 0, watch_seconds INTEGER DEFAULT 0, chat_messages INTEGER DEFAULT 0, follows INTEGER DEFAULT 0, health_pct INTEGER)');
  db.exec('CREATE TABLE creator_earnings (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, stream_id TEXT, payment_type TEXT NOT NULL, amount_cents INTEGER NOT NULL,' +
    ' creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, note TEXT, created_at INTEGER NOT NULL, source_id TEXT)');
}

function fakeService(calls) {
  const ws = { [A]: { id: 'ws-a', slug: 'aaa' }, [B]: { id: 'ws-b', slug: 'bbb' } };
  return { ensurePersonal: async (_t, uid) => { calls.push(uid); if (ws[uid]) return ws[uid]; const e = new Error('user_not_found'); e.code = 'user_not_found'; throw e; } };
}
const ws = (db, t, where, v) => db.prepare('SELECT workspace_id AS w FROM ' + t + ' WHERE ' + where + ' = ?').get(v).w;
const earn = (db, id, creator, stream, cents, at) => db.prepare('INSERT INTO creator_earnings (id, creator_id, stream_id, payment_type, amount_cents, creator_cents, platform_cents, created_at) VALUES (?, ?, ?, \'tip\', ?, ?, 0, ?)').run(id, creator, stream, cents, Math.round(cents * 0.9), at);

test('migrate is idempotent and adds the column, index and triggers', () => {
  const db = new Database(':memory:'); schema(db);
  WD.migrate(db); WD.migrate(db);
  for (const t of ['rooms', 'broadcasts', 'creator_earnings']) {
    assert.ok(db.prepare('PRAGMA table_info(' + t + ')').all().some((c) => c.name === 'workspace_id'), t);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?").get(t + '_workspace'), t + ' trigger');
  }
  const fresh = new Database(':memory:'); WD.migrate(fresh);
  assert.ok(fresh.prepare("SELECT 1 FROM sqlite_master WHERE name = 'workspace_cache'").get(), 'works before the other tables exist');
});

test('old rows are backfilled by sync; guests and unknown users are skipped and not retried', async () => {
  const db = new Database(':memory:'); schema(db);
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r-a', A);
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r-guest', 'guest_123');
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r-nope', NOPE);
  db.prepare("INSERT INTO broadcasts (id, room_id, host_id, started_at) VALUES ('b1', 'r-a', ?, 1)").run(A);
  earn(db, 'e1', A, 'r-a', 500, 1);
  earn(db, 'e2', B, null, 300, 1);
  const calls = [];
  const d = WD.create({ db, service: fakeService(calls) });
  assert.deepStrictEqual((await d.sync()).resolved, 4);
  assert.strictEqual(ws(db, 'rooms', 'room_id', 'r-a'), 'ws-a');
  assert.strictEqual(ws(db, 'broadcasts', 'id', 'b1'), 'ws-a');
  assert.strictEqual(ws(db, 'creator_earnings', 'id', 'e1'), 'ws-a');
  assert.strictEqual(ws(db, 'creator_earnings', 'id', 'e2'), 'ws-b');
  assert.strictEqual(ws(db, 'rooms', 'room_id', 'r-guest'), null);
  assert.ok(!calls.includes('guest_123'), 'non-account ids never reach Postgres');
  calls.length = 0;
  await d.sync();
  assert.deepStrictEqual(calls, [], 'nothing pending: no repeat lookups');
});

test('new rows are stamped by the triggers once the cache knows the user', async () => {
  const db = new Database(':memory:'); schema(db);
  const d = WD.create({ db, service: fakeService([]) });
  d.remember(A, { id: 'ws-a', slug: 'aaa' });
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r1', A);
  assert.strictEqual(ws(db, 'rooms', 'room_id', 'r1'), 'ws-a');
  // B appears in A's room (e.g. a tip to the room): the row follows the room.
  db.prepare("INSERT INTO broadcasts (id, room_id, host_id, started_at) VALUES ('b2', 'r1', ?, 1)").run(B);
  assert.strictEqual(ws(db, 'broadcasts', 'id', 'b2'), 'ws-a');
  earn(db, 'e3', A, null, 100, 1);
  assert.strictEqual(ws(db, 'creator_earnings', 'id', 'e3'), 'ws-a');
  // A row that already names its workspace is left alone.
  db.prepare("INSERT INTO rooms (room_id, host_id, workspace_id) VALUES ('r2', ?, 'ws-team')").run(A);
  assert.strictEqual(ws(db, 'rooms', 'room_id', 'r2'), 'ws-team');
});

test('sync waits for Postgres and runs once at a time', async () => {
  const db = new Database(':memory:'); schema(db);
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r-a', A);
  let up = false; const calls = [];
  const d = WD.create({ db, service: fakeService(calls), isPgUp: () => up });
  assert.deepStrictEqual(await d.sync(), { skipped: true });
  up = true;
  const [x, y] = [d.sync(), d.sync()];
  assert.strictEqual(x, y);
  await x;
  assert.deepStrictEqual(calls, [A]);
});

test('a Postgres error stops the sync without losing work', async () => {
  const db = new Database(':memory:'); schema(db);
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r-a', A);
  const d = WD.create({ db, service: { ensurePersonal: async () => { throw new Error('connection reset'); } } });
  assert.deepStrictEqual(await d.sync(), { resolved: 0 });
  assert.deepStrictEqual(d._pendingUsers(10), [A], 'still pending for next time');
});

test('overview and broadcasts are per workspace; earnings only when allowed', () => {
  const db = new Database(':memory:'); schema(db);
  const t = Date.now();
  const d = WD.create({ db, service: fakeService([]), broadcastStats: { isLive: (r) => r === 'r-live', liveHosts: (ids) => ({ [ids[0]]: { watchingNow: 7, peakViewers: 9 } }) } });
  d.remember(A, { id: 'ws-a', slug: 'aaa' }); d.remember(B, { id: 'ws-b', slug: 'bbb' });
  const bc = db.prepare('INSERT INTO broadcasts (id, room_id, host_id, title, started_at, ended_at, peak_viewers, unique_viewers, watch_seconds, chat_messages, follows) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  bc.run('b1', 'r-old', A, 'Old', t - 3 * 3600e3, t - 2 * 3600e3, 40, 100, 7200, 50, 3);
  bc.run('b2', 'r-live', A, 'Now', t - 600e3, null, 9, 12, 600, 5, 1);
  bc.run('b3', 'r-crashed', A, 'Stale', t - 86400e3, null, 1, 1, 0, 0, 0);
  bc.run('b4', 'r-b', B, 'Other', t - 3600e3, t, 999, 999, 99999, 999, 99);
  bc.run('b5', 'r-ancient', A, 'Ancient', t - 90 * 86400e3, t - 90 * 86400e3 + 1000, 500, 500, 500, 500, 500);
  earn(db, 'e1', A, null, 1000, t - 1000);
  earn(db, 'e2', A, null, -1000, t - 500);
  earn(db, 'e3', A, null, 2000, t - 100);
  earn(db, 'e4', B, null, 5000, t - 100);
  const o = d.overview('ws-a', { withEarnings: true });
  assert.strictEqual(o.last30Days.broadcasts, 3);
  assert.strictEqual(o.last30Days.bestPeak, 40, 'other workspaces and old broadcasts excluded');
  assert.strictEqual(o.last30Days.chatMessages, 55);
  assert.strictEqual(o.last30Days.earningsCents, 1800, 'net of the refund');
  assert.strictEqual(o.last30Days.payments, 2);
  assert.deepStrictEqual(o.live.map((l) => [l.roomId, l.watchingNow]), [['r-live', 7]], 'a crashed broadcast is not live');
  assert.deepStrictEqual(o.recent.map((r) => r.id), ['b2', 'b1', 'b3', 'b5']);
  assert.ok(!('earningsCents' in d.overview('ws-a', {}).last30Days));
  const page = d.broadcasts('ws-a', { limit: 2 });
  assert.deepStrictEqual(page.map((r) => r.id), ['b2', 'b1']);
  assert.deepStrictEqual(d.broadcasts('ws-a', { before: page[1].startedAt }).map((r) => r.id), ['b3', 'b5']);
});

test('live() adds duration and per-minute samples; roomWorkspace maps rooms', () => {
  const db = new Database(':memory:'); schema(db);
  db.exec('CREATE TABLE broadcast_samples (broadcast_id TEXT NOT NULL, minute INTEGER NOT NULL, viewers INTEGER, PRIMARY KEY (broadcast_id, minute))');
  const t = Date.now();
  const d = WD.create({ db, service: fakeService([]), now: () => t, broadcastStats: { isLive: () => true, liveHosts: (ids) => ({ [ids[0]]: { watchingNow: 3 } }) } });
  d.remember(A, { id: 'ws-a', slug: 'aaa' });
  db.prepare('INSERT INTO rooms (room_id, host_id, created_at) VALUES (?, ?, 0)').run('r1', A);
  db.prepare("INSERT INTO broadcasts (id, room_id, host_id, title, started_at) VALUES ('b1', 'r1', ?, 'On air', ?)").run(A, t - 120000);
  [[1, 2], [0, 5]].forEach(([m, v]) => db.prepare('INSERT INTO broadcast_samples VALUES (?, ?, ?)').run('b1', m, v));
  const l = d.live('ws-a');
  assert.strictEqual(l.length, 1);
  assert.strictEqual(l[0].durationSec, 120);
  assert.deepStrictEqual(l[0].samples, [{ minute: 0, viewers: 5 }, { minute: 1, viewers: 2 }]);
  assert.strictEqual(d.roomWorkspace('r1'), 'ws-a');
  assert.strictEqual(d.roomWorkspace('nope'), null);
  assert.deepStrictEqual(d.live('ws-b'), []);
});
