'use strict';
var test = require('node:test');
var assert = require('node:assert');
var EventEmitter = require('events');
var fs = require('fs');
var path = require('path');
var gf = require('../lib/guestFanout');

var ROOM = '11111111-2222-4333-8444-555555555555';

function harness() {
  var t = 0;
  var timers = [];
  var procs = [];
  var updates = [];
  var n = 0;
  var fanout = gf.create({
    spawn: function(cmd, args) {
      var p = new EventEmitter();
      p.stderr = new EventEmitter();
      p.cmd = cmd; p.args = args; p.killed = null;
      p.kill = function(sig) { p.killed = sig; };
      procs.push(p);
      return p;
    },
    inputUrl: function(roomId) { return 'rtmp://127.0.0.1:1935/live/' + roomId; },
    onUpdate: function(roomId, userId) { updates.push(userId); },
    now: function() { return t; },
    uuid: function() { n += 1; return 'sess-' + n; },
    setTimeout: function(fn, ms) { timers.push({ at: t + ms, fn: fn }); return {}; }
  });
  function advance(ms) {
    t += ms;
    var due = timers.filter(function(x) { return x.at <= t; });
    timers = timers.filter(function(x) { return x.at > t; });
    due.forEach(function(x) { x.fn(); });
  }
  return { fanout: fanout, procs: procs, updates: updates, advance: advance };
}

function dest(platform, key) {
  var r = gf.resolveDest({ platform: platform, streamKey: key });
  r.platform = platform;
  return r;
}

test('resolveDest builds platform URLs and rejects bad input', function() {
  var yt = gf.resolveDest({ platform: 'youtube', streamKey: 'abcd-1234-efgh' });
  assert.deepStrictEqual([yt.ok, yt.url, yt.label], [true, 'rtmp://a.rtmp.youtube.com/live2/abcd-1234-efgh', 'YouTube']);
  assert.strictEqual(gf.resolveDest({ platform: 'facebook', streamKey: 'FB-1?s_bl=1&s_psm=1' }).ok, true);
  assert.strictEqual(gf.resolveDest({ platform: 'myspace', streamKey: 'abcd' }).error, 'unknown-platform');
  assert.strictEqual(gf.resolveDest({ platform: 'twitch', streamKey: 'a b c d' }).error, 'bad-key');
  assert.strictEqual(gf.resolveDest({ platform: 'twitch', streamKey: 'abc;rm -rf' }).error, 'bad-key');
  assert.strictEqual(gf.resolveDest({ platform: 'twitch', streamKey: '../../x' }).error, 'bad-key');
  var c = gf.resolveDest({ platform: 'custom', streamKey: 'key1', rtmpUrl: 'rtmp://ingest.example.com/live/' });
  assert.deepStrictEqual([c.ok, c.url, c.host], [true, 'rtmp://ingest.example.com/live/key1', 'ingest.example.com']);
  ['rtmp://localhost/live', 'rtmp://127.0.0.1/live', 'rtmp://10.0.0.5/x', 'rtmp://192.168.1.2/x', 'rtmp://172.20.0.1/x',
   'rtmp://169.254.169.254/x', 'rtmp://[::1]/x', 'rtmp://[2606:4700::1]/x', 'http://example.com/x', 'file:///etc/passwd', 'rtmp://u:p@example.com/x',
   'rtmp://2130706433/x', 'rtmp://0x7f000001/x', 'not a url'].forEach(function(u) {
    assert.strictEqual(gf.resolveDest({ platform: 'custom', streamKey: 'key1', rtmpUrl: u }).error, 'bad-url', u);
  });
});

test('start spawns one copy-only ffmpeg per destination and goes live', function() {
  var h = harness();
  var r = h.fanout.start(ROOM, 'u1', 'Alice', [dest('youtube', 'yt-key-1'), dest('twitch', 'tw-key-1')]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.sessions.length, 2);
  assert.strictEqual(h.procs.length, 2);
  var a = h.procs[0].args;
  assert.strictEqual(h.procs[0].cmd, 'ffmpeg');
  assert.deepStrictEqual(a.slice(a.indexOf('-i'), a.indexOf('-i') + 2), ['-i', 'rtmp://127.0.0.1:1935/live/' + ROOM]);
  assert.ok(a.indexOf('copy') > 0 && a.indexOf('flv') > 0);
  assert.strictEqual(a[a.length - 1], 'rtmp://a.rtmp.youtube.com/live2/yt-key-1');
  // Clients never see URLs/keys.
  assert.ok(JSON.stringify(r.sessions).indexOf('yt-key-1') === -1);
  assert.ok(JSON.stringify(h.fanout.list(ROOM)).indexOf('key') === -1 || JSON.stringify(h.fanout.list(ROOM)).indexOf('yt-key-1') === -1);
  assert.strictEqual(h.fanout.list(ROOM, 'u1')[0].status, 'starting');
  h.advance(6000);
  assert.deepStrictEqual(h.fanout.list(ROOM, 'u1').map(function(s) { return s.status; }), ['live', 'live']);
  assert.strictEqual(h.fanout.activeCount(ROOM), 2);
});

test('per-guest, per-room and duplicate limits', function() {
  var h = harness();
  assert.strictEqual(h.fanout.start(ROOM, 'u1', 'A', []).error, 'no-destinations');
  assert.strictEqual(h.fanout.start('nope', 'u1', 'A', [dest('youtube', 'abcd')]).error, 'bad-room');
  assert.strictEqual(h.fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'k1aa'), dest('twitch', 'k2aa'), dest('kick', 'k3aa'), dest('rumble', 'k4aa')]).error, 'guest-limit');
  assert.strictEqual(h.fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'k1aa')]).ok, true);
  assert.strictEqual(h.fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'k1aa')]).error, 'already-streaming');
  for (var i = 2; i <= 4; i++) {
    assert.strictEqual(h.fanout.start(ROOM, 'u' + i, 'G', [dest('youtube', 'a' + i + 'aa'), dest('twitch', 'b' + i + 'bb'), dest('kick', 'c' + i + 'cc')]).ok, true);
  }
  assert.strictEqual(h.fanout.activeCount(ROOM), 10);
  assert.strictEqual(h.fanout.start(ROOM, 'u5', 'G', [dest('youtube', 'zz1a'), dest('twitch', 'zz2a'), dest('kick', 'zz3a')]).error, 'room-limit');
  assert.strictEqual(h.fanout.start(ROOM, 'u5', 'G', [dest('youtube', 'zz1a'), dest('twitch', 'zz2a')]).ok, true);
});

test('crash restarts with backoff, scrubs keys from errors, gives up after 5', function() {
  var h = harness();
  h.fanout.start(ROOM, 'u1', 'A', [dest('twitch', 'live_secret_123')]);
  var url = 'rtmp://live.twitch.tv/app/live_secret_123';
  for (var i = 1; i <= 5; i++) {
    var p = h.procs[h.procs.length - 1];
    p.stderr.emit('data', url + ': Input/output error\n');
    p.emit('exit', 1, null);
    var s = h.fanout.list(ROOM, 'u1')[0];
    assert.strictEqual(s.status, 'restarting');
    assert.strictEqual(s.restarts, i);
    assert.ok(s.lastError.indexOf('live_secret_123') === -1, s.lastError);
    assert.ok(s.lastError.indexOf('<key>') > 0);
    var before = h.procs.length;
    h.advance(Math.min(2000 * Math.pow(2, i - 1), 30000) - 1);
    assert.strictEqual(h.procs.length, before, 'no respawn before backoff');
    h.advance(1);
    assert.strictEqual(h.procs.length, before + 1, 'respawn after backoff');
  }
  h.procs[h.procs.length - 1].emit('exit', 1, null);
  var f = h.fanout.list(ROOM, 'u1')[0];
  assert.strictEqual(f.status, 'failed');
  assert.strictEqual(h.fanout.activeCount(ROOM), 0);
  // Failed sessions don't count toward limits and are cleared by stop.
  assert.strictEqual(h.fanout.stop(ROOM, 'u1', f.id), 1);
  assert.strictEqual(h.fanout.list(ROOM).length, 0);
});

test('going live resets the restart budget', function() {
  var h = harness();
  h.fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'abcd1234')]);
  h.procs[0].emit('exit', 1, null);
  h.advance(2000);
  h.advance(6000);
  var s = h.fanout.list(ROOM, 'u1')[0];
  assert.strictEqual(s.status, 'live');
  assert.strictEqual(s.restarts, 0);
});

test('stop kills ffmpeg without restarting; stopRoom ends everyone', function() {
  var h = harness();
  h.fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'abcd1111'), dest('twitch', 'abcd2222')]);
  h.fanout.start(ROOM, 'u2', 'B', [dest('kick', 'abcd3333')]);
  var one = h.fanout.list(ROOM, 'u1')[0].id;
  assert.strictEqual(h.fanout.stop(ROOM, 'u1', one), 1);
  assert.strictEqual(h.procs[0].killed, 'SIGTERM');
  h.procs[0].emit('exit', null, 'SIGTERM');
  h.advance(60000);
  assert.strictEqual(h.procs.length, 3, 'stopped session is not respawned');
  assert.strictEqual(h.fanout.list(ROOM, 'u1').length, 1);
  assert.strictEqual(h.fanout.stop(ROOM, 'u2', null), 1);
  assert.strictEqual(h.fanout.stop(ROOM, 'u2', null), 0, 'idempotent');
  h.updates.length = 0;
  assert.strictEqual(h.fanout.stopRoom(ROOM, 'broadcast-ended'), 1);
  assert.strictEqual(h.procs[1].killed, 'SIGTERM');
  assert.deepStrictEqual(h.updates, ['u1']);
  assert.strictEqual(h.fanout.list(ROOM).length, 0);
});

test('spawn failure marks the destination failed', function() {
  var fanout = gf.create({
    spawn: function() { throw new Error('ENOENT'); },
    inputUrl: function() { return 'x'; },
    setTimeout: function() { return {}; }
  });
  var r = fanout.start(ROOM, 'u1', 'A', [dest('youtube', 'abcd1234')]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(fanout.list(ROOM, 'u1')[0].status, 'failed');
});

test('index.js wires co-streaming handlers and program feed safely', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  ['costream:list', 'costream:start', 'costream:stop', 'costream:forget'].forEach(function(ev) {
    assert.ok(src.indexOf("socket.on('" + ev + "'") !== -1, ev);
  });
  assert.ok(/guestFanout\.stopRoom\(/.test(src), 'stops co-streams when the broadcast ends');
  assert.ok(/withoutProgram\(/.test(src), 'program producer is hidden from viewers');
  assert.match(src, /The program composite only feeds the RTMP bridge[\s\S]{0,200}error: 'forbidden'/);
  assert.ok(src.indexOf("costream:' +") !== -1 || src.indexOf('costream:') !== -1);
});

test('allowHosts exempts only the named host and is off in production wiring', function() {
  var d = { platform: 'custom', streamKey: 'key1', rtmpUrl: 'rtmp://127.0.0.1:1935/live' };
  assert.strictEqual(gf.resolveDest(d).error, 'bad-url');
  assert.strictEqual(gf.resolveDest(d, { allowHosts: ['127.0.0.1'] }).ok, true);
  assert.strictEqual(gf.resolveDest({ platform: 'custom', streamKey: 'key1', rtmpUrl: 'rtmp://10.0.0.1/live' }, { allowHosts: ['127.0.0.1'] }).error, 'bad-url');
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /COSTREAM_TEST_HOSTS = process\.env\.NODE_ENV === 'production' \? \[\]/);
});

test('RTMP bridge sends RTP to FFmpeg-owned ports (not its own) and pads missing audio', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'mediasoup-rtmp-bridge.js'), 'utf8');
  // The old bridge connected each PlainTransport to its own local port with
  // rtcpMux on + rtcpPort, which mediasoup rejects: no feed ever reached MediaMTX.
  assert.ok(!/rtcpMux:\s*true/.test(src), 'rtcpMux must be off (FFmpeg reads RTCP on port+1)');
  assert.match(src, /transport\.connect\(\{ ip: '127\.0\.0\.1', port: ffmpegPort, rtcpPort: ffmpegPort \+ 1 \}\)/);
  assert.ok(src.indexOf('tuple.localPort') === -1, 'must not target mediasoup\'s own listening port');
  assert.match(src, /anullsrc/);
  assert.match(src, /requestKeyFrame/);
  assert.match(src, /rtmp:\/\/127\.0\.0\.1:1935\/live\/' \+ roomId \+ '\?src=sfu'/);
});

// ── Pre-flight check (costream:check) ──────────────────────────────────────
const gfCheck = require('../lib/guestFanout');
const KEY = ['ab12', 'cd34', 'ef56'].join('-');

test('check: a preset probes the platform server and never returns the key', async () => {
  const seen = [];
  const r = await gfCheck.checkDest({ platform: 'youtube', streamKey: KEY }, {
    connect: async (host, port, tls) => { seen.push([host, port, tls]); return true; },
  });
  assert.deepStrictEqual(seen, [['a.rtmp.youtube.com', 1935, false]]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.reachable, true);
  assert.ok(!JSON.stringify(r).includes(KEY), 'key not echoed');
});

test('check: rtmps uses a TLS handshake on 443; unreachable is reported, not thrown', async () => {
  const seen = [];
  const r = await gfCheck.checkDest({ platform: 'facebook', streamKey: KEY }, {
    connect: async (host, port, tls) => { seen.push([port, tls]); return false; },
  });
  assert.deepStrictEqual(seen, [[443, true]]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.reachable, false);
  assert.strictEqual(r.secure, true);
});

test('check: bad key, bad URL and private custom hosts are refused before any connect', async () => {
  let connects = 0;
  const connect = async () => { connects++; return true; };
  assert.strictEqual((await gfCheck.checkDest({ platform: 'twitch', streamKey: 'a b' }, { connect })).error, 'bad-key');
  assert.strictEqual((await gfCheck.checkDest({ platform: 'custom', streamKey: KEY, rtmpUrl: 'http://x.example/live' }, { connect })).error, 'bad-url');
  assert.strictEqual((await gfCheck.checkDest({ platform: 'custom', streamKey: KEY, rtmpUrl: 'rtmp://127.0.0.1/live' }, { connect })).error, 'bad-url');
  // A public-looking name that resolves to a private address (DNS rebinding).
  const lookup = async () => [{ address: '10.0.0.5', family: 4 }];
  assert.strictEqual((await gfCheck.checkDest({ platform: 'custom', streamKey: KEY, rtmpUrl: 'rtmp://ingest.example.com/live' }, { connect, lookup })).error, 'bad-url');
  assert.strictEqual(connects, 0);
  const ok = await gfCheck.checkDest({ platform: 'custom', streamKey: KEY, rtmpUrl: 'rtmp://ingest.example.com:1940/live' }, {
    connect: async (h, p) => p === 1940, lookup: async () => [{ address: '93.184.216.34', family: 4 }],
  });
  assert.strictEqual(ok.reachable, true);
});

test('index.js wires costream:check to the module (not the running instance)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  const h = src.slice(src.indexOf("socket.on('costream:check'"), src.indexOf("socket.on('costream:stop'"));
  assert.match(h, /require\('\.\/lib\/guestFanout'\)\.checkDest\(/);
  assert.match(h, /catch \(e\)/, 'always answers');
});

test('rows carry the ingest server (never the key) and whether the key is sealed', function() {
  var h = harness();
  var yt = dest('youtube', 'yt-key-9'); yt.sealed = true;
  var cu = gf.resolveDest({ platform: 'custom', rtmpUrl: 'rtmp://live.example.com/app', streamKey: 'cu-key-9' }, { allowHosts: ['live.example.com'] }); cu.platform = 'custom';
  assert.strictEqual(yt.ingest, 'rtmp://a.rtmp.youtube.com/live2');
  assert.strictEqual(cu.ingest, 'rtmp://live.example.com/app');
  var r = h.fanout.start(ROOM, 'u1', 'Alice', [yt, cu]);
  assert.deepStrictEqual(r.sessions.map(function(s) { return [s.ingest, s.sealed]; }), [['rtmp://a.rtmp.youtube.com/live2', true], ['rtmp://live.example.com/app', false]]);
  var all = JSON.stringify(h.fanout.list(ROOM));
  assert.ok(all.indexOf('yt-key-9') === -1 && all.indexOf('cu-key-9') === -1, 'keys never in the rows');
});

test('index.js: hosts get guests\u2019 rows without their ingest server; sealed set from the vault', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /emit\('costream:room', \{ roomId: roomId, sessions: all\.map\(function\(x\) \{ return String\(s\.data\.userId\) === x\.userId \? x : Object\.assign\(\{\}, x, \{ ingest: null \}\)/);
  assert.match(idx, /x\.userId === uid \? x : Object\.assign\(\{\}, x, \{ ingest: null \}\)/);
  assert.match(idx, /var sealed = !!d\.useSaved;[\s\S]{0,400}sealed = true;/);
});
