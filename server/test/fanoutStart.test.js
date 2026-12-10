'use strict';

// /api/fanout-start (Go Live → YouTube/Twitch/…): only the caller's own room
// can be restreamed, and keys come from the caller's saved destinations
// (Multistream page), with the saved URL and on/off switch winning.

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var dns = require('dns');
var EventEmitter = require('events');
var PassThrough = require('stream').PassThrough;
var express = require('express');

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'k'.repeat(32);
var destinationKeys = require('../lib/destinationKeys');

var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}

// ── stubs ─────────────────────────────────────────────────────────────────
var noop = function() {};
stub('lib/logger', { info: noop, warn: noop, error: noop, debug: noop });

// Saved destinations (Postgres stream_destinations).
var D_YT = '11111111-1111-4111-8111-111111111111';
var D_OFF = '22222222-2222-4222-8222-222222222222';
var D_OTHER = '33333333-3333-4333-8333-333333333333';
var saved = {};
saved[D_YT] = { user_id: 'u1', platform: 'youtube', label: 'YouTube', rtmp_url: 'rtmp://a.rtmp.youtube.com/live2', stream_key_encrypted: destinationKeys.encryptKey('YT-SAVED-KEY'), is_enabled: true };
saved[D_OFF] = { user_id: 'u1', platform: 'twitch', label: 'Twitch', rtmp_url: 'rtmp://live.twitch.tv/app', stream_key_encrypted: destinationKeys.encryptKey('TW-KEY'), is_enabled: false };
saved[D_OTHER] = { user_id: 'u2', platform: 'youtube', label: 'Theirs', rtmp_url: 'rtmp://a.rtmp.youtube.com/live2', stream_key_encrypted: destinationKeys.encryptKey('U2-KEY'), is_enabled: true };
stub('db', {
  query: async function(sql, params) {
    if (/FROM stream_destinations WHERE id = \$1 AND user_id = \$2/.test(sql)) {
      var row = saved[params[0]];
      return { rows: row && row.user_id === params[1] ? [row] : [] };
    }
    return { rows: [] };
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

var spawned = [];
stub('lib/childReaper', {
  spawn: function(cmd, args) {
    var c = new EventEmitter();
    c.args = args; c.pid = 4000 + spawned.length; c.killed = false;
    c.stderr = new PassThrough();
    c.kill = function() { c.killed = true; };
    spawned.push(c);
    return c;
  }
});

// Destination hosts resolve to a public address (no network in tests).
dns.promises.lookup = async function() { return { address: '203.0.113.10', family: 4 }; };

var router = require(path.join(ROOT, 'routes.js'));

// Room ownership as index.js does it: first host to claim a room owns it.
var roomHosts = { 'room-u2': 'u2' };
var base, server;
test.before(async function() {
  var app = express();
  app.use(express.json());
  app.locals.claimRoomHost = function(roomId, userId) {
    if (roomHosts[roomId]) return roomHosts[roomId] === userId;
    roomHosts[roomId] = userId;
    return true;
  };
  // Everyone here may broadcast (21+) except the minor.
  app.locals.ageAssurance = { status: function(u) { return { canBroadcast: u !== 'minor' }; } };
  app.locals.ingestKeyOwner = function(key) { return key === 'a'.repeat(40) ? 'u1' : null; };
  app.use('/api', router);
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
test.after(function() { server.close(); });

function start(user, body, role) {
  return fetch(base + '/fanout-start', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user': user, 'x-role': role || 'standard' },
    body: JSON.stringify(body)
  }).then(async function(r) { return { status: r.status, body: await r.json() }; });
}
function flvOutputs(args) {
  var out = [];
  args.forEach(function(a, i) { if (args[i - 1] === 'flv') out.push(a); });
  return out;
}

test('fanout-start: your own room, to your saved destination (stored URL + key)', async function() {
  var n = spawned.length;
  var r = await start('u1', { stream_id: 'room-u1', room_id: 'room-u1', destinations: [
    // The client's url is ignored for a saved destination; the stored one is used.
    { dest_id: D_YT, url: 'rtmp://evil.example.com/x', enabled: true, label: 'YouTube' },
    { dest_id: D_OFF, url: 'rtmp://live.twitch.tv/app', enabled: true }
  ] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ok, true);
  assert.equal(r.body.destinations, 1, 'switched-off destination skipped');
  assert.equal(spawned.length, n + 1);
  var args = spawned[spawned.length - 1].args;
  assert.ok(args.indexOf('rtmp://localhost:1935/live/room-u1') >= 0, 'reads the caller\'s room');
  assert.deepEqual(flvOutputs(args), ['rtmp://a.rtmp.youtube.com/live2/YT-SAVED-KEY']);
  assert.equal(roomHosts['room-u1'], 'u1', 'room claimed by its first host');
});

test('fanout-start: another creator\'s room is refused', async function() {
  var n = spawned.length;
  var r = await start('u3', { stream_id: 'room-u2', room_id: 'room-u2', destinations: [
    { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'MY-KEY', enabled: true }
  ] });
  assert.equal(r.status, 403);
  assert.equal(spawned.length, n, 'no FFmpeg started');
});

test('fanout-start: someone else\'s saved destination gives no key', async function() {
  var r = await start('u4', { stream_id: 'room-u4', room_id: 'room-u4', destinations: [
    { dest_id: D_OTHER, url: 'rtmp://a.rtmp.youtube.com/live2', enabled: true }
  ] });
  assert.equal(r.body.ok, false);
  assert.match(r.body.error, /stream key saved/);
});

test('fanout-start: a room_id is required, and our own ingest cannot be named as ingest_url', async function() {
  var r1 = await start('u5', { stream_id: 's5', destinations: [] });
  assert.equal(r1.status, 400);
  var r2 = await start('u5', { stream_id: 's5', ingest_url: 'rtmp://seewhylive.online/live/room-u2', destinations: [] });
  assert.equal(r2.status, 400);
  assert.match(r2.body.error, /room_id/);
});

test('fanout-start: your own ingest key works, someone else\'s does not', async function() {
  var ok = await start('u1', { stream_id: 'key-u1', stream_key: 'a'.repeat(40), destinations: [
    { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'BODY-KEY', enabled: true }
  ] });
  assert.equal(ok.body.ok, true, JSON.stringify(ok.body));
  var bad = await start('u6', { stream_id: 'key-u6', stream_key: 'a'.repeat(40), destinations: [] });
  assert.equal(bad.status, 403);
});

test('fanout-start: any creator allowed to broadcast may multistream (no host role needed)', async function() {
  // Default role in these requests is 'standard', the role every new account gets.
  var r = await start('u7', { stream_id: 'room-u7', room_id: 'room-u7', destinations: [
    { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'BODY-KEY-7', enabled: true }
  ] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ok, true);
});

test('fanout-start: someone not cleared to broadcast (under 21) is refused', async function() {
  var n = spawned.length;
  var r = await start('minor', { stream_id: 'room-minor', room_id: 'room-minor', destinations: [
    { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'K', enabled: true }
  ] });
  assert.equal(r.status, 403);
  assert.equal(r.body.ageRequired, 21);
  assert.equal(spawned.length, n);
  assert.equal(roomHosts['room-minor'], undefined, 'refused before claiming the room');
});
