'use strict';

// A creator's permanent RTMP channel: OBS sets Server = rtmp://<host>/live and
// Stream key = <channel_id>?key=<personal key>. Before this, the studio told
// OBS to publish to live/<personal key>, which MediaMTX never serves.

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var express = require('express');
var Database = require('better-sqlite3');

var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}
var noop = function() {};
stub('lib/logger', { info: noop, warn: noop, error: noop, debug: noop });

var personalIngest = require('../lib/personalIngest');
var ingestAuth = require('../lib/ingestAuth');
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function fresh() {
  var db = new Database(':memory:');
  return { db: db, pi: personalIngest.create({ db: db, host: 'ingest.example.test' }) };
}

test('credentials: one key and one channel per user, the channel is a room they host', function() {
  var f = fresh();
  var a = f.pi.credentials('u1');
  assert.match(a.stream_key, /^[0-9a-f]{40}$/);
  assert.match(a.channel_id, UUID_RE);
  assert.equal(f.pi.roomHost(a.channel_id), 'u1');
  var again = f.pi.credentials('u1');
  assert.equal(again.channel_id, a.channel_id, 'channel is permanent');
  assert.equal(again.stream_key, a.stream_key);
  assert.notEqual(f.pi.credentials('u2').channel_id, a.channel_id);

  var info = f.pi.info(a);
  assert.equal(info.obs_server, 'rtmp://ingest.example.test/live');
  assert.equal(info.rtmp_url, info.obs_server);
  assert.equal(info.obs_stream_key, a.channel_id + '?key=' + a.stream_key);
  assert.equal(info.ingest_url, 'rtmp://ingest.example.test/live/' + a.channel_id + '?key=' + a.stream_key);
  assert.equal(info.watch_path, '/embed/' + a.channel_id);
  assert.ok(info.watch_path.indexOf(a.stream_key) < 0, 'the secret never goes in the viewer link');
});

test('rotate: new key, same channel; the old key stops matching', function() {
  var f = fresh();
  var a = f.pi.credentials('u1');
  var b = f.pi.rotate('u1');
  assert.equal(b.channel_id, a.channel_id);
  assert.notEqual(b.stream_key, a.stream_key);
  assert.equal(f.pi.keyOwner(a.stream_key), null);
  assert.equal(f.pi.keyOwner(b.stream_key), 'u1');
});

test('existing keys (from before channels) keep working and get a channel', function() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE ingest_credentials (user_id TEXT PRIMARY KEY, stream_key TEXT NOT NULL, created_at INTEGER NOT NULL, rotated_at INTEGER)');
  db.prepare('INSERT INTO ingest_credentials (user_id, stream_key, created_at) VALUES (?, ?, ?)').run('old', 'f'.repeat(40), 1);
  var pi = personalIngest.create({ db: db });
  var row = pi.credentials('old');
  assert.equal(row.stream_key, 'f'.repeat(40), 'key unchanged');
  assert.match(row.channel_id, UUID_RE);
  assert.equal(pi.roomHost(row.channel_id), 'old');
  personalIngest.create({ db: db }); // a restart re-runs the migration safely
  assert.equal(pi.credentials('old').channel_id, row.channel_id);
});

test('publishOwner: your key on rooms you host only', function() {
  var f = fresh();
  var a = f.pi.credentials('u1');
  var b = f.pi.credentials('u2');
  var hosted = '0d0d0d0d-1111-4222-8333-444455556666';
  f.db.prepare('INSERT INTO rooms (room_id, host_id) VALUES (?, ?)').run(hosted, 'u1');
  assert.equal(f.pi.publishOwner(a.channel_id, a.stream_key), 'u1');
  assert.equal(f.pi.publishOwner(a.channel_id.toUpperCase(), a.stream_key), 'u1');
  assert.equal(f.pi.publishOwner(hosted, a.stream_key), 'u1', 'a room they went live in');
  assert.equal(f.pi.publishOwner(b.channel_id, a.stream_key), null, 'someone else\'s channel');
  assert.equal(f.pi.publishOwner(a.channel_id, b.stream_key), null, 'someone else\'s key');
  assert.equal(f.pi.publishOwner('9e9e9e9e-1111-4222-8333-444455556666', a.stream_key), null, 'unclaimed room');
  assert.equal(f.pi.publishOwner(a.channel_id, 'nope'), null);
  assert.equal(f.pi.publishOwner(a.stream_key, a.stream_key), null, 'the key itself is not a path');
});

test('ingestAuth.decide: a personal key on its channel is allowed and names the owner', async function() {
  var f = fresh();
  var a = f.pi.credentials('u1');
  var opts = { personalKeyOwner: function(id, key) { return f.pi.publishOwner(id, key); } };
  var noRow = function() { return Promise.resolve(null); };
  var body = { action: 'publish', protocol: 'rtmp', ip: '203.0.113.9', path: 'live/' + a.channel_id, query: 'key=' + a.stream_key };
  assert.deepEqual(await ingestAuth.decide(body, noRow, opts), { allow: true, reason: 'personal-key', streamId: a.channel_id, ownerId: 'u1' });
  // The old studio setup (secret as the path) is still refused.
  var legacy = Object.assign({}, body, { path: 'live/' + a.stream_key, query: '' });
  assert.equal((await ingestAuth.decide(legacy, noRow, opts)).reason, 'bad-path');
  // A stream record's own key still works, and a wrong key is still refused.
  var rowKey = function() { return Promise.resolve('streamrowkey123'); };
  assert.equal((await ingestAuth.decide(Object.assign({}, body, { query: 'key=streamrowkey123' }), rowKey, opts)).reason, 'key-ok');
  assert.equal((await ingestAuth.decide(Object.assign({}, body, { query: 'key=wrongwrongwrong' }), rowKey, opts)).reason, 'bad-key');
  assert.equal((await ingestAuth.decide(Object.assign({}, body, { query: 'key=wrongwrongwrong' }), noRow, opts)).reason, 'unknown-stream');
});

// ── routes.js: /rtmp/authorize, /streams/:id/ingest, /streams/:id/rotate-key ──
stub('db', { query: async function() { return { rows: [], rowCount: 0 }; } }); // no Postgres stream rows
stub('vault', { getDecryptedKey: function() { return null; } });
var auth = function(req, res, next) {
  var id = req.get('x-user');
  if (!id) return res.status(401).json({ error: 'unauthorized' });
  req.user = { id: id, userId: id, role: 'standard' };
  next();
};
auth.requireRole = function() { return function(req, res, next) { next(); }; };
auth.requireOwnerOrSelf = function() { return function(req, res, next) { next(); }; };
auth.ROLE_RANK = { viewer: 0, guest: 1, cohost: 2, host: 3, owner: 4, admin: 5 };
stub('middleware/auth', auth);

var router = require(path.join(ROOT, 'routes.js'));
var env = fresh();
var rotations = [];
var base, server;
test.before(async function() {
  delete process.env.RTMP_CALLBACK_SECRET;
  var app = express();
  app.use(express.json());
  app.locals.personalIngest = env.pi;
  app.locals.ageAssurance = { status: function(u) { return { canBroadcast: u !== 'minor' }; } };
  app.locals.rotatePersonalIngest = async function(userId, extra) {
    rotations.push([userId, extra]);
    return { row: env.pi.rotate(userId), disconnected: true };
  };
  app.use('/api', router);
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
test.after(function() { server.close(); });

function post(p, body, user) {
  var h = { 'content-type': 'application/json' };
  if (user) h['x-user'] = user;
  return fetch(base + p, { method: 'POST', headers: h, body: JSON.stringify(body || {}) })
    .then(async function(r) { return { status: r.status, body: await r.json() }; });
}
function get(p, user) {
  return fetch(base + p, { headers: { 'x-user': user } }).then(async function(r) { return { status: r.status, body: await r.json() }; });
}
function publish(room, key) {
  return post('/rtmp/authorize', { action: 'publish', protocol: 'rtmp', ip: '203.0.113.9', path: 'live/' + room, query: 'key=' + key });
}

test('/rtmp/authorize: OBS with the studio\'s server + key is let in', async function() {
  var a = env.pi.credentials('host1');
  assert.equal((await publish(a.channel_id, a.stream_key)).status, 200);
  var other = env.pi.credentials('host2');
  assert.equal((await publish(other.channel_id, a.stream_key)).status, 401, 'not into someone else\'s channel');
});

test('/rtmp/authorize: a personal key is still held to the 21+ hosting rule', async function() {
  var m = env.pi.credentials('minor');
  assert.equal((await publish(m.channel_id, m.stream_key)).status, 401);
});

test('/streams/:id/ingest: a room you host with no stream record gives your channel key', async function() {
  var a = env.pi.credentials('host3');
  var r = await get('/streams/' + a.channel_id + '/ingest', 'host3');
  assert.equal(r.status, 200);
  assert.equal(r.body.personal, true);
  assert.equal(r.body.obs_stream_key, a.channel_id + '?key=' + a.stream_key);
  assert.equal((await get('/streams/' + a.channel_id + '/ingest', 'someone')).status, 404);
});

test('/streams/:id/rotate-key: rotates the host\'s personal key for such a room', async function() {
  var a = env.pi.credentials('host4');
  rotations = [];
  var r = await post('/streams/' + a.channel_id + '/rotate-key', {}, 'host4');
  assert.equal(r.status, 200);
  assert.equal(r.body.encoder_disconnected, true);
  assert.deepEqual(rotations, [['host4', [a.channel_id]]]);
  assert.notEqual(env.pi.credentials('host4').stream_key, a.stream_key);
  assert.equal(r.body.stream_key, env.pi.credentials('host4').stream_key);
  assert.equal((await post('/streams/' + a.channel_id + '/rotate-key', {}, 'someone')).status, 404);
});
