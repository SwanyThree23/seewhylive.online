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
  assert.ok(src.indexOf('preshow') === -1);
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

test('after the show ends viewers stop getting the cameras; people on camera keep them', function() {
  var r = room(false);
  r.showEnded = true;
  assert.ok(backstage.afterShow(r));
  assert.strictEqual(backstage.canReceive(r, 'fanSock', 'H'), false);
  assert.deepStrictEqual(backstage.visibleProducers(r, 'fanSock', LIST), []);
  ['hostSock', 'hostTv', 'guestSock', 'coSock'].forEach(function(sid) {
    assert.ok(backstage.canReceive(r, sid, 'H'), sid);
    assert.deepStrictEqual(backstage.visibleProducers(r, sid, LIST), LIST, sid);
  });
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /room\.isLive = false; room\.showEnded = true; _closeStageForViewers\(roomId, room\);/);
  assert.match(src, /if \(room\.showEnded\) \{ room\.showEnded = false; _sendStageTo\(roomId, room, _viewerSids\(roomId, room\)\); \}/);
  assert.match(src, /afterPromote: function\(roomId, room, userId\) \{ if \(!backstage\.afterShow\(room\)\) return;/);
  var sq = fs.readFileSync(path.join(__dirname, '..', 'lib', 'stageQueue.js'), 'utf8');
  assert.match(sq, /if \(ctx\.afterPromote\) ctx\.afterPromote\(roomId, room, userId\);/);
});

test('a creator\u2019s OBS channel is their own room', function() {
  var Database = require('better-sqlite3');
  var db = new Database(':memory:');
  var own = { u1: '11111111-1111-4111-8111-111111111111' };
  var pi = require('../lib/personalIngest').create({ db: db, host: 'ingest.example', roomFor: function(u) { return own[u] || null; } });
  var c = pi.credentials('u1');
  assert.strictEqual(c.channel_id, own.u1, 'a new channel is the creator\u2019s room');
  assert.strictEqual(pi.roomHost(own.u1), 'u1');
  var info = pi.info(c);
  assert.ok(info.obs_stream_key.indexOf(own.u1) === 0);
  assert.strictEqual(info.watch_path, '/embed/' + own.u1);
  // No room known: falls back to a fresh random channel
  var c2 = pi.credentials('u2');
  assert.match(c2.channel_id, /^[0-9a-f-]{36}$/);
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var fn = src.slice(src.indexOf('function myRoomId('), src.indexOf("app.get('/api/rooms/mine'"));
  assert.ok(fn.indexOf('SELECT channel_id FROM ingest_credentials') < fn.indexOf('SELECT room_id FROM user_rooms'), 'an existing OBS channel wins');
  assert.match(fn, /INSERT OR IGNORE INTO rooms \(room_id, host_id, created_at\)/);
});

test('after the show, the other devices of someone on camera still see the stage', function() {
  var r = room(false); r.showEnded = true;
  r.userSockets = new Map([['G', new Set(['guestSock', 'gPhone'])], ['F', new Set(['fanSock'])]]);
  assert.ok(backstage.canReceive(r, 'gPhone', 'H'), 'guest\u2019s phone');
  assert.strictEqual(backstage.canReceive(r, 'fanSock', 'H'), false);
});
