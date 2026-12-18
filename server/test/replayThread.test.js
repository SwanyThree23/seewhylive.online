'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var express = require('express');
var jwt = require('jsonwebtoken');
var rt = require('../lib/replayThread');

var V = '11111111-1111-4111-8111-111111111111';
function store() { var t = 1000000; var s = rt.create({ db: new Database(':memory:'), now: function () { return (t += 5000); } }); return s; }

test('comments, moments, replies and order', function () {
  var s = store();
  var a = s.add({ vodId: V, userId: 'u1', username: 'Ann', body: '  that drop at the end!  ', atSec: 720 });
  var b = s.add({ vodId: V, userId: 'u2', username: 'Bo', body: 'intro was great', atSec: 30 });
  var c = s.add({ vodId: V, userId: 'u3', username: 'Cy', body: 'no timestamp' });
  s.add({ vodId: V, userId: 'u2', username: 'Bo', body: 'agreed', parentId: a.id, atSec: 99 });
  assert.strictEqual(a.body, 'that drop at the end!');
  var byMoment = s.list(V, 'moment');
  assert.deepStrictEqual(byMoment.map(function (x) { return x.id; }), [b.id, a.id, c.id]);
  assert.strictEqual(byMoment[1].replies.length, 1);
  assert.strictEqual(byMoment[1].replies[0].atSec, null);   // replies don't carry a moment
  assert.deepStrictEqual(s.list(V, 'new').map(function (x) { return x.id; }), [c.id, b.id, a.id]);
  assert.strictEqual(s.count(V), 4);
});

test('bad input is refused', function () {
  var s = store();
  assert.throws(function () { s.add({ vodId: V, userId: 'u1', body: '   ' }); }, /empty/);
  var a = s.add({ vodId: V, userId: 'u1', body: 'hi' });
  var r = s.add({ vodId: V, userId: 'u2', body: 'reply', parentId: a.id });
  assert.throws(function () { s.add({ vodId: V, userId: 'u3', body: 'deep', parentId: r.id }); }, /one_level_of_replies/);
  assert.throws(function () { s.add({ vodId: 'other', userId: 'u3', body: 'x', parentId: a.id }); }, /parent_not_found/);
  assert.strictEqual(rt.cleanAt(-5), null);
  assert.strictEqual(rt.cleanAt('90.7'), 90);
  assert.strictEqual(rt.cleanAt(999999), null);
  assert.strictEqual(rt.cleanBody('x'.repeat(900)).length, rt.MAX_BODY);
});

test('contact details are hidden like in live chat', function () {
  var s = store();
  var c = s.add({ vodId: V, userId: 'u1', body: 'tip me on cashapp $bigtips or mail me a@b.co' });
  assert.ok(!/\$bigtips|a@b\.co/.test(c.body));
  assert.ok(c.redacted.length >= 1);
});

test('people are slowed down', function () {
  var t = 0;
  var s = rt.create({ db: new Database(':memory:'), now: function () { return t; } });
  s.add({ vodId: V, userId: 'u1', body: 'one' });
  t = 1000;
  assert.throws(function () { s.add({ vodId: V, userId: 'u1', body: 'two' }); }, /slow_down/);
  s.add({ vodId: V, userId: 'u2', body: 'someone else is fine' });
});

test('pins (max 3, top-level only) and removal', function () {
  var s = store();
  var ids = [1, 2, 3, 4].map(function (i) { return s.add({ vodId: V, userId: 'u' + i, body: 'c' + i }).id; });
  ids.slice(0, 3).forEach(function (id) { s.pin(V, id, true); });
  assert.throws(function () { s.pin(V, ids[3], true); }, /pin_limit/);
  assert.strictEqual(s.list(V, 'new')[0].pinned, true);
  var rep = s.add({ vodId: V, userId: 'u9', body: 'r', parentId: ids[0] });
  assert.throws(function () { s.pin(V, rep.id, true); }, /replies_cannot_be_pinned/);
  assert.throws(function () { s.remove(V, ids[0], 'u2', false); }, /forbidden/);
  s.remove(V, ids[0], 'creator', true);       // creator removes; the reply goes with it
  assert.strictEqual(s.count(V), 3);
  s.remove(V, ids[1], 'u2', false);           // author removes their own
  assert.strictEqual(s.count(V), 2);
});

test('routes: who can read, post, pin and delete', async function () {
  var vods = {}; vods[V] = { creatorId: 'host', isPublic: true };
  var P = '22222222-2222-4222-8222-222222222222'; vods[P] = { creatorId: 'host', isPublic: false };
  var app = express(); app.use(express.json());
  app.use('/api/replays', require('../routes/replayThread')({
    thread: store(),
    lookupVod: function (id, tenant, cb) { cb(null, vods[id] || null); },
    usernameOf: function (id) { return Promise.resolve(id === 'fan' ? 'Fanny' : null); },
  }));
  var srv = app.listen(0); var base = 'http://127.0.0.1:' + srv.address().port + '/api/replays/';
  var tk = function (u) { return { authorization: 'Bearer ' + jwt.sign({ userId: u, role: 'standard' }, process.env.JWT_SECRET), 'content-type': 'application/json' }; };
  var call = function (m, p, u, body) { return fetch(base + p, { method: m, headers: u ? tk(u) : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().then(function (j) { return [r.status, j]; }); }); };
  try {
    assert.strictEqual((await call('GET', V + '/thread'))[0], 200);                         // signed out can read a public replay
    assert.strictEqual((await call('POST', V + '/thread', null, { body: 'hi' }))[0], 401);   // but not post
    var made = await call('POST', V + '/thread', 'fan', { body: 'what a show', atSec: 61 });
    assert.strictEqual(made[0], 201); assert.strictEqual(made[1].username, 'Fanny');
    assert.strictEqual((await call('POST', V + '/thread/' + made[1].id + '/pin', 'fan', { pinned: true }))[0], 403);
    assert.strictEqual((await call('POST', V + '/thread/' + made[1].id + '/pin', 'host', { pinned: true }))[0], 200);
    var got = await call('GET', V + '/thread?sort=new', 'host');
    assert.strictEqual(got[1].isCreator, true); assert.strictEqual(got[1].comments[0].pinned, true);
    assert.strictEqual((await call('GET', P + '/thread', 'fan'))[0], 404);                  // private replay: only its creator
    assert.strictEqual((await call('GET', P + '/thread', 'host'))[0], 200);
    assert.strictEqual((await call('GET', 'not-a-uuid/thread'))[0], 404);
    assert.strictEqual((await call('DELETE', V + '/thread/' + made[1].id, 'someone'))[0], 403);
    assert.strictEqual((await call('DELETE', V + '/thread/' + made[1].id, 'host'))[0], 200);
  } finally { srv.close(); }
});

// clock() lives in a .jsx file Node can't import, so it is lifted out and run on its own.
test('moment labels', function () {
  var src = require('fs').readFileSync(require('path').join(__dirname, '../../frontend/src/components/ReplayDiscussion.jsx'), 'utf8');
  var body = src.slice(src.indexOf('export function clock'), src.indexOf('function ago'));
  var clock = new Function(body.replace('export function clock', 'return function'))();
  assert.strictEqual(clock(0), '0:00');
  assert.strictEqual(clock(74), '1:14');
  assert.strictEqual(clock(3725), '1:02:05');
});
