'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var snap = require('../lib/roomSnapshot');
var grace = require('../lib/reconnectGrace');
var roomInvite = require('../lib/roomInvite');

var H = '11111111-1111-4111-8111-111111111111', G = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333', V = '44444444-4444-4444-8444-444444444444';

function liveRoom() {
  var guests = new Map();
  guests.set('s1', { guestId: H, username: 'Hana', role: 'host' });
  guests.set('s2', { guestId: G, username: 'Gus', role: 'guest', producer: { secret: 'x' } });
  guests.set('s2b', { guestId: G, username: 'Gus', role: 'guest' }); // second device
  guests.set('s3', { guestId: C, username: 'Cora', role: 'cohost' });
  return { hostUserId: H, isLive: true, liveStartedAt: 1000, streamTitle: 'Friday show', stageLocked: true,
    panel: { on: true, seats: 4, askSeconds: 120, asker: { userId: V, until: 5 }, prevLocked: false },
    cohostIds: new Set([C]), stageApproved: new Set([G]), hostMuted: new Set([G]), guests: guests, viewers: new Set(['s9']) };
}

test('capture → write → load → restore brings a live room back with seats held', function() {
  var rooms = new Map([['room-a', liveRoom()], ['idle', { isLive: false, guests: new Map(), viewers: new Set(['x']) }]]);
  var priv = new Map([['room-a', true]]), sub = new Set(['room-a']), pins = new Map([['room-a', { id: 'm1', message: 'hi' }]]);
  var polls = new Map([['room-a', { timer: setTimeout(function() {}, 1), votes: new Map([['a', 1]]), question: 'q' }]]);
  clearTimeout(polls.get('room-a').timer);
  var inv = roomInvite.create(); var key = inv.lock('room-a'); inv.admit('room-a', V);
  var s = snap.capture(rooms, { maps: { private: priv, subOnly: sub, pinned: pins, poll: polls }, invites: inv }, 50000);
  assert.strictEqual(s.rooms.length, 1, 'an idle room with no one on stage is not carried over');
  var r = s.rooms[0];
  assert.deepStrictEqual(r.stage.map(function(p) { return p.userId + ':' + p.role; }), [H + ':host', G + ':guest', C + ':cohost'], 'one entry per person, not per device');
  assert.deepStrictEqual(r.settings.poll, { question: 'q' }, 'timers and nested maps dropped');
  assert.ok(JSON.stringify(s).indexOf('secret') === -1, 'producer objects are not written');

  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-')), f = path.join(dir, 'rooms.json');
  snap.write(f, s);
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
  var back = snap.load(f, 180000, 60000);
  assert.ok(back);
  assert.ok(!fs.existsSync(f), 'one-shot: deleted after reading');
  assert.strictEqual(snap.load(f, 180000, 60000), null);

  var rooms2 = new Map(), priv2 = new Map(), sub2 = new Set(), pins2 = new Map(), inv2 = roomInvite.create();
  var g = grace.create({ graceMs: 30000, setTimeout: function() { return 1; }, clearTimeout: function() {}, now: function() { return 100; } });
  var getRoom = function(id) { if (!rooms2.has(id)) rooms2.set(id, { guests: new Map(), viewers: new Set() }); return rooms2.get(id); };
  var n = snap.restore(back, { getRoom: getRoom, maps: { private: priv2, subOnly: sub2, pinned: pins2 }, invites: inv2,
    hold: function(roomId, room, uid, info) { g.hold(roomId, room, uid, Object.assign({}, info, { graceMs: 90000 })); } });
  assert.strictEqual(n, 1);
  var room = rooms2.get('room-a');
  assert.strictEqual(room.isLive, true); assert.strictEqual(room.streamTitle, 'Friday show'); assert.strictEqual(room.stageLocked, true);
  assert.ok(room.cohostIds.has(C)); assert.ok(room.stageApproved.has(G)); assert.ok(room.hostMuted.has(G));
  assert.deepStrictEqual(room.panel, { on: true, seats: 4, askSeconds: 120, asker: null, prevLocked: false }, 'question seat is free again');
  assert.deepStrictEqual(g.list(room).map(function(e) { return e.userId + ':' + e.role + ':' + (e.until - e.since); }), [H + ':host:90000', G + ':guest:90000', C + ':cohost:90000']);
  assert.ok(priv2.get('room-a') === true && sub2.has('room-a') && pins2.get('room-a').message === 'hi');
  assert.ok(inv2.mayEnter('room-a', V, ''), 'admitted people stay admitted');
  assert.ok(inv2.mayEnter('room-a', 'someone', key), 'the invite link keeps working');
  assert.ok(!inv2.mayEnter('room-a', 'someone', 'wrong'));
});

test('a stale, foreign or broken snapshot is ignored (and still deleted)', function() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-')), f = path.join(dir, 'rooms.json');
  snap.write(f, { v: 1, savedAt: 1000, rooms: [] });
  assert.strictEqual(snap.load(f, 180000, 1000 + 180001), null, 'older than the limit');
  assert.ok(!fs.existsSync(f));
  fs.writeFileSync(f, '{not json'); assert.strictEqual(snap.load(f, 180000, 2000), null); assert.ok(!fs.existsSync(f));
  snap.write(f, { v: 99, savedAt: 2000, rooms: [] }); assert.strictEqual(snap.load(f, 180000, 2000), null);
  snap.write(f, { v: 1, savedAt: 5000, rooms: [] }); assert.strictEqual(snap.load(f, 180000, 2000), null, 'from the future');
  assert.strictEqual(snap.load(path.join(dir, 'missing.json'), 180000, 2000), null);
});

test('stillPublishing: OBS paths still ready, not the SFU bridge or idle paths', function() {
  assert.deepStrictEqual(snap.stillPublishing([
    { name: 'live/abc-123', ready: true, source: 'rtmpConn' },
    { name: 'live/idle', ready: false, source: null },
    { name: 'live/bridge', ready: true, source: 'rtpSource' },
    { name: 'other/x', ready: true, source: 'rtmpConn' },
    { name: "live/x'; drop", ready: true, source: 'rtmpConn' },
  ]), ['abc-123']);
});

test('reconnectGrace: per-hold grace override', function() {
  var t = 0, fired = [];
  var g = grace.create({ graceMs: 30000, now: function() { return t; }, setTimeout: function(fn, ms) { fired.push(ms); return 1; }, clearTimeout: function() {} });
  var room = {};
  g.hold('r', room, 'a', { role: 'guest' }); g.hold('r', room, 'b', { role: 'guest', graceMs: 90000 });
  assert.deepStrictEqual(fired, [30000, 90000]);
});

test('index.js wiring: saved on SIGTERM before teardown, restored before listen, host told to resend GO LIVE', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var term = src.slice(src.indexOf("process.on('SIGTERM'"));
  assert.ok(term.indexOf('roomSnapshot.capture(') < term.indexOf('rtmp.stopAllFanouts'), 'captured before anything is torn down');
  var boot = src.slice(src.indexOf('mediasoup.createWorkers()'));
  assert.ok(boot.indexOf('roomSnapshot.load(') > 0 && boot.indexOf('roomSnapshot.load(') < boot.indexOf('server.listen('), 'restored before accepting connections');
  assert.match(src, /room\.restoredLive && room\.isLive\) \{ room\.restoredLive = false; socket\.emit\('live-restored'/);
  assert.match(boot, /NOT \(id::text = ANY\(\$1::text\[\]\)\)/);
});
