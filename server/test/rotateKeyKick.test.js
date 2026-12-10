'use strict';

// Rotating a stream key must stop a leaked key at once: the encoder still
// publishing with the old key is disconnected through MediaMTX's API (our
// own loopback bridge is left alone).

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var express = require('express');

var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}
var noop = function() {};
stub('lib/logger', { info: noop, warn: noop, error: noop, debug: noop });

var mtxKick = require('../lib/mtxKick');
var realKick = mtxKick.kickPublisher; // the route tests below replace it
var SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

// A fake MediaMTX API. conns: id → {type, remoteAddr}; publisher: conn id.
function fakeMtx(state) {
  var calls = [];
  var f = async function(url, init) {
    var u = new URL(url);
    calls.push((init && init.method || 'GET') + ' ' + u.pathname);
    function json(status, body) { return { ok: status < 300, status: status, json: async function() { return body; } }; }
    if (state.down) throw new TypeError('fetch failed');
    var m;
    if ((m = u.pathname.match(/^\/v3\/paths\/get\/(.+)$/))) {
      if (decodeURIComponent(m[1]) !== 'live/' + SID || !state.publisher) return json(404, { error: 'path not found' });
      var c = state.conns[state.publisher];
      return json(200, { name: 'live/' + SID, source: { type: c.type, id: state.publisher }, ready: true });
    }
    if ((m = u.pathname.match(/^\/v3\/(\w+)\/get\/(.+)$/))) {
      var c2 = state.conns[m[2]];
      return c2 ? json(200, { id: m[2], remoteAddr: c2.remoteAddr, state: 'publish' }) : json(404, {});
    }
    if ((m = u.pathname.match(/^\/v3\/(\w+)\/kick\/(.+)$/))) {
      if (!state.conns[m[2]]) return json(404, {});
      state.kicked = (state.kicked || []).concat(m[1] + ':' + m[2]);
      delete state.conns[m[2]];
      return json(200, {});
    }
    return json(404, {});
  };
  f.calls = calls;
  return f;
}

test('kickPublisher: disconnects a remote RTMP encoder', async function() {
  var state = { publisher: 'c1', conns: { c1: { type: 'rtmpConn', remoteAddr: '198.51.100.7:52011' } } };
  var r = await realKick(SID, { fetch: fakeMtx(state), apiBase: 'http://mtx' });
  assert.deepEqual(r, { kicked: true, reason: 'kicked' });
  assert.deepEqual(state.kicked, ['rtmpconns:c1']);
});

test('kickPublisher: also SRT / RTSP / WebRTC sources and IPv6 peers', async function() {
  var state = { publisher: 's1', conns: { s1: { type: 'srtConn', remoteAddr: '[2001:db8::5]:9000' } } };
  var r = await realKick(SID, { fetch: fakeMtx(state), apiBase: 'http://mtx' });
  assert.equal(r.kicked, true);
  assert.deepEqual(state.kicked, ['srtconns:s1']);
});

test('kickPublisher: leaves our own loopback bridge publishing', async function() {
  for (var addr of ['127.0.0.1:40122', '[::1]:40122', '[::ffff:127.0.0.1]:40122']) {
    var state = { publisher: 'b1', conns: { b1: { type: 'rtmpConn', remoteAddr: addr } } };
    var r = await realKick(SID, { fetch: fakeMtx(state), apiBase: 'http://mtx' });
    assert.deepEqual(r, { kicked: false, reason: 'local-publisher' }, addr);
    assert.equal(state.kicked, undefined);
  }
});

test('kickPublisher: nobody publishing, API down, or API slow never throws', async function() {
  assert.deepEqual(await realKick(SID, { fetch: fakeMtx({ conns: {} }), apiBase: 'http://mtx' }), { kicked: false, reason: 'not-publishing' });
  assert.deepEqual(await realKick(SID, { fetch: fakeMtx({ down: true, conns: {} }), apiBase: 'http://mtx' }), { kicked: false, reason: 'unreachable' });
  var slow = function(url, init) {
    return new Promise(function(resolve, reject) {
      init.signal.addEventListener('abort', function() { var e = new Error('aborted'); e.name = 'AbortError'; reject(e); });
    });
  };
  assert.deepEqual(await realKick(SID, { fetch: slow, apiBase: 'http://mtx', timeoutMs: 30 }), { kicked: false, reason: 'timeout' });
});

// ── POST /api/streams/:id/rotate-key ─────────────────────────────────────
var keys = {};
keys[SID] = { creator_id: 'u1', stream_key: 'oldkey12345678' };
stub('db', {
  query: async function(sql, params) {
    if (/SELECT creator_id FROM streams/.test(sql)) {
      var row = keys[String(params[0]).toLowerCase()];
      return { rows: row ? [{ creator_id: row.creator_id }] : [] };
    }
    if (/UPDATE streams SET stream_key/.test(sql)) { keys[String(params[0]).toLowerCase()].stream_key = params[1]; return { rowCount: 1, rows: [] }; }
    return { rows: [], rowCount: 0 };
  }
});
stub('vault', { getDecryptedKey: function() { return null; } });
var auth = function(req, res, next) {
  var id = req.get('x-user');
  if (!id) return res.status(401).json({ error: 'unauthorized' });
  req.user = { id: id, userId: id, role: req.get('x-role') || 'standard' };
  next();
};
auth.requireRole = function() { return function(req, res, next) { next(); }; };
auth.requireOwnerOrSelf = function() { return function(req, res, next) { next(); }; };
auth.ROLE_RANK = { viewer: 0, guest: 1, cohost: 2, host: 3, owner: 4, admin: 5 };
stub('middleware/auth', auth);

var kickCalls = [];
var kickResult = { kicked: true, reason: 'kicked' };
mtxKick.kickPublisher = async function(id) { kickCalls.push(id); return kickResult; };

var router = require(path.join(ROOT, 'routes.js'));
var base, server;
test.before(async function() {
  var app = express();
  app.use(express.json());
  app.use('/api', router);
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
test.after(function() { server.close(); });

function rotate(user, id) {
  return fetch(base + '/streams/' + id + '/rotate-key', { method: 'POST', headers: { 'x-user': user } })
    .then(async function(r) { return { status: r.status, body: await r.json() }; });
}

test('rotate-key: new key saved and the old encoder disconnected', async function() {
  kickCalls = []; kickResult = { kicked: true, reason: 'kicked' };
  var r = await rotate('u1', SID.toUpperCase());
  assert.equal(r.status, 200);
  assert.equal(r.body.encoder_disconnected, true);
  assert.notEqual(keys[SID].stream_key, 'oldkey12345678');
  assert.equal(r.body.stream_key, keys[SID].stream_key);
  assert.deepEqual(kickCalls, [SID], 'kicks the lower-cased path');
});

test('rotate-key: still rotates when MediaMTX cannot be reached', async function() {
  kickCalls = []; kickResult = { kicked: false, reason: 'unreachable' };
  var before = keys[SID].stream_key;
  var r = await rotate('u1', SID);
  assert.equal(r.status, 200);
  assert.equal(r.body.encoder_disconnected, false);
  assert.notEqual(keys[SID].stream_key, before);
});

test('rotate-key: someone else\'s stream is refused and nobody is kicked', async function() {
  kickCalls = [];
  var r = await rotate('u2', SID);
  assert.equal(r.status, 403);
  assert.deepEqual(kickCalls, []);
});
