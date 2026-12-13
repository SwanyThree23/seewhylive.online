'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ra = require('../lib/replayActivity');

test('parseWindow validates and clamps', function() {
  assert.strictEqual(ra.parseWindow({}), null);
  assert.strictEqual(ra.parseWindow({ from: '100', to: '50' }), null);
  var w = ra.parseWindow({ from: '1000', to: String(1000 + ra.MAX_WINDOW_SECS * 2), buckets: '999' });
  assert.strictEqual(w.to - w.from, ra.MAX_WINDOW_SECS);
  assert.strictEqual(w.buckets, 120);
  assert.strictEqual(ra.parseWindow({ from: '1', to: '2', buckets: '1' }).buckets, 10);
});

test('bucketize counts inside the window only', function() {
  var out = ra.bucketize([0, 5, 10, 99, 100, 150], [50, 51], 0, 100, 10);
  assert.strictEqual(out.buckets.length, 10);
  assert.deepStrictEqual(out.buckets[0], { chat: 2, gifts: 0 });
  assert.deepStrictEqual(out.buckets[1], { chat: 1, gifts: 0 });
  assert.deepStrictEqual(out.buckets[5], { chat: 0, gifts: 2 });
  assert.strictEqual(out.buckets[9].chat, 2); // 99 and 100 (edge) land in the last bucket
});

test('peaks are spaced, ordered by time and labeled', function() {
  var chat = []; for (var i = 0; i < 20; i++) chat.push(10);
  chat.push(11); chat.push(85);
  var out = ra.bucketize(chat, [60, 61, 62], 0, 100, 10);
  var offsets = out.peaks.map(function(p) { return p.offset; });
  assert.deepStrictEqual(offsets, [10, 60]);
  assert.strictEqual(out.peaks[0].kind, 'chat');
  assert.strictEqual(out.peaks[1].kind, 'gifts');
  out.peaks.forEach(function(p) { assert.deepStrictEqual(Object.keys(p).sort(), ['chat', 'gifts', 'kind', 'offset']); });
});

test('index.js route returns counts only and blocks private rooms', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var route = src.slice(src.indexOf("app.get('/api/replay/activity'"));
  route = route.slice(0, route.indexOf('\n});'));
  assert.match(route, /roomPrivateMap\.has\(roomId\)/);
  assert.match(route, /SELECT ts FROM chat_history/);
  assert.match(route, /SELECT ts FROM gifts/);
  assert.doesNotMatch(route, /SELECT (?!ts FROM)/); // only timestamps leave the DB
  assert.ok(src.indexOf("var replayActivity = require('./lib/replayActivity')") < src.indexOf('replayActivity.parseWindow('));
});

test('moments: offsets from window start, hide socket ids and auto labels', function() {
  var out = ra.moments([
    { id: 'a', ts: 1100, label: '✂️ Clipped by Lea', marked_by: 'Lea' },
    { id: 'b', ts: 1500, label: 'Big drop', marked_by: 'AbCdEfGhIjKlMnOpQrSt' },
    { id: 'c', ts: 900, label: null, marked_by: null }
  ], 1000);
  assert.deepStrictEqual(out[0], { id: 'a', offset: 100, label: null, by: 'Lea' });
  assert.deepStrictEqual(out[1], { id: 'b', offset: 500, label: 'Big drop', by: null });
  assert.strictEqual(out[2].offset, 0);
});

test('index.js moments route blocks private rooms and selects no user ids', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var route = src.slice(src.indexOf("app.get('/api/replay/moments'"));
  route = route.slice(0, route.indexOf('\n});'));
  assert.match(route, /roomPrivateMap\.has\(roomId\)/);
  assert.match(route, /SELECT id, ts, label, marked_by FROM clip_markers/);
});

test('attendance: the biggest broadcast in the window, counts only', () => {
  const ra = require('../lib/replayActivity');
  assert.strictEqual(ra.attendance([]), null);
  assert.strictEqual(ra.attendance([{ unique_viewers: 0, peak_viewers: 0 }]), null);
  assert.deepStrictEqual(ra.attendance([{ unique_viewers: 269, peak_viewers: 80 }, { unique_viewers: 12, peak_viewers: 9 }]), { wereThere: 269, peak: 80 });
  // never fewer "were there" than were watching at once
  assert.deepStrictEqual(ra.attendance([{ unique_viewers: 3, peak_viewers: 5 }]), { wereThere: 5, peak: 5 });
});
