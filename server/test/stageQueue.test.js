'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var sq = require('../lib/stageQueue');

var ROOM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var HOST = '11111111-1111-4111-8111-111111111111';
var VIEWER = '22222222-2222-4222-8222-222222222222';
var OTHER = '33333333-3333-4333-8333-333333333333';

// Minimal stand-ins for socket.io and the room object index.js keeps.
function fakeIo() {
  var sockets = new Map();
  var emitted = [];
  return {
    sockets: { sockets: sockets },
    emitted: emitted,
    to: function(target) { return { emit: function(ev, data) { emitted.push({ to: target, ev: ev, data: data }); } }; },
    add: function(id, userId, role) {
      var s = { id: id, data: { roomId: ROOM, userId: userId, username: 'u-' + id, role: role } };
      sockets.set(id, s);
      return s;
    },
  };
}
function fakeRoom() { return { guests: new Map(), viewers: new Set(), userSockets: new Map() }; }
function ctx(io, closed) {
  return {
    io: io,
    addUserSocket: function(room, uid, sid) {
      if (!room.userSockets.has(uid)) room.userSockets.set(uid, new Set());
      room.userSockets.get(uid).add(sid);
    },
    buildGuestList: function(room) { return Array.from(room.guests.values()); },
    closeProducersOf: function(uid) { closed.push(uid); return ['p-video', 'p-audio']; },
  };
}
function setup() {
  var io = fakeIo();
  var room = fakeRoom();
  io.add('s-host', HOST, 'host');
  room.guests.set('s-host', { guestId: HOST, username: 'host', role: 'host' });
  io.add('s-v1', VIEWER, 'viewer');
  io.add('s-v2', VIEWER, 'viewer'); // same viewer on a second device
  room.viewers.add('s-v1'); room.viewers.add('s-v2');
  return { io: io, room: room };
}

test('approve puts the viewer on stage: role guest on every device, moved to guests', function() {
  var t = setup(); var closed = [];
  var r = sq.promote(ctx(t.io, closed), ROOM, t.room, VIEWER);
  assert.deepStrictEqual(r, { ok: true });
  ['s-v1', 's-v2'].forEach(function(sid) {
    assert.strictEqual(t.io.sockets.sockets.get(sid).data.role, 'guest');
    assert.strictEqual(t.room.guests.get(sid).role, 'guest');
    assert.ok(!t.room.viewers.has(sid));
  });
  assert.ok(t.io.emitted.some(function(e) { return e.ev === 'role-changed' && e.data.guestId === VIEWER && e.data.role === 'guest'; }));
  assert.ok(t.io.emitted.some(function(e) { return e.ev === 'roster-update'; }));
  assert.strictEqual(sq.mustWait(Object.assign(t.room, { stageLocked: true }), VIEWER), false, 'approved user may rejoin as guest');
});

test('promote is a no-op for someone already on stage', function() {
  var t = setup();
  var r = sq.promote(ctx(t.io, []), ROOM, t.room, HOST);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.already, true);
  assert.strictEqual(t.io.emitted.length, 0);
});

test('promote fails when the viewer has left the room', function() {
  var t = setup();
  var r = sq.promote(ctx(t.io, []), ROOM, t.room, OTHER);
  assert.deepStrictEqual(r, { ok: false, reason: 'not_in_room' });
});

test('promote refuses when the stage is full', function() {
  var t = setup();
  for (var i = 0; i < sq.MAX_ON_STAGE; i++) t.room.guests.set('g' + i, { guestId: 'id' + i, role: 'guest' });
  var r = sq.promote(ctx(t.io, []), ROOM, t.room, VIEWER);
  assert.deepStrictEqual(r, { ok: false, reason: 'stage_full' });
  assert.strictEqual(t.io.sockets.sockets.get('s-v1').data.role, 'viewer');
});

test('locked stage: an unapproved guest claim waits; unlocked stage stays open', function() {
  var t = setup();
  assert.strictEqual(sq.mustWait(t.room, OTHER), false, 'unlocked');
  t.room.stageLocked = true;
  assert.strictEqual(sq.mustWait(t.room, OTHER), true, 'locked, not approved');
  assert.strictEqual(sq.mustWait(t.room, HOST), false, 'already on stage');
  assert.strictEqual(sq.mustWait(undefined, OTHER), false, 'room not created yet');
});

test('BYPASS: accepting without an invite does nothing; invites expire', function() {
  var t = setup(); var now = 1000000;
  assert.strictEqual(sq.takeInvite(t.room, VIEWER, now), false, 'never invited');
  sq.addInvite(t.room, VIEWER, now);
  assert.strictEqual(sq.takeInvite(t.room, VIEWER, now + 1000), true);
  assert.strictEqual(sq.takeInvite(t.room, VIEWER, now + 2000), false, 'single use');
  sq.addInvite(t.room, VIEWER, now);
  assert.strictEqual(sq.takeInvite(t.room, VIEWER, now + sq.INVITE_TTL_MS + 1), false, 'expired');
});

test('remove from stage: back to viewer, producers closed, approval forgotten', function() {
  var t = setup(); var closed = [];
  var c = ctx(t.io, closed);
  sq.promote(c, ROOM, t.room, VIEWER);
  t.io.emitted.length = 0;
  assert.strictEqual(sq.demote(c, ROOM, t.room, VIEWER), true);
  ['s-v1', 's-v2'].forEach(function(sid) {
    assert.strictEqual(t.io.sockets.sockets.get(sid).data.role, 'viewer');
    assert.ok(t.room.viewers.has(sid));
    assert.ok(!t.room.guests.has(sid));
  });
  assert.deepStrictEqual(closed, [VIEWER]);
  var pc = t.io.emitted.filter(function(e) { return e.ev === 'producer-closed'; }).map(function(e) { return e.data.producerId; });
  assert.deepStrictEqual(pc, ['p-video', 'p-audio']);
  assert.ok(t.io.emitted.some(function(e) { return e.ev === 'role-changed' && e.data.role === 'viewer'; }));
  t.room.stageLocked = true;
  assert.strictEqual(sq.mustWait(t.room, VIEWER), true, 'must be approved again');
});

test('remove never demotes the host', function() {
  var t = setup();
  assert.strictEqual(sq.demote(ctx(t.io, []), ROOM, t.room, HOST), false);
  assert.strictEqual(t.room.guests.get('s-host').role, 'host');
});

test('only signed-in user ids (UUIDs) can queue', function() {
  assert.strictEqual(sq.isUserId(VIEWER), true);
  assert.strictEqual(sq.isUserId('anon-' + VIEWER), false);
  assert.strictEqual(sq.isUserId(undefined), false);
});

// index.js is too heavy to boot in a unit test (mediasoup), so check the
// wiring itself: each handler must go through the stage queue.
test('index.js routes the stage handlers through the stage queue', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  function handler(name) {
    var a = src.indexOf("socket.on('" + name + "'");
    assert.ok(a >= 0, name + ' handler exists');
    var b = src.indexOf('socket.on(', a + 10);
    return src.slice(a, b);
  }
  assert.match(handler('stage-join-approve'), /stageQueue\.promote\(/);
  assert.match(handler('stage-join-approve'), /_sjaMap\.has\(guestId\)/, 'approve requires a pending request');
  assert.match(handler('stage-invite-accept'), /stageQueue\.takeInvite\(/);
  assert.match(handler('stage-invite-accept'), /stageQueue\.promote\(/);
  assert.match(handler('stage-invite'), /stageQueue\.addInvite\(/);
  assert.match(handler('stage-remove'), /stageQueue\.demote\(/);
  assert.match(src, /role === 'guest' && _elevatedJwt\.indexOf\(_jwtRole\) < 0 && stageQueue\.mustWait\(/);
  assert.match(src, /ackPayload\.myRole\s+= role/);
  assert.match(src, /viewerAck\.myRole\s+= role/);
});
