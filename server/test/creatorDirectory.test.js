'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const dir = require('../lib/creatorDirectory');

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004'; // never went live
const T0 = 1798800000;

function setup(o) {
  o = o || {};
  const db = new Database(':memory:');
  db.exec("CREATE TABLE broadcasts (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, host_id TEXT NOT NULL, title TEXT, source TEXT, started_at INTEGER NOT NULL, ended_at INTEGER)");
  db.exec("CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, username TEXT, display_name TEXT, bio TEXT, avatar_emoji TEXT, follower_count INTEGER)");
  db.exec("CREATE TABLE room_threads (room_id TEXT PRIMARY KEY, was_private INTEGER)");
  const ins = db.prepare('INSERT INTO broadcasts (id, room_id, host_id, title, started_at) VALUES (?,?,?,?,?)');
  ins.run('b1', 'room-a', A, 'Beat lab', T0); ins.run('b2', 'room-a', A, 'Beat lab 2', T0 + 100);
  ins.run('b3', 'room-b', B, 'Cooking', T0 + 50);
  ins.run('b4', 'room-c', C, 'Secret', T0 + 10);
  db.prepare('INSERT INTO user_profiles VALUES (?,?,?,?,?,?)').run(A, 'hana', 'Hana Beats', 'I make beats live', '🎧', 12);
  db.prepare('INSERT INTO user_profiles VALUES (?,?,?,?,?,?)').run(B, 'fan_bbbbbbbb00', '', 'Home cooking', null, 0);
  db.prepare('INSERT INTO user_profiles VALUES (?,?,?,?,?,?)').run(D, 'viewer', 'Just a viewer', '', null, 0);
  db.prepare('INSERT INTO room_threads VALUES (?,?)').run('room-c', 1);
  const live = o.live || [];
  return dir.create({ db, pgQuery: o.pgQuery, liveList: () => live, isPrivate: (r) => (o.priv || []).includes(r) });
}

test('lists only people who went live; newest first; placeholder handles hidden; ever-private rooms get no link', async () => {
  const d = setup();
  const out = await d.list('');
  assert.deepStrictEqual(out.creators.map((c) => c.id), [A, B, C]);
  assert.ok(!out.creators.some((c) => c.id === D), 'viewers who never went live are not listed');
  const [a, b, c] = out.creators;
  assert.strictEqual(a.name, 'Hana Beats'); assert.strictEqual(a.handle, 'hana'); assert.strictEqual(a.shows, 2); assert.strictEqual(a.roomId, 'room-a');
  assert.strictEqual(a.lastLiveAt, (T0 + 100) * 1000, 'seconds become ms');
  assert.strictEqual(b.handle, ''); assert.strictEqual(b.name, 'Creator');
  assert.strictEqual(c.roomId, null, 'a room that was ever private is never linked');
});

test('live now: first, with title and counts; a private live room shows nothing live', async () => {
  const d = setup({ live: [
    { roomId: 'room-b', hostUserId: B, isLive: true, title: 'Sunday stew', category: 'Food', hereNow: 7, stageCount: 2, startedAt: T0 + 200 },
    { roomId: 'room-x', hostUserId: A, isLive: true, title: 'Hidden', hereNow: 50 },
  ], priv: ['room-x'] });
  const out = await d.list('');
  assert.strictEqual(out.creators[0].id, B);
  assert.deepStrictEqual(out.creators[0].live, { title: 'Sunday stew', category: 'Food', hereNow: 7, stageCount: 2, startedAt: (T0 + 200) * 1000, access: 'public', priceCents: 0 });
  assert.strictEqual(out.creators.find((c) => c.id === A).live, null);
  assert.strictEqual(out.creators.find((c) => c.id === A).roomId, 'room-a', 'not the private room id');
  const liveOnly = await d.list('', { live: true });
  assert.deepStrictEqual(liveOnly.creators.map((c) => c.id), [B]);
});

test('search: name, @handle, bio and live title; every word must match', async () => {
  const d = setup({ live: [{ roomId: 'room-b', hostUserId: B, isLive: true, title: 'Sunday stew', hereNow: 1 }] });
  assert.deepStrictEqual((await d.list('@hana')).creators.map((c) => c.id), [A]);
  assert.deepStrictEqual((await d.list('BEATS live')).creators.map((c) => c.id), [A]);
  assert.deepStrictEqual((await d.list('stew')).creators.map((c) => c.id), [B]);
  assert.deepStrictEqual((await d.list('nobody here')).creators, []);
  assert.strictEqual((await d.get(A)).name, 'Hana Beats');
  assert.strictEqual(await d.get(D), null);
});

test('with Postgres: names come from users; other workspaces and deleted accounts are left out', async () => {
  const pgQuery = async (sql, params) => {
    assert.match(sql, /tenant_id = \$2/); assert.strictEqual(params[1], 't1');
    assert.ok(!/email/i.test(sql), 'never reads email');
    return { rows: [{ id: A, username: 'hana', display_name: 'Hana (pg)', avatar_url: 'https://x.example/a.png', bio: '', follower_count: 40 }, { id: B, username: 'bo', display_name: 'Bo', deleted_at: '2026-01-01' }] };
  };
  const d = setup({ pgQuery });
  const out = await d.list('', { tenantId: 't1' });
  assert.deepStrictEqual(out.creators.map((c) => c.id), [A]);
  assert.strictEqual(out.creators[0].name, 'Hana (pg)'); assert.strictEqual(out.creators[0].followers, 40); assert.strictEqual(out.creators[0].avatarUrl, 'https://x.example/a.png');
});

test('wiring: public routes are declared and rate limited', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.get\('\/api\/directory', directoryRateLimit/);
  assert.match(src, /app\.get\('\/api\/directory\/:id', directoryRateLimit/);
});

test('creators whose shows are only in the main database (streams) are listed too: public shows only, no old room link', async () => {
  const P = 'dddddddd-0000-4000-8000-000000000009';
  const seen = [];
  const pgQuery = async (sql, params) => {
    seen.push(sql);
    if (/FROM streams/.test(sql)) return { rows: [{ host_id: P, shows: 3, last_at: 1781072655208 }, { host_id: A, shows: 9, last_at: 1 }] };
    return { rows: [{ id: P, username: 'pia', display_name: 'Pia', bio: 'synths', follower_count: 2 }, { id: A, username: 'hana', display_name: 'Hana' }] };
  };
  const d = setup({ pgQuery });
  const out = await d.list('', { tenantId: '00000000-0000-0000-0000-000000000001' });
  const pia = out.creators.find((c) => c.id === P);
  assert.ok(pia, 'listed from streams');
  assert.strictEqual(pia.shows, 3); assert.strictEqual(pia.lastLiveAt, 1781072655208); assert.strictEqual(pia.roomId, null);
  const hana = out.creators.find((c) => c.id === A);
  assert.strictEqual(hana.shows, 9, 'the larger count of the two sources');
  assert.ok(hana.lastLiveAt > 1, 'the later time of the two sources');
  const st = seen.find((s) => /FROM streams/.test(s));
  assert.match(st, /COALESCE\(privacy, 'public'\) = 'public'/);
  assert.match(st, /tenant_id IS NULL AND \$1::uuid/);
});
