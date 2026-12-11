'use strict';
// The watch page's waiting screen: cover art, title, countdown.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var Database = require('better-sqlite3');
var ew = require('../lib/embedWaiting');

var ROOM = '6990f5f2-4823-453e-a1fc-dc9d00000001';
var HOST = 'user-1';
var NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
var PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
var JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);

function setup() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE schedules (id TEXT PRIMARY KEY, title TEXT NOT NULL, scheduled_at INTEGER NOT NULL, created_at INTEGER, creator_id TEXT)');
  return { db: db, w: ew.create({ db: db, now: function() { return NOW; } }) };
}

test('nothing set: no title, no countdown, no cover', function() {
  var s = setup();
  assert.deepStrictEqual(s.w.waiting(ROOM, HOST), { title: null, startsAt: null, cover: null });
});

test('host title and start time win; bad times are refused', function() {
  var s = setup();
  s.db.prepare('INSERT INTO schedules VALUES (?,?,?,?,?)').run('a', 'Scheduled show', NOW + 7200000, NOW, HOST);
  assert.deepStrictEqual(s.w.set(ROOM, { title: '  Friday\n jam  ', startsAt: NOW + 3600000 }), { ok: true });
  assert.deepStrictEqual(s.w.waiting(ROOM, HOST), { title: 'Friday jam', startsAt: NOW + 3600000, cover: null });
  assert.ok(s.w.set(ROOM, { startsAt: NOW + 61 * 86400000 }).error);
  assert.ok(s.w.set(ROOM, { startsAt: NOW - 2 * 3600000 }).error);
  assert.ok(s.w.set(ROOM, { startsAt: 'soon' }).error);
  assert.strictEqual(s.w.set(ROOM, { title: 'x'.repeat(200) }).ok, true);
  assert.strictEqual(s.w.settings(ROOM).title.length, 80);
});

test('no start time here: the next scheduled stream (seconds or ms rows)', function() {
  var s = setup();
  var ins = s.db.prepare('INSERT INTO schedules VALUES (?,?,?,?,?)');
  ins.run('past', 'Old', NOW - 1000, NOW, HOST);
  ins.run('far', 'Far', NOW + 90 * 86400000, NOW, HOST);
  ins.run('sec', 'In seconds', Math.floor((NOW + 5400000) / 1000), NOW, HOST);
  ins.run('ms', 'In ms', NOW + 9000000, NOW, HOST);
  ins.run('other', 'Someone else', NOW + 60000, NOW, 'user-2');
  assert.deepStrictEqual(s.w.waiting(ROOM, HOST), { title: 'In seconds', startsAt: NOW + 5400000, cover: null });
  s.w.set(ROOM, { title: 'My title' });
  assert.strictEqual(s.w.waiting(ROOM, HOST).title, 'My title');
  assert.strictEqual(s.w.waiting(ROOM, null).startsAt, null);
});

test('cover: only real JPEG/PNG/WebP under 600 KB; served back as stored', function() {
  var s = setup();
  assert.ok(s.w.setCover(ROOM, 'data:image/svg+xml;base64,PHN2Zz4=').error);
  assert.ok(s.w.setCover(ROOM, 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>....').toString('base64')).error);
  assert.ok(s.w.setCover(ROOM, 'data:image/jpeg;base64,' + Buffer.concat([JPG, Buffer.alloc(ew.MAX_COVER_BYTES)]).toString('base64')).error);
  assert.ok(s.w.setCover(ROOM, 'https://evil.example/x.png').error);
  assert.deepStrictEqual(s.w.setCover(ROOM, 'data:image/jpeg;base64,' + PNG.toString('base64')), { ok: true }, 'type comes from the bytes');
  var c = s.w.cover(ROOM);
  assert.strictEqual(c.mime, 'image/png');
  assert.ok(c.buf.equals(PNG));
  assert.strictEqual(s.w.waiting(ROOM, HOST).cover, '/api/embed/cover/' + ROOM + '?v=' + NOW);
  s.w.clearCover(ROOM);
  assert.strictEqual(s.w.cover(ROOM), null);
  assert.strictEqual(s.w.waiting(ROOM, HOST).cover, null);
});

test('routes: info only shows waiting after the gate; cover follows the gate; settings are host-only', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var info = src.slice(src.indexOf("app.get('/api/embed/info/:roomId'"));
  info = info.slice(0, info.indexOf('\n});'));
  assert.ok(info.indexOf("reason: 'gated'") < info.indexOf('embedWaiting.waiting('), 'gated rooms say nothing more');
  assert.match(info, /waiting: \(live \|\| hlsFresh\) \? null : embedWaiting\.waiting\(roomId, _whipHostOf\(roomId\)\)/);
  var cover = src.slice(src.indexOf("app.get('/api/embed/cover/:roomId'"));
  cover = cover.slice(0, cover.indexOf('\n});'));
  assert.match(cover, /_isRoomGated\(roomId\) && !p && !_userMayWatch/);
  assert.match(cover, /X-Content-Type-Options', 'nosniff'/);
  ["app.get('/api/embed/waiting/:roomId', requireAuth", "app.put('/api/embed/waiting/:roomId', requireAuth",
   "app.put('/api/embed/waiting/:roomId/cover', requireAuth", "app.delete('/api/embed/waiting/:roomId/cover', requireAuth"].forEach(function(r) {
    var i = src.indexOf(r);
    assert.ok(i > 0, r);
    assert.match(src.slice(i, i + 200), /_waitingHost\(req, res\)/);
  });
  assert.match(src, /function _waitingHost[\s\S]{0,200}_whipHostOf\(roomId\) !== userId\)/);
});

test('countdown text and editor helpers', async function() {
  var o = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'embed', 'options.js')).href);
  assert.strictEqual(o.countdownText(null, NOW), '');
  assert.strictEqual(o.countdownText(NOW, NOW), 'Starting soon');
  assert.strictEqual(o.countdownText(NOW + 245000, NOW), 'Starts in 04:05');
  assert.strictEqual(o.countdownText(NOW + 3723000, NOW), 'Starts in 1:02:03');
  assert.strictEqual(o.countdownText(NOW + 2 * 86400000 + 3 * 3600000 + 5000, NOW), 'Starts in 2d 3h');
  var w = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'watchLink.js')).href);
  var local = w.toLocalInput(NOW);
  assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.strictEqual(w.fromLocalInput(local), NOW);
  assert.strictEqual(w.fromLocalInput(''), null);
  assert.strictEqual(w.toLocalInput(null), '');
  assert.deepStrictEqual(w.fitWithin(4000, 3000, 1280, 720), { w: 960, h: 720 });
  assert.deepStrictEqual(w.fitWithin(640, 360, 1280, 720), { w: 640, h: 360 });
});
