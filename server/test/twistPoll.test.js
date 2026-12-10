'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-twist-polls';
var test = require('node:test');
var assert = require('node:assert');
var express = require('express');
var jwt = require('jsonwebtoken');
var Database = require('better-sqlite3');

var db = new Database(':memory:');
db.exec("CREATE TABLE ep_series (id TEXT PRIMARY KEY, user_id TEXT, title TEXT)");
db.exec("CREATE TABLE ep_episodes (id TEXT PRIMARY KEY, series_id TEXT, user_id TEXT, season INTEGER, ep_number INTEGER, title TEXT)");
db.exec("CREATE TABLE ep_twist_polls (episode_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, question TEXT NOT NULL DEFAULT '', options TEXT NOT NULL DEFAULT '[]', winner_id TEXT, open INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)");
db.exec("CREATE TABLE ep_twist_votes (episode_id TEXT NOT NULL, voter_id TEXT NOT NULL, option_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (episode_id, voter_id))");
db.prepare("INSERT INTO ep_series VALUES ('s1', 'creator', 'Shadow Reign')").run();
db.prepare("INSERT INTO ep_episodes VALUES ('e1', 's1', 'creator', 1, 3, 'The Heir Returns')").run();

var base, server;
test.before(function () {
  var app = express();
  app.use(express.json());
  app.locals.db = db;
  app.use('/api/episodes', require('../routes/episodes'));
  return new Promise(function (r) { server = app.listen(0, function () { base = 'http://127.0.0.1:' + server.address().port + '/api/episodes'; r(); }); });
});
test.after(function () { server.close(); });

function tok(id) { return jwt.sign({ userId: id, role: 'viewer' }, process.env.JWT_SECRET, { algorithm: 'HS256' }); }
function call(method, path, user, body) {
  var h = { 'Content-Type': 'application/json' };
  if (user) h.Authorization = 'Bearer ' + tok(user);
  return fetch(base + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
    .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
}
var POLL = { question: 'What does Maya do?', options: [{ id: 'a', text: 'Burns the will' }, { id: 'b', text: 'Confronts Victor' }, { id: 'c', text: 'Leaves the city' }] };

test('only the episode owner can open a poll; 2 to 4 options', async function () {
  assert.strictEqual((await call('PUT', '/e1/twist', 'stranger', POLL))._status, 404);
  assert.strictEqual((await call('PUT', '/e1/twist', null, POLL))._status, 401);
  assert.strictEqual((await call('PUT', '/e1/twist', 'creator', { question: 'x', options: [{ id: 'a', text: 'one' }] }))._status, 400);
  var r = await call('PUT', '/e1/twist', 'creator', POLL);
  assert.strictEqual(r._status, 200);
  assert.strictEqual(r.open, true);
  assert.strictEqual(r.options.length, 3);
  assert.strictEqual(r.episode.series, 'Shadow Reign');
});

test('signed-in viewers vote once each, can change, owner cannot vote, no anonymous votes', async function () {
  await call('PUT', '/e1/twist', 'creator', POLL);
  assert.strictEqual((await call('POST', '/e1/twist/vote', null, { optionId: 'a' }))._status, 401);
  assert.strictEqual((await call('POST', '/e1/twist/vote', 'creator', { optionId: 'a' }))._status, 403);
  assert.strictEqual((await call('POST', '/e1/twist/vote', 'v1', { optionId: 'zzz' }))._status, 400);
  await call('POST', '/e1/twist/vote', 'v1', { optionId: 'a' });
  await call('POST', '/e1/twist/vote', 'v2', { optionId: 'a' });
  var r = await call('POST', '/e1/twist/vote', 'v1', { optionId: 'b' });
  assert.strictEqual(r.myVote, 'b');
  assert.strictEqual(r.total, 2);
  assert.deepStrictEqual(r.options.map(function (o) { return o.votes; }), [1, 1, 0]);
  var seen = await call('GET', '/e1/twist', 'v3');
  assert.strictEqual(seen.total, 2);
  assert.strictEqual(seen.myVote, null);
});

test('picking the winner closes voting; editing options drops votes for removed ones', async function () {
  await call('PUT', '/e1/twist', 'creator', POLL);
  await call('POST', '/e1/twist/vote', 'v4', { optionId: 'c' });
  assert.strictEqual((await call('POST', '/e1/twist/winner', 'v4', { optionId: 'c' }))._status, 404);
  var w = await call('POST', '/e1/twist/winner', 'creator', { optionId: 'b' });
  assert.strictEqual(w.winnerId, 'b');
  assert.strictEqual(w.open, false);
  assert.strictEqual((await call('POST', '/e1/twist/vote', 'v5', { optionId: 'a' }))._status, 409);
  var r = await call('PUT', '/e1/twist', 'creator', { question: 'Again', options: POLL.options.slice(0, 2) });
  assert.strictEqual(r.open, true);
  assert.strictEqual(r.winnerId, null);
  assert.ok(!r.options.some(function (o) { return o.id === 'c'; }));
  assert.strictEqual(db.prepare("SELECT COUNT(*) AS n FROM ep_twist_votes WHERE option_id = 'c'").get().n, 0);
});

test('missing poll is 404; owner can delete it', async function () {
  assert.strictEqual((await call('GET', '/nope/twist', 'v1'))._status, 404);
  assert.strictEqual((await call('DELETE', '/e1/twist', 'creator'))._status, 200);
  assert.strictEqual((await call('GET', '/e1/twist', 'v1'))._status, 404);
});
