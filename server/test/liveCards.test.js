'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var lc = require('../lib/liveCards');

test('noteVisitor counts unique users and respects the cap', function() {
  var room = {};
  lc.noteVisitor(room, 'a'); lc.noteVisitor(room, 'a'); lc.noteVisitor(room, 'b');
  assert.strictEqual(lc.totalVisitors(room, 1), 2);
  lc.noteVisitor(room, null);
  assert.strictEqual(room.visitorIds.size, 2);
  var big = { visitorIds: new Set() };
  for (var i = 0; i < lc.MAX_VISITOR_IDS; i++) big.visitorIds.add('u' + i);
  lc.noteVisitor(big, 'extra');
  assert.strictEqual(big.visitorIds.size, lc.MAX_VISITOR_IDS);
  assert.strictEqual(lc.totalVisitors(big, 0), lc.MAX_VISITOR_IDS + 1);
});

test('totalVisitors is never below the people here now', function() {
  assert.strictEqual(lc.totalVisitors({}, 7), 7);
});

test('speaking flags expire and clear', function() {
  var room = {};
  lc.noteSpeaking(room, 'g1', true, 1000);
  assert.strictEqual(lc.isSpeaking(room, 'g1', 1000 + lc.SPEAKING_FRESH_MS - 1), true);
  assert.strictEqual(lc.isSpeaking(room, 'g1', 1000 + lc.SPEAKING_FRESH_MS), false);
  lc.noteSpeaking(room, 'g1', false, 2000);
  assert.strictEqual(lc.isSpeaking(room, 'g1', 2000), false);
});

test('summarizeStage hides ids, drops viewers, sorts speaker then role, caps faces', function() {
  var room = {};
  lc.noteSpeaking(room, 'g3', true, 5000);
  var list = [
    { guestId: 'g1', username: 'Guesty', role: 'guest' },
    { guestId: 'g2', username: 'Hosty', role: 'host' },
    { guestId: 'g3', username: 'Talker', role: 'guest' },
    { guestId: 'g4', username: 'Watcher', role: 'viewer' }
  ];
  for (var i = 0; i < 6; i++) list.push({ guestId: 'x' + i, username: 'X' + i, role: 'guest' });
  var out = lc.summarizeStage(room, list, 5001);
  assert.strictEqual(out.stageCount, 9);
  assert.strictEqual(out.stage.length, lc.MAX_STAGE_FACES);
  assert.deepStrictEqual(out.stage[0], { name: 'Talker', role: 'guest', speaking: true });
  assert.strictEqual(out.stage[1].name, 'Hosty');
  out.stage.forEach(function(f) {
    assert.deepStrictEqual(Object.keys(f).sort(), ['name', 'role', 'speaking']);
  });
});

test('index.js wires live cards into join, speaking and /api/rooms/live', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /liveCards\.noteVisitor\(room, userId\)/);
  assert.match(src, /liveCards\.noteSpeaking\(/);
  // /api/rooms/live (and the MCP bridge's list_live_rooms) serve liveRoomList().
  assert.match(src, /app\.get\('\/api\/rooms\/live'[\s\S]{0,240}liveRoomList\(\)/);
  var route = src.slice(src.indexOf('function liveRoomList()'));
  route = route.slice(0, route.indexOf('\n}\n'));
  assert.match(route, /roomPrivateMap\.has\(roomId\)/);
  assert.match(route, /liveCards\.summarizeStage\(/);
  assert.match(route, /hereNow:/);
  assert.doesNotMatch(route, /guestId:/);
});
