'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var iso = require('../lib/isoRecorder');

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'iso-test-')); }
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
var quiet = { info: function() {}, warn: function() {}, error: function() {} };
var noMs = { getRoomProducers: function() { return []; }, getOrCreateRouter: function() { throw new Error('no router in unit test'); } };

test('sweep uploads chunks a crash left behind, and only well-formed ones', async function() {
  var dir = tmp();
  var g = path.join(dir, 'room1', '2026-01-01T00-00-00-abc123', 'guest-1');
  fs.mkdirSync(g, { recursive: true });
  fs.writeFileSync(path.join(g, 'take1-0000.mkv'), 'aaaa');
  fs.writeFileSync(path.join(g, 'take1-0001.mkv'), 'bb');
  fs.writeFileSync(path.join(g, 'take1.csv'), 'x');
  fs.writeFileSync(path.join(g, 'evil.mkv'), 'x');
  fs.mkdirSync(path.join(dir, '..bad'), { recursive: true });
  var uploaded = [], chunks = [];
  var r = iso.create({ mediasoup: noMs, rtp: {}, dir: dir, logger: quiet,
    upload: function(local, key) { uploaded.push(key); return Promise.resolve({ storage: 'supabase' }); },
    onChunk: function(c) { chunks.push(c); } });
  assert.strictEqual(r.sweep(), 2);
  await wait(20);
  assert.deepStrictEqual(uploaded.sort(), ['room1/2026-01-01T00-00-00-abc123/guest-1/take1-0000.mkv', 'room1/2026-01-01T00-00-00-abc123/guest-1/take1-0001.mkv']);
  assert.ok(chunks.every(function(c) { return c.status === 'uploaded' && c.storage === 'supabase' && c.roomId === 'room1' && c.guestId === 'guest-1'; }));
  assert.deepStrictEqual(chunks.map(function(c) { return c.bytes; }).sort(), [2, 4]);
});

test('uploads are retried, then kept locally and reported as failed', async function() {
  var dir = tmp();
  var g = path.join(dir, 'r', 's', 'g');
  fs.mkdirSync(g, { recursive: true });
  fs.writeFileSync(path.join(g, 'take1-0000.mkv'), 'x');
  fs.writeFileSync(path.join(g, 'take2-0000.mkv'), 'y');
  var calls = {};
  var chunks = [];
  var r = iso.create({ mediasoup: noMs, rtp: {}, dir: dir, logger: quiet, retryDelays: [5, 5],
    upload: function(local, key) {
      calls[key] = (calls[key] || 0) + 1;
      // take1: fails twice then works; take2: always fails
      if (/take1/.test(key) && calls[key] > 2) return Promise.resolve({ storage: 'supabase' });
      return Promise.reject(new Error('503'));
    },
    onChunk: function(c) { chunks.push(c.key.split('/').pop() + ':' + c.status + ':' + c.storage); } });
  r.sweep();
  await wait(100);
  assert.deepStrictEqual(chunks.sort(), ['take1-0000.mkv:uploaded:supabase', 'take2-0000.mkv:failed:local']);
  assert.strictEqual(calls['r/s/g/take2-0000.mkv'], 3);
});

test('sessions: start is idempotent, guests without media get no take, stop ends it', async function() {
  var r = iso.create({ mediasoup: noMs, rtp: {}, dir: tmp(), logger: quiet, upload: function() { return Promise.resolve({}); } });
  assert.throws(function() { r.start('bad/room'); });
  var s1 = r.start('room-a', 'host-1');
  assert.strictEqual(r.start('room-a', 'someone-else'), s1);
  assert.ok(r.isActive('room-a'));
  r.ensureGuest('room-a', 'g1', 'Guesty');
  r.ensureGuest('room-a', '../etc', 'nope');
  r.ensureGuest('room-b', 'g2', 'not recording');
  await wait(1700);
  var st = r.status('room-a');
  assert.strictEqual(st.active, true);
  assert.deepStrictEqual(st.guests.map(function(g) { return [g.guestId, g.name, g.recording, g.takes]; }), [['g1', 'Guesty', false, 0]]);
  assert.deepStrictEqual(r.status('room-b'), { active: false });
  var done = await r.stop('room-a');
  assert.strictEqual(done.sessionId, s1.sessionId);
  assert.ok(!r.isActive('room-a'));
});

test('current producers: camera and mic only (no program or screen), latest wins', function() {
  var prods = [
    { producerId: 'a1', guestId: 'g', kind: 'audio', appData: {} },
    { producerId: 'v1', guestId: 'g', kind: 'video', appData: {} },
    { producerId: 'scr', guestId: 'g', kind: 'video', appData: { source: 'screen' } },
    { producerId: 'prog', guestId: 'g', kind: 'video', appData: { source: 'program' } },
    { producerId: 'v2', guestId: 'g', kind: 'video', appData: {} },
    { producerId: 'other', guestId: 'h', kind: 'audio', appData: {} }
  ];
  var r = iso.create({ mediasoup: { getRoomProducers: function() { return prods; } }, rtp: {}, dir: tmp(), logger: quiet, upload: function() {} });
  assert.deepStrictEqual(r._currentProducers('room', 'g'), { audio: 'a1', video: 'v2' });
  assert.deepStrictEqual(r._currentProducers('room', 'nobody'), { audio: null, video: null });
});

test('index.js: host-only controls, room is told, backstage not recorded, links are signed', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var start = src.slice(src.indexOf("socket.on('iso-record-start'"), src.indexOf("socket.on('iso-record-stop'"));
  assert.match(start, /!hostControls\.canControl\(socket\.data\.role\)\) return done\(\{ ok: false, error: 'forbidden' \}\)/);
  assert.match(start, /io\.to\(roomId\)\.emit\('iso-recording', \{ active: true/);
  assert.match(src, /socket\.emit\('iso-recording', \{ active: true/);   // late joiners are told
  var onAir = src.slice(src.indexOf('function _isoRecordOnAir'), src.indexOf('function _isoToken'));
  assert.match(onAir, /backstage\.isBackstage\(room, g\.guestId\)\) return;/);
  assert.match(src, /iso\.isActive\(roomId\) && !backstage\.isBackstage\(rooms\.get\(roomId\), guestId\)/);
  // Every place that frees the router stops recording first.
  var cleanups = src.split('mediasoup.cleanupRoom(roomId);').length - 1;
  var guarded = (src.match(/iso\.stop\(roomId\);\s*mediasoup\.cleanupRoom\(roomId\);/g) || []).length;
  assert.ok(guarded >= 1 && guarded <= cleanups, guarded + ' of ' + cleanups);
  // The last-one-out paths (socket disconnect, WHIP publish end) share one guarded helper.
  assert.match(src, /function _dropRoomIfEmpty[^]*?iso\.stop\(roomId\);\s*mediasoup\.cleanupRoom\(roomId\);/);
  assert.ok((src.match(/_dropRoomIfEmpty\(roomId, room\)/g) || []).length >= 3);
  // Listing is host-only; downloads need a valid, unexpired HMAC.
  assert.match(src, /app\.get\('\/api\/recordings\/iso\/:roomId', requireAuth[^]*?_whipHostOf\(roomId\) !== userId\) return res\.status\(403\)/);
  var dl = src.slice(src.indexOf("app.get('/api/recordings/iso-file'"), src.indexOf("app.get('/api/whip/info/:roomId'"));
  assert.match(dl, /exp < Date\.now\(\) \/ 1000\) return res\.status\(410\)/);
  assert.match(dl, /crypto\.timingSafeEqual/);
  assert.match(dl, /CHUNK_RE\.test\(parts\[3\]\)/);
});

// ── Supabase Storage client (fake https) ────────────────────────────────────
var EventEmitter = require('events');
var PassThrough = require('stream').PassThrough;
function fakeHttps(answer) {
  var calls = [];
  return { calls: calls, request: function(o, cb) {
    var req = new PassThrough();
    var body = [];
    req.on('data', function(c) { body.push(c); });
    req.on('finish', function() {
      var call = { method: o.method, path: o.path, headers: o.headers, body: Buffer.concat(body).toString() };
      calls.push(call);
      var a = answer(call);
      var res = new EventEmitter(); res.statusCode = a.status;
      cb(res);
      process.nextTick(function() { if (a.body) res.emit('data', Buffer.from(a.body)); res.emit('end'); });
    });
    return req;
  } };
}
var storage = require('../lib/isoStorage');

test('storage: off when not configured or ISO_STORAGE=local', function() {
  assert.strictEqual(storage.create({ url: '', key: 'k' }), null);
  assert.strictEqual(storage.create({ url: 'https://x.supabase.co', key: '' }), null);
  assert.strictEqual(storage.create({ url: 'https://x.supabase.co', key: 'k', mode: 'local' }), null);
  assert.strictEqual(storage.create({ url: 'not a url', key: 'k' }), null);
});

test('storage: private bucket once, streamed upload with service key, local copy removed', async function() {
  var h = fakeHttps(function(c) { return c.path === '/storage/v1/bucket' ? { status: 409, body: '{"error":"Duplicate"}' } : { status: 200, body: '{}' }; });
  var st = storage.create({ url: 'https://proj.supabase.co', key: 'svc', bucket: 'recordings', https: h });
  var dir = tmp();
  var f1 = path.join(dir, 'a.mkv'), f2 = path.join(dir, 'b.mkv');
  fs.writeFileSync(f1, 'hello'); fs.writeFileSync(f2, 'world!');
  assert.deepStrictEqual(await st.upload(f1, 'room/sess/guest/take1-0000.mkv'), { storage: 'supabase' });
  await st.upload(f2, 'room/sess/guest/take1-0001.mkv');
  assert.strictEqual(h.calls.filter(function(c) { return c.path === '/storage/v1/bucket'; }).length, 1);
  assert.deepStrictEqual(JSON.parse(h.calls[0].body), { id: 'recordings', name: 'recordings', public: false });
  var up = h.calls[1];
  assert.strictEqual(up.method, 'POST');
  assert.strictEqual(up.path, '/storage/v1/object/recordings/room/sess/guest/take1-0000.mkv');
  assert.strictEqual(up.headers.Authorization, 'Bearer svc');
  assert.strictEqual(up.headers['x-upsert'], 'true');
  assert.strictEqual(up.headers['Content-Length'], 5);
  assert.strictEqual(up.body, 'hello');
  assert.ok(!fs.existsSync(f1) && !fs.existsSync(f2));
});

test('storage: failed upload keeps the file and rejects; signed links are absolute downloads', async function() {
  var h = fakeHttps(function(c) {
    if (c.path.indexOf('/storage/v1/object/sign/') === 0) return { status: 200, body: JSON.stringify({ signedURL: '/object/sign/recordings/r/s/g/take1-0000.mkv?token=abc' }) };
    if (c.path.indexOf('/storage/v1/object/') === 0) return { status: 507, body: '{}' };
    return { status: 200, body: '{}' };
  });
  var st = storage.create({ url: 'https://proj.supabase.co', key: 'svc', https: h });
  var f = path.join(tmp(), 'c.mkv'); fs.writeFileSync(f, 'x');
  await assert.rejects(st.upload(f, 'r/s/g/take1-0000.mkv'), /507/);
  assert.ok(fs.existsSync(f));
  var u = await st.signedUrl('r/s/g/take1-0000.mkv', 'g-take1-0000.mkv', 600);
  assert.strictEqual(u, 'https://proj.supabase.co/storage/v1/object/sign/recordings/r/s/g/take1-0000.mkv?token=abc&download=g-take1-0000.mkv');
  assert.deepStrictEqual(JSON.parse(h.calls[h.calls.length - 1].body), { expiresIn: 600 });
});
