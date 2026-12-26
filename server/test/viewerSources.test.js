'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var vs = require('../lib/viewerSources');

var ROOM = '2c5a971c-de8b-492a-af7d-8d2da88e9f32';

test('visits are counted by bucket, per host, with unknown values folded into "other"', function() {
  var t = Date.UTC(2026, 11, 20, 12);
  var S = vs.create({ db: new Database(':memory:'), now: function() { return t; } });
  S.record('host', ROOM, { source: 'youtube', device: 'phone', region: 'americas' });
  S.record('host', ROOM, { source: 'youtube', device: 'phone', region: 'americas' });
  S.record('host', ROOM, { source: 'tiktok', device: 'computer', region: 'europe' });
  S.record('host', ROOM, { source: 'https://evil.example/?a=1', device: 'toaster', region: 'mars' });
  assert.strictEqual(S.record('host', 'not-a-room', { source: 'x' }), false);
  var s = S.summary('host', 30);
  assert.strictEqual(s.total, 4);
  assert.deepStrictEqual(s.sources[0], { key: 'youtube', visits: 2 });
  assert.ok(s.sources.some(function(r) { return r.key === 'other' && r.visits === 1; }), 'unknown source → other');
  assert.ok(s.devices.some(function(r) { return r.key === 'computer' && r.visits === 2; }), 'unknown device → computer');
  assert.ok(s.regions.some(function(r) { return r.key === 'other'; }));
  assert.strictEqual(S.summary('someone-else', 30).total, 0);
  t += 40 * 86400000;
  assert.strictEqual(S.summary('host', 30).total, 0, 'outside the range');
  assert.strictEqual(S.summary('host', 90).total, 4);
  S.purgeUser('host');
  assert.strictEqual(S.summary('host', 365).total, 0);
});

test('only buckets are stored: no IP, link or user column', function() {
  var db = new Database(':memory:');
  vs.create({ db: db });
  var cols = db.prepare('PRAGMA table_info(viewer_sources)').all().map(function(c) { return c.name; });
  assert.deepStrictEqual(cols.sort(), ['day', 'device', 'host_id', 'region', 'room_id', 'source', 'visits']);
});

test('the server skips the host, rate-limits, and deletes with the account', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.post\('\/api\/rooms\/:roomId\/visit'/);
  assert.match(src, /String\(uid\) === String\(room\.hostUserId\)\) return res\.json\(\{ ok: true, counted: false \}\)/);
  assert.match(src, /hits\.length >= 20\) return res\.status\(429\)/);
  assert.match(src, /viewerSources\.purgeUser\(uid\)/);
  assert.match(src, /app\.get\('\/api\/me\/viewer-sources', requireAuth/);
});
