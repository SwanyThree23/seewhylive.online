'use strict';
// Creator dashboard: calendar-month switcher and the per-stream sparkline.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var Database = require('better-sqlite3');
var cd = require('../lib/creatorDashboard');

var DAY = 86400000;
var NOW = Date.UTC(2026, 11, 12, 15, 0, 0); // Dec 12 2026, 15:00 UTC
var libP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'earnings.js')).href);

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

test('month windows follow the creator\'s calendar', function() {
  assert.deepStrictEqual(cd.monthWindow('2026-11', 0), { since: Date.UTC(2026, 10, 1), until: Date.UTC(2026, 11, 1) });
  // New York (UTC-5 in winter → getTimezoneOffset() = 300): local midnight is 05:00 UTC.
  assert.deepStrictEqual(cd.monthWindow('2026-12', 300), { since: Date.UTC(2026, 11, 1, 5), until: Date.UTC(2027, 0, 1, 5) });
  assert.strictEqual(cd.monthWindow('2026-13', 0), null);
  assert.strictEqual(cd.monthWindow('junk', 0), null);
  assert.strictEqual(cd.monthKey(Date.UTC(2026, 11, 1, 3), 300), '2026-11', '3am UTC Dec 1 is still Nov 30 in New York');
  assert.strictEqual(cd.monthKey(Date.UTC(2026, 11, 1, 3), 0), '2026-12');
  // Absurd offsets are ignored rather than shifting by days.
  assert.deepStrictEqual(cd.monthWindow('2026-11', 99999), cd.monthWindow('2026-11', 0));
});

test('month mode: only that month, a day per date, last month for comparison, months list', function() {
  var db = setup();
  db.add('me', 'a', 'tip', 1000, Date.UTC(2026, 10, 30, 23));   // Nov 30
  db.add('me', 'b', 'tip', 2000, Date.UTC(2026, 11, 1, 1));     // Dec 1
  db.add('me', 'b', 'gift', 500, Date.UTC(2026, 11, 10, 12));   // Dec 10
  db.add('me', 'z', 'tip', 400, Date.UTC(2026, 7, 3));          // Aug 3
  var dec = cd.earnings(db, 'me', { now: NOW, month: '2026-12', tz: 0 });
  assert.strictEqual(dec.month, '2026-12');
  assert.strictEqual(dec.totals.creatorCents, 1800 + 450);
  assert.deepStrictEqual(dec.streams.map(function(s) { return s.streamId; }), ['b']);
  assert.strictEqual(dec.daily.length, 12, 'Dec 1 → today, not the whole month');
  assert.strictEqual(dec.daily[0].day, Date.UTC(2026, 11, 1));
  assert.strictEqual(dec.daily[0].creatorCents, 1800);
  assert.deepStrictEqual(dec.previous, { month: '2026-11', creatorCents: 900 });
  assert.deepStrictEqual(dec.months, ['2026-12', '2026-11', '2026-10', '2026-09', '2026-08']);
  var nov = cd.earnings(db, 'me', { now: NOW, month: '2026-11', tz: 0 });
  assert.strictEqual(nov.daily.length, 30);
  assert.strictEqual(nov.totals.creatorCents, 900);
  // In New York, the Dec 1 01:00 UTC tip happened on Nov 30.
  var nyNov = cd.earnings(db, 'me', { now: NOW, month: '2026-11', tz: 300 });
  assert.strictEqual(nyNov.totals.creatorCents, 900 + 1800);
  assert.strictEqual(nyNov.daily[29].day, Date.UTC(2026, 10, 30));
  assert.strictEqual(nyNov.daily[29].creatorCents, 900 + 1800);
  // Rolling mode is unchanged and has no comparison.
  var rolling = cd.earnings(db, 'me', { now: NOW, days: 30 });
  assert.strictEqual(rolling.month, null);
  assert.strictEqual(rolling.previous, null);
  assert.strictEqual(rolling.totals.creatorCents, 900 + 1800 + 450);
});

test('a new creator gets just the current month', function() {
  var db = setup();
  assert.deepStrictEqual(cd.earnings(db, 'me', { now: NOW }).months, ['2026-12']);
});

test('sparkline: the stream\'s timeline in equal slices', function() {
  assert.deepStrictEqual(cd.sparkFor([{ at: 0, c: 5 }, { at: 50, c: 3 }, { at: 100, c: 2 }], 0, 100).length, cd.SPARK_BUCKETS);
  var s = cd.sparkFor([{ at: 0, c: 5 }, { at: 50, c: 3 }, { at: 100, c: 2 }], 0, 100);
  assert.strictEqual(s[0], 5);
  assert.strictEqual(s[6], 3);
  assert.strictEqual(s[11], 2, 'the last moment lands in the last slice');
  assert.deepStrictEqual(cd.sparkFor([{ at: 7, c: 4 }], 7, 7).slice(-1), [4], 'zero-length span');

  var db = setup();
  var start = NOW - 3 * 3600000;
  db.prepare('INSERT INTO rooms VALUES (?,?,?,?)').run('r1', 'me', start / 1000, (start + 2 * 3600000) / 1000);
  db.add('me', 'r1', 'tip', 1000, start + 10 * 60000);
  db.add('me', 'r1', 'gift', 2000, start + 110 * 60000);
  var e = cd.earnings(db, 'me', { now: NOW, days: 7 });
  var row = e.streams[0];
  assert.strictEqual(row.spark.length, 12);
  assert.strictEqual(row.spark.reduce(function(a, b) { return a + b; }, 0), row.creatorCents, 'slices add up to the row');
  assert.strictEqual(row.spark[1], 900, '10 min into a 2 h stream = second 10-min slice');
  assert.strictEqual(row.spark[11], 1800);
  db.add('me', null, 'subscription', 500, NOW - 3600000);
  var e2 = cd.earnings(db, 'me', { now: NOW, days: 7 });
  var unattributed = e2.streams.filter(function(s) { return !s.streamId; })[0];
  assert.strictEqual(unattributed.spark, undefined);
});

test('client helpers: month label, stepping, delta, query, spark paths', async function() {
  var m = await libP;
  assert.strictEqual(m.monthLabel('2026-11', 'en-US'), 'November 2026');
  assert.strictEqual(m.monthLabel('bad'), '');
  var months = ['2026-12', '2026-11', '2026-10'];
  assert.deepStrictEqual(m.monthStep(months, '2026-12'), { older: '2026-11', newer: null });
  assert.deepStrictEqual(m.monthStep(months, '2026-11'), { older: '2026-10', newer: '2026-12' });
  assert.deepStrictEqual(m.monthStep(months, '2026-10'), { older: null, newer: '2026-11' });
  assert.strictEqual(m.deltaText(2500, { month: '2026-11', creatorCents: 1300 }, 'en-US'), '+$12.00 vs November');
  assert.strictEqual(m.deltaText(1000, { month: '2026-11', creatorCents: 1350 }, 'en-US'), '-$3.50 vs November');
  assert.strictEqual(m.deltaText(5, { month: '2026-11', creatorCents: 5 }, 'en-US'), 'Same as November');
  assert.strictEqual(m.deltaText(5, null), '');
  assert.strictEqual(m.dashboardQuery({ month: '2026-11' }, 300), 'month=2026-11&tz=300');
  assert.strictEqual(m.dashboardQuery({ days: 7 }, -60), 'days=7&tz=-60');
  var p = m.sparkPaths([0, 5, 10, 0], 84, 22);
  assert.match(p.line, /^M0 20 L28 11 L56 2 L84 20$/);
  assert.match(p.area, / Z$/);
  assert.deepStrictEqual(p.peak, { x: 56, y: 2, cents: 10, index: 2 });
  assert.strictEqual(m.sparkPaths([3], 84, 22), null);
  assert.strictEqual(m.sparkPaths([0, 0, 0], 84, 22).peak, null);
});

test('route passes month and tz; panel shows the switcher and sparklines', function() {
  var routes = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  assert.match(routes, /cd\.earnings\(getRoutesDb\(\), creatorId, \{ days: req\.query\.days, month: req\.query\.month, tz: req\.query\.tz \}\)/);
  var panel = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'components', 'creator', 'EarningsPanel.jsx'), 'utf8');
  assert.match(panel, /<MonthSwitcher /);
  assert.match(panel, /s\.spark && <StreamSpark values=\{s\.spark\} \/>/);
  assert.match(panel, /dashboardQuery\(period, tz\)/);
  assert.match(panel, /aria-label=\{label\}/);
});
