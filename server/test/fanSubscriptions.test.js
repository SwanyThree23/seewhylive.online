'use strict';
// Fans see their real subscriptions (the table the Stripe checkout webhook
// fills) and can cancel: renewal stops at Stripe, access runs to period end.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const fanSubs = require('../lib/fanSubscriptions');

function setup() {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE subscriptions (id TEXT PRIMARY KEY, subscriber_id TEXT NOT NULL, creator_id TEXT NOT NULL, tier TEXT NOT NULL, amount_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', stripe_subscription_id TEXT UNIQUE, current_period_end INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, cancel_at_period_end INTEGER NOT NULL DEFAULT 0)");
  const ins = db.prepare("INSERT INTO subscriptions VALUES (?, ?, ?, ?, ?, 'active', ?, NULL, 1, 1, 0)");
  ins.run('s1', 'fan', 'creator', 'supporter', 999, 'sub_123');
  ins.run('s2', 'other', 'creator', 'fan', 499, 'sub_456');
  ins.run('s3', 'fan', 'creator2', 'fan', 499, null);
  const calls = [];
  const stripe = { subscriptions: { update: async (id, o) => { calls.push([id, o]); return { id, cancel_at_period_end: true, current_period_end: 1900000000 }; } } };
  return { db, calls, s: fanSubs.create({ db, getStripe: () => stripe }) };
}

test('a fan lists their own subscriptions in the shape the pages read', () => {
  const { s } = setup();
  const mine = s.list({ me: 'fan', userId: 'fan' });
  assert.deepStrictEqual(mine.map((r) => r.id).sort(), ['s1', 's3']);
  const r = mine.find((x) => x.id === 's1');
  assert.strictEqual(r.tier_id, 'supporter');
  assert.strictEqual(r.tier_name, 'Supporter');
  assert.strictEqual(r.price, 9.99);
  assert.strictEqual(r.status, 'active');
});

test('privacy: not someone else\'s list; asking about a creator answers only for me', () => {
  const { s } = setup();
  assert.throws(() => s.list({ me: 'fan', userId: 'other' }), (e) => e.status === 403);
  assert.deepStrictEqual(s.list({ me: 'fan', creatorId: 'creator' }).map((r) => r.id), ['s1']);
  assert.strictEqual(s.list({ me: 'creator', creatorId: 'creator' }).length, 2);
});

test('cancel stops renewal at Stripe and keeps access to period end', async () => {
  const { s, calls } = setup();
  const r = await s.cancel('fan', 's1');
  assert.deepStrictEqual(calls, [['sub_123', { cancel_at_period_end: true }]]);
  assert.strictEqual(r.status, 'active');
  assert.strictEqual(r.cancel_at_period_end, true);
  assert.strictEqual(r.end_date, new Date(1900000000 * 1000).toISOString());
});

test('only the subscriber can cancel', async () => {
  const { s, calls } = setup();
  await assert.rejects(s.cancel('fan', 's2'), (e) => e.status === 404);
  await assert.rejects(s.cancel('creator', 's1'), (e) => e.status === 404);
  assert.strictEqual(calls.length, 0);
});

test('without a Stripe subscription it just ends', async () => {
  const { s, calls } = setup();
  const r = await s.cancel('fan', 's3');
  assert.strictEqual(r.status, 'cancelled');
  assert.strictEqual(calls.length, 0);
});

test('Stripe updates keep the cancel flag in step', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../moderation.js'), 'utf8');
  assert.match(src, /cancel_at_period_end = COALESCE\(\?, cancel_at_period_end\)/);
});
