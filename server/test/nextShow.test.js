'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var nextShow = require('../lib/nextShow');

function mkdb() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE rooms (room_id TEXT PRIMARY KEY, host_id TEXT); CREATE TABLE schedules (id TEXT PRIMARY KEY, title TEXT, scheduled_at INTEGER, creator_id TEXT)');
  db.prepare('INSERT INTO rooms VALUES (?,?)').run('r1', 'h1');
  return db;
}
var NOW = 1800000000000;
var S = NOW / 1000;

test('picks the host\'s soonest upcoming show', function () {
  var db = mkdb();
  db.prepare('INSERT INTO schedules VALUES (?,?,?,?)').run('a', 'Later', S + 7200, 'h1');
  db.prepare('INSERT INTO schedules VALUES (?,?,?,?)').run('b', 'Soon', S + 600, 'h1');
  db.prepare('INSERT INTO schedules VALUES (?,?,?,?)').run('c', 'Other host', S + 60, 'h2');
  assert.deepStrictEqual(nextShow.forRoom(db, 'r1', NOW), { id: 'b', title: 'Soon', startsAt: (S + 600) * 1000 });
});

test('a show that just started still counts; an old one does not', function () {
  var db = mkdb();
  db.prepare('INSERT INTO schedules VALUES (?,?,?,?)').run('a', 'Running late', S - 300, 'h1');
  assert.strictEqual(nextShow.forRoom(db, 'r1', NOW).id, 'a');
  db.prepare('DELETE FROM schedules').run();
  db.prepare('INSERT INTO schedules VALUES (?,?,?,?)').run('b', 'Yesterday', S - nextShow.LATE_GRACE_S - 1, 'h1');
  assert.strictEqual(nextShow.forRoom(db, 'r1', NOW), null);
});

test('unknown room gives null', function () {
  assert.strictEqual(nextShow.forRoom(mkdb(), 'nope', NOW), null);
  assert.strictEqual(nextShow.forRoom(mkdb(), '', NOW), null);
});
