'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var embedChat = require('../lib/embedChat');

function mk() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE chat_history (id TEXT PRIMARY KEY, room_id TEXT, user_id TEXT, username TEXT, message TEXT, translated TEXT, lang TEXT, ts INTEGER)');
  return db;
}

test('latest messages, oldest first, without user ids; since filters', function () {
  var db = mk();
  for (var i = 1; i <= 35; i++) db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, ts) VALUES (?,?,?,?,?,?)').run('m' + i, 'r', 'secret-user', 'u' + i, 'hi ' + i, 1000 + i);
  db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, ts) VALUES (?,?,?,?,?,?)').run('x', 'other', 'u', 'o', 'nope', 5000);
  var t = 0; var c = embedChat.create({ db: db, now: function () { return t; } });
  var v = c.view('r', 0, { stage: 2, watching: 9, watchers: [{ n: 1, device: 'phone' }] });
  assert.strictEqual(v.messages.length, embedChat.LIMIT);
  assert.strictEqual(v.messages[0].id, 'm6');
  assert.strictEqual(v.messages[v.messages.length - 1].id, 'm35');
  assert.ok(!JSON.stringify(v).includes('secret-user'));
  assert.deepStrictEqual([v.stage, v.watching, v.watchers.length], [2, 9, 1]);
  assert.deepStrictEqual(c.view('r', 1033, {}).messages.map(function (m) { return m.id; }), ['m34', 'm35']);
});

test('answers are cached briefly per room', function () {
  var db = mk();
  var t = 0; var c = embedChat.create({ db: db, now: function () { return t; } });
  assert.strictEqual(c.recent('r').length, 0);
  db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, ts) VALUES (?,?,?,?,?,?)').run('a', 'r', 'u', 'n', 'hey', 1);
  assert.strictEqual(c.recent('r').length, 0);
  t += embedChat.CACHE_MS;
  assert.strictEqual(c.recent('r').length, 1);
});
