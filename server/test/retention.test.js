'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');

function load() { return import(url.pathToFileURL(path.join(__dirname, '../../frontend/src/retention.js')).href); }

var S = [
  { minute: 0, viewers: 10, leaves: 0 }, { minute: 1, viewers: 40, leaves: 1 },
  { minute: 2, viewers: 28, leaves: 12, chat: 3 }, { minute: 3, viewers: 30, leaves: 2 },
  { minute: 4, viewers: 24, leaves: 6 }, { minute: 5, viewers: 0, leaves: 24 },
];

test('biggest drops first', async function() {
  var r = await load();
  var d = r.dropMoments(S, 3);
  assert.deepStrictEqual(d.map(function(x) { return x.minute; }), [5, 2, 4]);
  assert.deepStrictEqual(d[1], { minute: 2, leaves: 12, viewersBefore: 40, pct: 30, chat: 3 });
  assert.strictEqual(d[0].pct, 100);
  assert.strictEqual(d[2].pct, 20);
  assert.deepStrictEqual(r.dropMoments([], 3), []);
  assert.deepStrictEqual(r.dropMoments(null), []);
});

test('a drop larger than the last sample is capped at 100%', async function() {
  var r = await load();
  var d = r.dropMoments([{ minute: 0, viewers: 2 }, { minute: 1, viewers: 0, leaves: 5 }], 1);
  assert.strictEqual(d[0].pct, 100);
});

test('stream clock and chart points', async function() {
  var r = await load();
  assert.strictEqual(r.streamClock(0), '0:00');
  assert.strictEqual(r.streamClock(12), '12:00');
  assert.strictEqual(r.streamClock(65), '1:05:00');
  var p = r.viewerPoints(S, 100, 50);
  assert.strictEqual(p.length, 6);
  assert.deepStrictEqual([p[0].x, p[5].x], [0, 100]);
  assert.strictEqual(p[1].y, 0);        // the peak touches the top
  assert.strictEqual(p[5].y, 50);       // zero sits on the baseline
  assert.deepStrictEqual(r.viewerPoints([], 100, 50), []);
});

test('headline and marks only count what the stream reached', async function() {
  var r = await load();
  var sw = [{ minutes: 1, pct: 80 }, { minutes: 5, pct: 42 }, { minutes: 10, pct: 20 }, { minutes: 60, pct: 0 }];
  assert.strictEqual(r.headline({ durationSec: 1800, stillWatching: sw }), '42% of viewers stayed past 5 minutes');
  assert.strictEqual(r.headline({ durationSec: 240, stillWatching: sw }), '80% of viewers stayed past 1 minute');
  assert.deepStrictEqual(r.reachableMarks({ durationSec: 700, stillWatching: sw }).map(function(x) { return x.minutes; }), [1, 5, 10]);
  assert.strictEqual(r.headline({ durationSec: 30, stillWatching: sw }), '');
  assert.strictEqual(r.headline(null), '');
});
