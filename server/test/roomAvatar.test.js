'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var av = require('../lib/roomAvatar');

test('only emoji pass as a room avatar', function() {
  ['🎭', '🦁', '👩🏽‍🎤', '🇺🇸', '❤️', '🔥🔥'].forEach(function(e) { assert.strictEqual(av.clean(e), e, e); });
  ['', null, 'A', 'ab', '<img>', 'http://x', '🎭<b>', '🎭a', '1️⃣', '🎭 x', 'x'.repeat(30)].forEach(function(e) { assert.strictEqual(av.clean(e), null, String(e)); });
});

test('looked up from the account, never for signed-out visitors', function() {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, avatar_emoji TEXT)");
  db.prepare('INSERT INTO user_profiles VALUES (?, ?)').run('u1', '🦊');
  db.prepare('INSERT INTO user_profiles VALUES (?, ?)').run('u2', '<script>');
  assert.strictEqual(av.lookup(db, 'u1'), '🦊');
  assert.strictEqual(av.lookup(db, 'u2'), null);
  assert.strictEqual(av.lookup(db, 'nobody'), null);
  assert.strictEqual(av.lookup(db, 'anon-123'), null);
  assert.strictEqual(av.lookup(null, 'u1'), null);
});
