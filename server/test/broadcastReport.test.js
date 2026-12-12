'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const url = require('url');
const load = () => import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'broadcastReport.js')).href);

test('numbers read the way people say them', async () => {
  const r = await load();
  assert.strictEqual(r.hours(0), '0');
  assert.strictEqual(r.hours(5400), '1.5');
  assert.strictEqual(r.hours(3600 * 1234), '1,234');
  assert.strictEqual(r.duration(42), '42s');
  assert.strictEqual(r.duration(605), '10m 05s');
  assert.strictEqual(r.duration(3 * 3600 + 7 * 60), '3h 07m');
  assert.strictEqual(r.minuteLabel(45), '45m');
  assert.strictEqual(r.minuteLabel(75), '1h 15m');
  assert.strictEqual(r.minuteLabel(120), '2h');
  assert.deepStrictEqual(r.health(null), { label: 'Not measured', level: 'none' });
  assert.strictEqual(r.health(95).level, 'good');
  assert.strictEqual(r.health(80).level, 'warning');
  assert.strictEqual(r.health(40).label, 'Poor · 40%');
  assert.strictEqual(r.sourceName('t.co'), 'X / Twitter');
  assert.strictEqual(r.sourceName('newsletter'), 'newsletter');
});

test('headline, history filter, totals, shares', async () => {
  const r = await load();
  const b = { peakViewers: 1200, uniqueViewers: 3000, watchSeconds: 7200, avgWatchSec: 90, chatMessages: 50, chatters: 7, follows: 3 };
  const h = r.headline(b);
  assert.deepStrictEqual(h.map((x) => x.value), ['1,200', '3,000', '2.0', '1m 30s', '50', '3']);
  assert.strictEqual(h[4].sub, '7 chatters');
  const now = 100 * 86400000;
  const list = [{ title: 'Friday Synth', startedAt: now - 86400000, watchSeconds: 3600, peakViewers: 9, chatMessages: 2, follows: 1 },
    { title: null, startedAt: now - 20 * 86400000, watchSeconds: 1800, peakViewers: 30, chatMessages: 5, follows: 0 }];
  assert.strictEqual(r.filterBroadcasts(list, 'synth', 0, now).length, 1);
  assert.strictEqual(r.filterBroadcasts(list, 'untitled', 0, now).length, 1);
  assert.strictEqual(r.filterBroadcasts(list, '', 7, now).length, 1);
  assert.deepStrictEqual(r.totals(list), { broadcasts: 2, watchSeconds: 5400, peak: 30, chat: 7, follows: 1 });
  assert.deepStrictEqual(r.shares([{ name: 'a', visits: 3 }, { name: 'b', visits: 1 }]).map((x) => x.pct), [75, 25]);
});

test('long shows are averaged into readable points; CSV escapes', async () => {
  const r = await load();
  const s = Array.from({ length: 600 }, (_, m) => ({ minute: m, viewers: m < 300 ? 10 : 20, chat: 1 }));
  const v = r.viewerSeries(s, 120);
  assert.strictEqual(v.length, 120);
  assert.strictEqual(v[0].viewers, 10);
  assert.strictEqual(v[0].chat, 5);
  assert.strictEqual(v[119].viewers, 20);
  assert.strictEqual(r.viewerSeries(s.slice(0, 3)).length, 3);
  const csv = r.toCsv([{ startedAt: 0, title: 'Hello, "world"', durationSec: 600, peakViewers: 1, uniqueViewers: 2, watchSeconds: 3600, avgWatchSec: 60, chatMessages: 0, chatters: 0, reactions: 0, follows: 0, healthPct: null }]);
  const row = csv.split('\n')[1];
  assert.ok(row.startsWith('1970-01-01T00:00:00.000Z,"Hello, ""world""",10,1,2,1.00,1.0,'));
  assert.ok(row.endsWith(','), 'unmeasured health is blank');
});

test('wiring: the report sits on Stream Analytics and reads the broadcast API', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'pages', 'StreamAnalytics.jsx'), 'utf8');
  assert.match(page, /import BroadcastReport from '\.\.\/components\/analytics\/BroadcastReport'/);
  assert.match(page, /<BroadcastReport \/>/);
  const c = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'components', 'analytics', 'BroadcastReport.jsx'), 'utf8');
  assert.match(c, /'\/broadcast-stats' \+ path/);
  assert.match(c, /status === 402/);
});
