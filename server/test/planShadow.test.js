'use strict';
// Shadow mode: with plan caps off, record who would hit them, so the switch to
// PLAN_ENFORCEMENT=on can be judged from real use first.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const billingLib = require('../lib/billing');
const sq = require('../lib/stageQueue');

test('note and shadowReport', () => {
  const db = new Database(':memory:');
  let t = 1_800_000_000;
  const b = billingLib.create({ db, enforced: false, now: () => t });
  assert.strictEqual(b.note('free1', 'destinations', 1), false, 'within the free cap');
  assert.strictEqual(b.note('free1', 'destinations', 3), true);
  b.note('free1', 'destinations', 2); // max is kept
  b.note('free1', 'stageGuests', 6);
  b.note('free2', 'analyticsDays', 30);
  assert.strictEqual(b.note('free3', 'nonsense', 99), false);
  assert.strictEqual(b.note('', 'destinations', 9), false);
  assert.strictEqual(b.limit('free1', 'destinations'), Infinity, 'nothing is blocked while caps are off');

  const r = b.shadowReport(0);
  assert.strictEqual(r.destinations.people, 1);
  assert.deepStrictEqual(r.destinations.top[0], { userId: 'free1', plan: 'free', cap: 1, wanted: 3, hits: 2, lastAt: t });
  assert.strictEqual(r.stageGuests.people, 1);
  assert.strictEqual(r.analyticsDays.top[0].cap, 7);
  assert.deepStrictEqual(r.destinations.byPlan, { free: 1 });

  // Upgrading past the cap takes them off the list.
  db.prepare("INSERT INTO platform_subscriptions (user_id, tier, status, created_at, updated_at) VALUES ('free1', 'pro', 'active', ?, ?)").run(t, t);
  const after = b.shadowReport(0);
  assert.strictEqual(after.destinations.people, 0);
  assert.strictEqual(after.stageGuests.people, 0);
  assert.strictEqual(after.analyticsDays.people, 1, 'others unaffected');
  assert.strictEqual(b.shadowReport(t + 1).analyticsDays.people, 0, 'window');
});

test('stage: promote reports the stage size it would reach', () => {
  const notes = [];
  const room = { guests: new Map(), viewers: new Set(), userSockets: new Map(), hostUserId: 'h' };
  const ctx = { io: { sockets: { sockets: new Map() } }, stageNote: (rm, n) => notes.push(n), stageLimit: () => Infinity,
    addUserSocket() {}, buildGuestList: () => [] };
  sq.promote(ctx, 'r', room, '22222222-2222-4222-8222-222222222222');
  assert.deepStrictEqual(notes, [1]);
});

test('wiring: every cap site also notes', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(read('index.js'), /stageNote: function\(room, n\) \{ if \(room && room\.hostUserId\) billing\.note\(room\.hostUserId, 'stageGuests', n\); \}/);
  assert.match(read('index.js'), /billing\.note\(room\.hostUserId \|\| socket\.data\.userId \|\| socket\.data\.guestId, 'destinations', _validDests\.length\)/);
  assert.match(read('routes.js'), /_billing\.note\(req\.user\.id, 'destinations', destinations\.length\)/);
  assert.match(read('liveRelayRoutes.js'), /billing\.note\(me, 'destinations', active \+ 1\)/);
  assert.match(read('broadcastStatsRoutes.js'), /noteHistory\(getBilling && getBilling\(\), req\.user\.userId, rows\)/);
  const growth = read('routes/growth.js');
  assert.match(growth, /router\.get\('\/admin\/plan-preview', auth, admin,/);
});

test('analytics: looking at old broadcasts is noted', async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  const jwt = require('jsonwebtoken');
  const express = require('express');
  const bs = require('../lib/broadcastStats');
  const db = new Database(':memory:');
  const old = bs.create({ db, now: () => Date.now() - 20 * 86400000 });
  old.start('r', { hostId: 'host1' }); old.end('r');
  const notes = [];
  const billing = { entitlements: () => ({ enforced: false, features: { analytics: 'basic' } }), note: (u, k, v) => notes.push([u, k, v]) };
  const app = express();
  app.use('/bs', require('../broadcastStatsRoutes')(bs.create({ db }), () => billing, { query: async () => ({ rows: [] }) }));
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  try {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/bs/mine?days=60', { headers: { authorization: 'Bearer ' + jwt.sign({ userId: 'host1' }, process.env.JWT_SECRET) } });
    assert.strictEqual((await r.json()).broadcasts.length, 1, 'still shown: caps are off');
    assert.deepStrictEqual(notes.map((n) => n.slice(0, 2)), [['host1', 'analyticsDays']]);
    assert.ok(notes[0][2] >= 20);
  } finally { server.close(); }
});
