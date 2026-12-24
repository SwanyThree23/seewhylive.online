'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var backstage = require('../lib/backstage');

function room(isLive) {
  var guests = new Map([
    ['hostSock', { guestId: 'H', role: 'host' }],
    ['hostTv', { guestId: 'H', role: 'viewer' }],      // the host's TV board
    ['guestSock', { guestId: 'G', role: 'guest' }],
    ['coSock', { guestId: 'C', role: 'cohost' }],
    ['fanSock', { guestId: 'F', role: 'viewer' }],
  ]);
  return { hostUserId: 'H', isLive: isLive, guests: guests };
}
var LIST = [{ producerId: 'p1', guestId: 'H', kind: 'video' }, { producerId: 'p2', guestId: 'G', kind: 'audio' }];

test('before GO LIVE only the stage (and the host\u2019s own devices) see and hear each other', function() {
  var r = room(false);
  assert.ok(backstage.preshow(r));
  ['hostSock', 'hostTv', 'guestSock', 'coSock'].forEach(function(sid) {
    assert.ok(backstage.canReceive(r, sid, 'H'), sid);
    assert.deepStrictEqual(backstage.visibleProducers(r, sid, LIST), LIST, sid);
  });
  assert.strictEqual(backstage.canReceive(r, 'fanSock', 'H'), false);
  assert.deepStrictEqual(backstage.visibleProducers(r, 'fanSock', LIST), []);
});

test('once live, viewers get the stage; backstage rules still apply', function() {
  var r = room(true);
  assert.strictEqual(backstage.preshow(r), false);
  assert.ok(backstage.canReceive(r, 'fanSock', 'H'));
  assert.deepStrictEqual(backstage.visibleProducers(r, 'fanSock', LIST), LIST);
  backstage.set(r, 'G', true);
  assert.strictEqual(backstage.canReceive(r, 'fanSock', 'G'), false);
  assert.ok(backstage.canReceive(r, 'hostSock', 'G'));
  // A room nobody hosts (no hostUserId) is never held back.
  assert.strictEqual(backstage.preshow({ isLive: false, guests: new Map() }), false);
});

test('GO LIVE announces the stage to waiting viewers; END cuts them off; consume is gated', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /room\.isLive {8}= true;\s*room\.liveStartedAt = room\.liveStartedAt \|\| now;\s*if \(!wasAlreadyLive\) _announceStageToViewers\(roomId, room\);/);
  assert.match(src, /if \(room\) \{ room\.isLive = false; _closeStageForViewers\(roomId, room\); \}/);
  assert.match(src, /backstage\.canReceive\(room, sid, guestId\)\) io\.to\(sid\)\.emit\(ev, payload\)/);
  assert.ok(src.indexOf("io.to(roomId).emit('new-producer'") === -1, 'every new-producer goes through emitAboutGuest');
});

test('each creator gets their own unguessable room; the main room keeps its owner', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var fn = src.slice(src.indexOf('function myRoomId('), src.indexOf("app.get('/api/rooms/mine'"));
  assert.match(fn, /main && main\.host_id === uid\) return _MAIN_ROOM_ID/);
  assert.match(fn, /randomUUID\(\)/);
  assert.match(src, /app\.get\('\/api\/rooms\/mine', requireAuth,/);
  var app = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'App.jsx'), 'utf8');
  assert.match(app, /var APP_ID = URL_ROOM \|\| MAIN_ROOM_ID;/);
  assert.match(app, /HOME_READY\.then\(function\(\) \{ socket\.emit\('join-room', _payload/);
  assert.match(app, /ack\.error === 'forbidden' && _payload\.role === 'host'/);
});
