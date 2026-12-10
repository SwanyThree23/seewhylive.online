'use strict';

// rtmpFanoutRoutes (/api/rtmp): the FFmpeg exit of a stopped stream must not
// clobber a newer start for the same destination, a manual stop must read
// 'disconnected' (not 'error'), and an FFmpeg that cannot start must not be
// reported live or crash the server.

var test = require('node:test');
var assert = require('node:assert');
var crypto = require('crypto');
var path = require('path');
var EventEmitter = require('events');
var PassThrough = require('stream').PassThrough;
var express = require('express');

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'k'.repeat(32);

var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}

// ── stubs: DB, auth, spawn ───────────────────────────────────────────────
var updates = []; // [status, destinationId]
var destRow = null;
stub('db', {
  query: async function(sql, params) {
    if (/^SELECT/.test(sql)) return { rows: destRow ? [destRow] : [] };
    if (/^UPDATE stream_destinations SET status/.test(sql)) updates.push([params[0], params[1]]);
    return { rows: [] };
  }
});
// The real logger writes to /var/log/seewhy, which CI cannot create.
stub('lib/logger', { info: function() {}, warn: function() {}, error: function() {}, debug: function() {} });
// These legacy routes are admin-only now; the test signs in as an admin.
var auth = function(req, res, next) { req.user = { id: 'u1', role: req.get('x-role') || 'admin' }; next(); };
auth.requireRole = function(role) {
  return function(req, res, next) { return req.user.role === role ? next() : res.status(403).json({ error: 'requires role: ' + role }); };
};
stub('middleware/auth', auth);

var spawned = [];
var failNextSpawn = false;
var nextPid = 1000;
stub('lib/childReaper', {
  spawn: function(cmd, args) {
    var c = new EventEmitter();
    c.args = args;
    c.stderr = new PassThrough();
    c.killed = false;
    c.kill = function() { c.killed = true; }; // exit is fired by the test, when it chooses
    if (failNextSpawn) {
      failNextSpawn = false;
      // Like childReaper on ENOENT: no pid, then a synthesised 'exit'.
      setImmediate(function() { c.emit('exit', -2, null); });
    } else {
      c.pid = nextPid++;
    }
    spawned.push(c);
    return c;
  }
});

function encrypt(plain) {
  var iv = crypto.randomBytes(12);
  var cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.ENCRYPTION_KEY.slice(0, 32)), iv);
  var enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return iv.toString('hex') + ':' + cipher.getAuthTag().toString('hex') + ':' + enc.toString('hex');
}

var routerPath = path.join(ROOT, 'rtmpFanoutRoutes.js');
delete require.cache[require.resolve(routerPath)];
var router = require(routerPath);

var base;
var server;
test.before(async function() {
  var app = express();
  app.use(express.json());
  app.use('/api/rtmp', router);
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port + '/api/rtmp';
});
test.after(function() { server.close(); });

function post(p, body) {
  return fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(async function(r) { return { status: r.status, body: await r.json() }; });
}
function get(p) { return fetch(base + p).then(function(r) { return r.json(); }); }
function tick() { return new Promise(function(r) { setImmediate(r); }); }

test('fan-out: the old FFmpeg exiting after stop + restart leaves the new stream alone', async function() {
  destRow = { id: 'd1', user_id: 'u1', rtmp_url: 'rtmp://live.example.com/app', stream_key_encrypted: encrypt('SECRET-KEY-1') };
  updates.length = 0;

  var a = await post('/start-stream', { destinationId: 'd1', streamId: 'room1' });
  assert.equal(a.status, 200);
  var first = spawned[spawned.length - 1];
  assert.equal(a.body.pid, first.pid);

  assert.equal((await post('/stop-stream', { destinationId: 'd1' })).status, 200);
  assert.ok(first.killed, 'stop kills FFmpeg');

  var b = await post('/start-stream', { destinationId: 'd1', streamId: 'room1' });
  var second = spawned[spawned.length - 1];
  assert.notEqual(second, first);
  assert.equal(b.body.pid, second.pid);

  // The stopped FFmpeg only now finishes exiting (SIGTERM → code null).
  first.emit('exit', null, 'SIGTERM');
  await tick();

  var st = await get('/status/d1');
  assert.equal(st.live, true, 'new stream still tracked');
  assert.equal(st.pid, second.pid);
  assert.deepEqual(updates.map(function(u) { return u[0]; }), ['live', 'disconnected', 'live'],
    'no error/disconnected written over the new stream');

  // A third start must not spawn a duplicate push to the same key.
  var c = await post('/start-stream', { destinationId: 'd1', streamId: 'room1' });
  assert.equal(c.body.message, 'already running');
  assert.equal(spawned[spawned.length - 1], second);

  // The live FFmpeg dying on its own is still reported.
  second.emit('exit', 1, null);
  await tick();
  assert.equal((await get('/status/d1')).live, false);
  assert.equal(updates[updates.length - 1][0], 'error');
});

test('fan-out: an FFmpeg that cannot start is a 500, never "live"', async function() {
  destRow = { id: 'd2', user_id: 'u1', rtmp_url: 'rtmp://live.example.com/app', stream_key_encrypted: encrypt('SECRET-KEY-2') };
  updates.length = 0;
  failNextSpawn = true;
  var r = await post('/start-stream', { destinationId: 'd2', streamId: 'room2' });
  assert.equal(r.status, 500);
  await tick();
  assert.equal((await get('/status/d2')).live, false);
  assert.ok(!updates.some(function(u) { return u[0] === 'live'; }), 'not marked live: ' + JSON.stringify(updates));
  // And a retry can start it.
  var again = await post('/start-stream', { destinationId: 'd2', streamId: 'room2' });
  assert.equal(again.status, 200);
  spawned[spawned.length - 1].emit('exit', 0, null);
});

test('fan-out: FFmpeg runs quiet (warnings only)', function() {
  var args = spawned[0].args;
  assert.deepEqual(args.slice(0, 3), ['-hide_banner', '-loglevel', 'warning']);
});

test('fan-out: the legacy /api/rtmp routes are admin-only', async function() {
  var r = await fetch(base + '/start-stream', { method: 'POST', headers: { 'content-type': 'application/json', 'x-role': 'host' },
    body: JSON.stringify({ destinationId: 'd1', streamId: 'someone-elses-room' }) });
  assert.equal(r.status, 403);
  var k = await fetch(base + '/encrypt-key', { method: 'POST', headers: { 'content-type': 'application/json', 'x-role': 'host' },
    body: JSON.stringify({ streamKey: 'x' }) });
  assert.equal(k.status, 403);
});
