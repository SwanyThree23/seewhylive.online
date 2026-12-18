'use strict';
var test = require('node:test');
var assert = require('node:assert');
var tl = require('../lib/presenceTimeline');

test('counts joins and leaves into 12 five-minute buckets', function () {
  var t = tl.create();
  var now = 1800000000000 + 2 * 60 * 1000; // two minutes into a bucket
  t.record('r', 'join', now - 1000);
  t.record('r', 'join', now - 2000);
  t.record('r', 'leave', now - 1000);
  t.record('r', 'join', now - 50 * 60 * 1000);
  t.record('r', 'join', now - 2 * 60 * 60 * 1000); // outside the hour
  t.record('r', 'bogus', now);
  t.record('other', 'join', now);
  var s = t.series('r', now);
  assert.strictEqual(s.length, 12);
  assert.deepStrictEqual([s[11].joins, s[11].leaves], [2, 1]);
  assert.strictEqual(s.reduce(function (a, b) { return a + b.joins; }, 0), 3);
  assert.ok(s[0].start < s[11].start);
});

test('sweep forgets quiet rooms', function () {
  var t = tl.create();
  t.record('r', 'join', 1000);
  t.sweep(1000 + tl.WINDOW_MS + 1);
  assert.strictEqual(t.size(), 0);
});
