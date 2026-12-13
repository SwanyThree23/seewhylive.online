'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const rs = require('../lib/roomShare');

const U = (n) => '00000000-0000-4000-8000-00000000000' + n;
function setup() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT, created_at INTEGER);
    CREATE TABLE dm_threads (id TEXT PRIMARY KEY, user_a TEXT, user_b TEXT, created_at INTEGER, UNIQUE(user_a, user_b));
    CREATE TABLE dm_messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, body TEXT, type TEXT, created_at INTEGER);
    CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, username TEXT, display_name TEXT, avatar_emoji TEXT);`);
  const th = (x, y, at) => { const a = x < y ? x : y, b = x < y ? y : x; db.prepare('INSERT INTO dm_threads VALUES (?,?,?,?)').run('t' + x.slice(-1) + y.slice(-1), a, b, at); };
  th(U(1), U(2), 100); th(U(1), U(3), 200); th(U(1), U(4), 300);
  db.prepare('INSERT INTO dm_messages VALUES (?,?,?,?,?,?)').run('m1', 't12', U(2), 'hi', 'text', 900);
  db.prepare('INSERT INTO user_profiles VALUES (?,?,?,?)').run(U(2), 'joyce', 'JoyceMarie', '🎤');
  db.prepare('INSERT INTO user_blocks VALUES (?,?,?)').run(U(4), U(1), 1);
  const emitted = [];
  let n = 0;
  const svc = rs.create({ db, uuid: () => 'id' + (++n), now: () => 1000, emit: (u, ev, d) => emitted.push([u, ev, d.threadId]) });
  return { db, svc, emitted };
}

test('people: my DM partners, most recent first, never someone blocked', () => {
  const { svc } = setup();
  const p = svc.people(U(1));
  assert.deepStrictEqual(p.map((x) => x.id), [U(2), U(3)]);
  assert.deepStrictEqual(p[0], { id: U(2), name: 'JoyceMarie', avatar: '🎤' });
  assert.strictEqual(p[1].name, 'Someone');
});

test('send: only into existing conversations, with a message built from the room', () => {
  const { db, svc, emitted } = setup();
  const r = svc.send(U(1), [U(2), U(2), U(4), U(5), U(1), 'not-a-uuid'], { title: 'Friday\nNight  Q&A', url: 'https://seewhylive.online/?room=r1' });
  assert.deepStrictEqual(r, { sent: 1, skipped: 2 }, 'U2 once; U4 blocked me; U5 is a stranger; self and junk dropped');
  const m = db.prepare("SELECT * FROM dm_messages WHERE sender_id = ?").all(U(1));
  assert.strictEqual(m.length, 1);
  assert.strictEqual(m[0].thread_id, 't12');
  assert.strictEqual(m[0].body, '📡 I’m sharing a live room with you: Friday Night Q&A\nhttps://seewhylive.online/?room=r1');
  assert.deepStrictEqual(emitted, [[U(2), 'dm:new', 't12']]);
});

test('send: refuses empty and oversized lists', () => {
  const { svc } = setup();
  assert.strictEqual(svc.send(U(1), [], { url: 'x' }).status, 400);
  assert.strictEqual(svc.send(U(1), 'x', { url: 'x' }).status, 400);
  const many = Array.from({ length: 11 }, (_, i) => '00000000-0000-4000-8000-0000000001' + String(i).padStart(2, '0'));
  assert.match(svc.send(U(1), many, { url: 'x' }).error, /up to 10/);
});

test('messageFor without a title, and title clean-up', () => {
  assert.strictEqual(rs.messageFor('', 'u'), '📡 I’m sharing a live room with you\nu');
  assert.strictEqual(rs.cleanTitle('a'.repeat(200)).length, 80);
});
