'use strict';
// Creator dashboard: earnings per stream/type/day and Stripe payouts.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var Database = require('better-sqlite3');
var cd = require('../lib/creatorDashboard');

var DAY = 86400000;
var NOW = Date.UTC(2026, 11, 12, 15, 0, 0);
function setup() {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE creator_earnings (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, stream_id TEXT, payment_type TEXT NOT NULL, amount_cents INTEGER NOT NULL, creator_cents INTEGER NOT NULL, platform_cents INTEGER NOT NULL, note TEXT, created_at INTEGER NOT NULL)");
  db.exec('CREATE TABLE rooms (room_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER, ended_at INTEGER)');
  var n = 0;
  db.add = function(who, stream, type, cents, at) {
    var c = Math.floor(cents * 0.9);
    db.prepare('INSERT INTO creator_earnings VALUES (?,?,?,?,?,?,?,?,?)').run('e' + (n++), who, stream, type, cents, c, cents - c, null, at);
  };
  return db;
}

test('totals, types and per-stream rows add up; payouts and other creators are excluded', function() {
  var db = setup();
  db.prepare('INSERT INTO rooms VALUES (?,?,?,?)').run('r1', 'me', (NOW - 2 * DAY) / 1000, (NOW - 2 * DAY + 80 * 60000) / 1000);
  db.add('me', 'r1', 'tip', 500, NOW - 2 * DAY);
  db.add('me', 'r1', 'gift', 1000, NOW - 2 * DAY + 1000);
  db.add('me', 'r2', 'paywall', 300, NOW - DAY);
  db.add('me', null, 'subscription', 999, NOW - 3 * DAY);
  db.add('me', 'r1', 'payout', 5000, NOW - DAY);
  db.add('other', 'r1', 'tip', 10000, NOW - DAY);
  db.add('me', 'old', 'tip', 700, NOW - 40 * DAY);
  var e = cd.earnings(db, 'me', { now: NOW, days: 30 });
  assert.deepStrictEqual(e.totals, { count: 4, grossCents: 2799, creatorCents: 450 + 900 + 270 + 899, platformCents: 50 + 100 + 30 + 100 });
  assert.deepStrictEqual(e.byType, { tip: 450, gift: 900, subscription: 899, paywall: 270, song: 0 });
  assert.deepStrictEqual(e.streams.map(function(s) { return s.streamId; }), ['r2', 'r1', null], 'newest first, unattributed kept');
  var r1 = e.streams[1];
  assert.deepStrictEqual([r1.grossCents, r1.creatorCents, r1.platformCents, r1.count], [1500, 1350, 150, 2]);
  assert.deepStrictEqual(r1.byType, { tip: 450, gift: 900, paywall: 0, subscription: 0 });
  assert.strictEqual(r1.startedAt, NOW - 2 * DAY, 'room seconds -> ms');
  assert.strictEqual(r1.endedAt - r1.startedAt, 80 * 60000);
  var sum = e.streams.reduce(function(a, s) { return a + s.creatorCents; }, 0);
  assert.strictEqual(sum, e.totals.creatorCents);
  assert.strictEqual(e.daily.length, 31);
  assert.strictEqual(e.daily.reduce(function(a, d) { return a + d.creatorCents; }, 0), e.totals.creatorCents);
  assert.strictEqual(cd.earnings(db, 'me', { now: NOW, days: 90 }).totals.count, 5);
  assert.strictEqual(cd.earnings(db, 'me', { now: NOW, days: 'x' }).days, 30);
  assert.strictEqual(cd.earnings(db, 'me', { now: NOW, days: 9999 }).days, 365);
});

test('payouts: not connected, no Stripe, Stripe down, and a real answer', async function() {
  assert.deepStrictEqual(await cd.payouts({}, null), { connected: false });
  assert.deepStrictEqual(await cd.payouts(null, 'acct_1'), { connected: true, available: false, reason: 'payments-not-configured' });
  var down = { balance: { retrieve: async function() { throw new Error('boom'); } }, payouts: { list: async function() { return { data: [] }; } } };
  assert.deepStrictEqual(await cd.payouts(down, 'acct_1'), { connected: true, available: false, reason: 'stripe-unavailable' });
  var seen = [];
  var ok = {
    balance: { retrieve: async function(p, h) { seen.push(h); return { available: [{ amount: 1200, currency: 'usd' }, { amount: 5, currency: 'eur' }], pending: [{ amount: 300, currency: 'usd' }] }; } },
    payouts: { list: async function(p, h) { seen.push(h); return { data: [{ id: 'po_1', amount: 4500, currency: 'usd', status: 'paid', arrival_date: 1765500000, created: 1765400000 }] }; } }
  };
  var out = await cd.payouts(ok, 'acct_1');
  assert.deepStrictEqual(seen, [{ stripeAccount: 'acct_1' }, { stripeAccount: 'acct_1' }], 'always the creator’s own account');
  assert.deepStrictEqual(out.balance, { availableCents: 1200, pendingCents: 300 });
  assert.deepStrictEqual(out.payouts[0], { id: 'po_1', amountCents: 4500, currency: 'usd', status: 'paid', arrivalDate: 1765500000000, createdAt: 1765400000000 });
});

test('/users/me/earnings no longer reads a status column that does not exist', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  var r = src.slice(src.indexOf("router.get('/users/me/earnings'"), src.indexOf("router.get('/creator/dashboard'"));
  assert.ok(!/status\s*=\s*\?/.test(r));
  var sql = /prepare\(\n([\s\S]*?)\n\s*\)\.get/.exec(r)[1].replace(/'\s*\+\s*'/g, '').replace(/^\s*'|'\s*$/gm, '');
  var db = setup();
  db.add('me', 'r1', 'tip', 1000, NOW);
  db.add('me', null, 'payout', 300, NOW);
  assert.deepStrictEqual(db.prepare(sql).get('payout', 'payout', 'me'), { earned: 900, paid_out: 300 });
  var d = src.slice(src.indexOf("router.get('/creator/dashboard'"));
  d = d.slice(0, d.indexOf('\n});'));
  assert.match(d, /requireAuth/);
  assert.match(d, /stripe_account_id FROM user_profiles WHERE user_id = \?'\)\.get\(creatorId\)/, 'only the caller’s account');
});

test('dashboard text helpers', async function() {
  var e = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'earnings.js')).href);
  assert.strictEqual(e.money(123456), '$1,234.56');
  assert.strictEqual(e.money(-50), '-$0.50');
  assert.strictEqual(e.money(null), '$0.00');
  assert.strictEqual(e.streamLabel({ streamId: null }), 'Not tied to a stream');
  assert.match(e.streamLabel({ streamId: 'r1', startedAt: NOW, endedAt: NOW + 80 * 60000 }, 'en-US'), /^Dec 12 · 1 h 20 min$/);
  assert.strictEqual(e.typeSummary({ tip: 450, gift: 0, paywall: 270 }), 'Tips $4.50 · Pay-per-view $2.70');
  assert.deepStrictEqual(e.dailyBars([{ day: 1, creatorCents: 0 }, { day: 2, creatorCents: 200 }, { day: 3, creatorCents: 100 }]).map(function(b) { return b.h; }), [0, 1, 0.5]);
  assert.deepStrictEqual(e.dailyBars([{ day: 1, creatorCents: 0 }]).map(function(b) { return b.h; }), [0]);
});
