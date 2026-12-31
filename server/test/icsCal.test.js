'use strict';
var test = require('node:test');
var assert = require('node:assert');
var ics = require('../lib/icsCal');

test('builds a valid calendar with escaped text, CRLF lines, a 1-hour slot and a 15-minute reminder', function () {
  var raw = ics.build([{ id: 'a1', title: 'Q&A; part 1, live', desc: 'Line one\nLine two', scheduled_at: 1767225600 }], { now: 1767000000000 });
  var out = raw.replace(/\r\n /g, '');
  assert.ok(out.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(out.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(out), 'every line ends with CRLF');
  assert.match(out, /SUMMARY:Q&A\\; part 1\\, live\r\n/);
  assert.match(out, /DTSTART:20260101T000000Z\r\n/);
  assert.match(out, /DTEND:20260101T010000Z\r\n/);
  assert.match(out, /DESCRIPTION:Line one\\nLine two\\n\\nWatch live: https:\/\/seewhylive\.online\//);
  assert.match(out, /TRIGGER:-PT15M/);
  assert.match(out, /UID:a1@seewhylive/);
});

test('long lines are folded at 75 bytes without splitting a character', function () {
  var long = 'DESCRIPTION:' + '🎤'.repeat(40);
  var f = ics.fold(long);
  f.split('\r\n').forEach(function (l) { assert.ok(Buffer.byteLength(l) <= 75); assert.ok(!l.includes('\uFFFD')); });
  assert.strictEqual(f.split('\r\n').map(function (l, i) { return i ? l.slice(1) : l; }).join(''), long);
});

test('week keeps only shows from about now through the next N days', function () {
  var now = 1767225600000, s = now / 1000;
  var rows = [{ id: 'old', scheduled_at: s - 86400 }, { id: 'soon', scheduled_at: s + 3600 }, { id: 'day6', scheduled_at: s + 6 * 86400 }, { id: 'later', scheduled_at: s + 9 * 86400 }];
  assert.deepStrictEqual(ics.week(rows, 7, now).map(function (r) { return r.id; }), ['soon', 'day6']);
  assert.deepStrictEqual(ics.week(rows, 14, now).map(function (r) { return r.id; }), ['soon', 'day6', 'later']);
});

test('skips rows without a time', function () {
  var out = ics.build([{ id: 'x', title: 'No time' }]);
  assert.ok(!out.includes('BEGIN:VEVENT'));
});
