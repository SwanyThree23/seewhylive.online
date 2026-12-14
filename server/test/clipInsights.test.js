'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const Database = require('better-sqlite3');
const ci = require('../lib/clipInsights');

const H = 3600000;
const NOW = Date.UTC(2026, 11, 14, 20, 0, 0);

function setup() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE clip_markers (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, ts INTEGER NOT NULL, label TEXT, marked_by TEXT)');
  db.exec('CREATE TABLE broadcasts (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, host_id TEXT NOT NULL, title TEXT, source TEXT, started_at INTEGER NOT NULL, ended_at INTEGER)');
  db.exec('CREATE TABLE creator_earnings (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, stream_id TEXT, payment_type TEXT NOT NULL, amount_cents INTEGER NOT NULL, creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, note TEXT, created_at INTEGER NOT NULL, source_id TEXT)');
  // The shared studio room: Kay hosted 2 h ago, Sam hosted 5 h ago.
  const start = NOW - 2 * H, end = NOW - 1 * H, s = Math.floor(start / 1000);
  db.prepare('INSERT INTO broadcasts VALUES (?,?,?,?,?,?,?)').run('b1', 'studio', 'kay', 'Late set', 'browser', start, end);
  db.prepare('INSERT INTO broadcasts VALUES (?,?,?,?,?,?,?)').run('b2', 'studio', 'sam', 'Sam show', 'browser', NOW - 5 * H, NOW - 4 * H);
  db.prepare('INSERT INTO clip_markers VALUES (?,?,?,?,?)').run('m1', 'studio', s + 600, 'The drop', 'Kay');
  db.prepare('INSERT INTO clip_markers VALUES (?,?,?,?,?)').run('m2', 'studio', s + 1200, '✂️ Clipped by fan', 'fan');
  db.prepare('INSERT INTO clip_markers VALUES (?,?,?,?,?)').run('sam1', 'studio', Math.floor((NOW - 4.5 * H) / 1000), 'Sam moment', 'Sam');
  const earn = db.prepare('INSERT INTO creator_earnings VALUES (?,?,?,?,?,?,?,?,?,?)');
  earn.run('e1', 'kay', 'studio', 'gift', 500, 450, 50, null, (s + 605) * 1000, null);     // during m1
  earn.run('e2', 'kay', 'studio', 'merch', 2000, 1800, 200, null, (s + 1800) * 1000, null); // later, store order
  earn.run('e3', 'kay', 'studio', 'payout', -100, -100, 0, null, (s + 600) * 1000, null);   // payouts never count
  earn.run('e4', 'sam', 'studio', 'tip', 900, 810, 90, null, (s + 600) * 1000, null);       // someone else's money
  return db;
}

test('clipInsights: views/shares/opens count once per viewer per day; likes toggle', () => {
  const db = setup(); const s = ci.create(db);
  assert.strictEqual(s.record('m1', 'view', 'u:a', NOW), true);
  assert.strictEqual(s.record('m1', 'view', 'u:a', NOW + 1000), false, 'refresh does not count again');
  assert.strictEqual(s.record('m1', 'view', 'u:a', NOW + 25 * H), true, 'next day counts');
  s.record('m1', 'view', 'u:b', NOW); s.record('m1', 'share', 'u:b', NOW); s.record('m1', 'open', 'u:b', NOW);
  assert.strictEqual(s.record('m1', 'bogus', 'u:b', NOW), false);
  assert.deepStrictEqual(s.setLike('m1', 'u:a', true, NOW), { likes: 1, liked: true });
  assert.deepStrictEqual(s.setLike('m1', 'u:a', true, NOW), { likes: 1, liked: true }, 'double like is one like');
  s.setLike('m1', 'u:b', true, NOW);
  assert.deepStrictEqual(s.setLike('m1', 'u:b', false), { likes: 1, liked: false });
  assert.deepStrictEqual(s.likesFor(['m1', 'm2', 'bad id!'], 'u:a'), { m1: { likes: 1, liked: true }, m2: { likes: 0, liked: false } });
  assert.deepStrictEqual(s.counts('m1'), { views: 3, shares: 1, opens: 1, likes: 1 });
  assert.strictEqual(s.marker('../x'), null);
  assert.strictEqual(s.marker('m1').room_id, 'studio');
});

test('clipInsights: only the creator\'s own broadcasts and money, per clip and per broadcast', () => {
  const db = setup(); const s = ci.create(db);
  s.record('m1', 'view', 'u:a', NOW); s.record('m1', 'view', 'u:b', NOW); s.record('m2', 'view', 'u:a', NOW);
  s.record('m1', 'open', 'u:a', NOW);
  const r = s.insights('kay', { days: 7, now: NOW });
  assert.deepStrictEqual(r.clips.map((c) => c.id), ['m1', 'm2'], 'Sam\'s moment in the same room is not Kay\'s');
  const m1 = r.clips[0];
  assert.strictEqual(m1.label, 'The drop');
  assert.strictEqual(m1.offset, 600);
  assert.strictEqual(m1.earnedCents, 450, 'gift 5 s after the marker, creator share');
  assert.strictEqual(r.clips[1].label, null, 'auto "Clipped by" label is dropped');
  assert.deepStrictEqual(r.broadcasts, [{ id: 'b1', title: 'Late set', startedAt: NOW - 2 * H, endedAt: NOW - H, clips: 2, earnedCents: 2250, tipCents: 450, storeCents: 1800, payments: 2 }]);
  assert.deepStrictEqual(r.totals, { clips: 2, views: 3, likes: 0, shares: 0, opens: 1, clipEarnedCents: 450, broadcasts: 1, earnedCents: 2250, storeCents: 1800 });
  assert.strictEqual(s.insights('nobody', { now: NOW }).totals.clips, 0);
  assert.strictEqual(s.insights('kay', { days: 9999, now: NOW }).days, 365);
});

test('clipInsights: guest viewer key is a salted daily hash, never the IP', () => {
  const a = ci.viewerKey({ ip: '203.0.113.9', anonId: 'abcdef123456', salt: 's', now: NOW });
  assert.match(a, /^g:[0-9a-f]{24}$/);
  assert.ok(!a.includes('203'));
  assert.notStrictEqual(a, ci.viewerKey({ ip: '203.0.113.9', anonId: 'abcdef123456', salt: 's', now: NOW + 25 * H }), 'rotates daily');
  assert.strictEqual(ci.viewerKey({ userId: 'u1', ip: 'x' }), 'u:u1');
  assert.match(ci.viewerKey({ userId: 'anon-1', ip: 'x', salt: 's' }), /^g:/);
});

test('clipInsights: endpoints are wired with privacy and sign-in rules', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /function _publicMarker[\s\S]{0,160}roomPrivateMap\.has\(m\.room_id\)/);
  const like = src.slice(src.indexOf("app.post('/api/moments/:id/like'"), src.indexOf("app.get('/api/moments/likes'"));
  assert.match(like, /status\(401\)/);
  assert.match(src, /app\.get\('\/api\/creator\/clip-insights', requireAuth,[\s\S]{0,200}insights\(req\.user\.id/);
});

test('clipInsights: feed helpers', async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '../../frontend/src/clipEvents.js')).href);
  assert.strictEqual(m.shortCount(999), '999');
  assert.strictEqual(m.shortCount(1250), '1.2K');
  assert.strictEqual(m.shortCount(15400), '15K');
  assert.strictEqual(m.shortCount(2300000), '2.3M');
  assert.strictEqual(m.money(123456), '$1,234.56');
  assert.strictEqual(m.clipName({ offset: 3725 }), 'Moment at 1:02:05');
  assert.strictEqual(m.clipName({ offset: 75 }), 'Moment at 1:15');
  assert.strictEqual(m.clipName({ label: 'The drop', offset: 5 }), 'The drop');
  assert.strictEqual(m.pullRate({ views: 0 }), null);
  assert.strictEqual(m.pullRate({ views: 8, opens: 2 }), 25);
  const feed = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/ClipFeed.jsx'), 'utf8');
  assert.match(feed, /sendClipEvent\(m\.id, 'view'\)/);
  assert.match(feed, /sendClipEvent\(m\.id, 'share'\)/);
  assert.match(feed, /sendClipEvent\(m\.id, 'open'\)/);
});
