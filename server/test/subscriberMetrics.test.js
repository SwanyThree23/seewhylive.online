'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var sm = require('../lib/subscriberMetrics');

var DAY = 86400000, M = sm.MONTH, NOW = Date.UTC(2026, 11, 18);
function sub(tier, cents, startDaysAgo, opts) {
  opts = opts || {};
  return { tier: tier, amount_cents: cents, status: opts.status || 'active', cancel_at_period_end: opts.cancelling ? 1 : 0,
    created_at: NOW - startDaysAgo * DAY, updated_at: opts.endDaysAgo != null ? NOW - opts.endDaysAgo * DAY : NOW - startDaysAgo * DAY };
}

test('recurring revenue, at-risk and tiers', function () {
  var r = sm.compute([
    sub('fan', 500, 100), sub('supporter', 1000, 50), sub('supporter', 1000, 20, { cancelling: true }),
    sub('fan', 500, 90, { status: 'cancelled', endDaysAgo: 10 }),
  ], { now: NOW, collectedCents: 9000 });
  assert.strictEqual(r.activeCount, 3);
  assert.strictEqual(r.cancellingCount, 1);
  assert.strictEqual(r.mrrCents, 2500);
  assert.strictEqual(r.atRiskCents, 1000);
  assert.deepStrictEqual(r.tiers.map(function (t) { return [t.tier, t.active, t.mrrCents]; }), [['supporter', 2, 2000], ['fan', 1, 500]]);
  assert.strictEqual(r.ltv.collectedPerSubscriberCents, 2250);
});

test('churn per 30 days: ended ÷ active at the start', function () {
  var rows = [];
  for (var i = 0; i < 10; i++) rows.push(sub('fan', 500, 200));                                     // 10 long-time subs
  rows.push(sub('fan', 500, 200, { status: 'cancelled', endDaysAgo: 5 }));                           // one more, ended this month
  rows.push(sub('fan', 500, 200, { status: 'ended', endDaysAgo: 40 }));                              // ended last month
  rows.push(sub('fan', 500, 10, { status: 'cancelled', endDaysAgo: 2 }));                            // joined and left this month
  var r = sm.compute(rows, { now: NOW, months: 3 });
  var last = r.windows[2], prev = r.windows[1];
  assert.strictEqual(last.activeAtStart, 11);
  assert.strictEqual(last.ended, 2);          // counted in the ended column…
  assert.strictEqual(last.churnPct, 9.1);     // …but churn is 1 of the 11 who were there at the start
  assert.strictEqual(last.started, 1);
  assert.strictEqual(prev.activeAtStart, 12); assert.strictEqual(prev.churnPct, 8.3);
  assert.ok(r.churnPct > 0);
  assert.strictEqual(r.ltv.projectedCents, Math.round(500 / (r.churnPct / 100)));
});

test('cohorts by join month, and an empty creator', function () {
  var rows = [sub('fan', 500, 3), sub('fan', 500, 4, { status: 'cancelled', endDaysAgo: 1 }), sub('fan', 500, 33)];
  var r = sm.compute(rows, { now: NOW });
  var dec = r.cohorts.filter(function (c) { return c.month === '2026-12'; })[0];
  assert.deepStrictEqual([dec.joined, dec.stillActive, dec.retainedPct], [2, 1, 50]);
  var empty = sm.compute([], { now: NOW });
  assert.strictEqual(empty.mrrCents, 0); assert.strictEqual(empty.churnPct, null); assert.strictEqual(empty.ltv.projectedCents, null);
  assert.strictEqual(empty.windows.length, 6);
});

test('reads SQLite: only this creator, refunds already netted', function () {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE subscriptions (id TEXT, subscriber_id TEXT, creator_id TEXT, tier TEXT, amount_cents INTEGER, status TEXT, stripe_subscription_id TEXT, current_period_end INTEGER, created_at INTEGER, updated_at INTEGER, cancel_at_period_end INTEGER DEFAULT 0);" +
    "CREATE TABLE creator_earnings (id TEXT, creator_id TEXT, payment_type TEXT, amount_cents INTEGER);");
  db.prepare("INSERT INTO subscriptions VALUES ('a','f1','c1','fan',500,'active',null,null,?,?,0)").run(NOW - 40 * DAY, NOW - 40 * DAY);
  db.prepare("INSERT INTO subscriptions VALUES ('b','f2','c2','fan',500,'active',null,null,?,?,0)").run(NOW - 40 * DAY, NOW - 40 * DAY);
  db.exec("INSERT INTO creator_earnings VALUES ('e1','c1','subscription',1000),('e2','c1','subscription',-500),('e3','c1','tip',9999),('e4','c2','subscription',700)");
  var r = sm.forCreator(db, 'c1', { now: NOW });
  assert.strictEqual(r.everCount, 1); assert.strictEqual(r.collectedCents, 500);
});
