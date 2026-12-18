'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var chatReply = require('../lib/chatReply');

function mkdb() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE chat_history (id TEXT PRIMARY KEY, room_id TEXT, user_id TEXT, username TEXT, message TEXT, translated TEXT, lang TEXT, ts INTEGER, reply_to TEXT)');
  return db;
}
var A = '11111111-1111-4111-8111-111111111111';
var B = '22222222-2222-4222-8222-222222222222';

test('resolve reads the quote from this room only', function () {
  var db = mkdb();
  db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, ts) VALUES (?,?,?,?,?,?)').run(A, 'r1', 'u1', 'ana', 'hello   there', 1);
  assert.deepStrictEqual(chatReply.resolve(db, 'r1', A), { id: A, username: 'ana', text: 'hello there' });
  assert.strictEqual(chatReply.resolve(db, 'r2', A), null);
  assert.strictEqual(chatReply.resolve(db, 'r1', B), null);
  assert.strictEqual(chatReply.resolve(db, 'r1', 'not-an-id'), null);
  assert.strictEqual(chatReply.resolve(db, 'r1', { id: A }), null);
});

test('excerpt trims long messages on a word', function () {
  var long = 'word '.repeat(40);
  var e = chatReply.excerpt(long);
  assert.ok(e.length <= chatReply.MAX_EXCERPT);
  assert.ok(e.endsWith('…'));
  assert.ok(!/\s…$/.test(e));
});

test('attach adds quotes to history and drops the raw column', function () {
  var db = mkdb();
  db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, ts) VALUES (?,?,?,?,?,?)').run(A, 'r1', 'u1', 'ana', 'first', 1);
  var rows = [{ id: A, message: 'first', reply_to: null }, { id: B, message: 'second', reply_to: A }];
  var out = chatReply.attach(db, 'r1', rows);
  assert.strictEqual(out[0].replyTo, undefined);
  assert.ok(!('reply_to' in out[1]));
  assert.deepStrictEqual(out[1].replyTo, { id: A, username: 'ana', text: 'first' });
  assert.strictEqual(chatReply.attach(db, 'other', rows)[1].replyTo, undefined);
});
