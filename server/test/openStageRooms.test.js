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

test('everyone in the room sees everyone on camera, live or not; backstage still hidden', function() {
  var r = room(false);
  ['hostSock', 'hostTv', 'guestSock', 'coSock', 'fanSock'].forEach(function(sid) {
    assert.ok(backstage.canReceive(r, sid, 'H'), sid);
    assert.deepStrictEqual(backstage.visibleProducers(r, sid, LIST), LIST, sid);
  });
  backstage.set(r, 'G', true);
  assert.strictEqual(backstage.canReceive(r, 'fanSock', 'G'), false);
  assert.ok(backstage.canReceive(r, 'hostSock', 'G'));
});

test('open stage: turning your camera on joins it; a locked stage, or a removed guest, asks the host', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var h = src.slice(src.indexOf("socket.on('stage-join-request'"), src.indexOf("socket.on('stage-join-approve'"));
  assert.match(h, /if \(!room\.stageLocked && !\(room\.stageRemoved && room\.stageRemoved\.has\(_sjrGuestId\)\)\) \{\s*var _sjrRes = stageQueue\.promote\(_stageCtx, roomId, room, _sjrGuestId\);/);
  assert.match(h, /stage-join-failed', \{ guestId: _sjrGuestId, reason: _sjrRes\.reason, self: true \}/);
  assert.ok(h.indexOf('stageQueue.isUserId(_sjrGuestId)') < h.indexOf('stageQueue.promote'), 'signed-in only');
  var rm = src.slice(src.indexOf("socket.on('stage-remove'"), src.indexOf("socket.on('stage-remove'") + 1500);
  assert.match(rm, /room\.stageRemoved\.add\(guestId\)/);
  // promote keeps the 21+ and seat checks for open joins too
  var sq = fs.readFileSync(path.join(__dirname, '..', 'lib', 'stageQueue.js'), 'utf8');
  assert.match(sq, /ctx\.canBroadcast && !ctx\.canBroadcast\(userId\)/);
  assert.ok(src.indexOf('_announceStageToViewers') === -1 && src.indexOf('preshow') === -1);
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
