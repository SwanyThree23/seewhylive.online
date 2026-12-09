'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var roomStateLib = require('../lib/roomState');
var presenceLib = require('../lib/presenceRoster');
var pairingLib = require('../lib/displayPairing');

var HOST = { role: 'host', name: 'Domi' };

test('roomState: per-key versions, conflicts, roles, validation', function() {
  var rs = roomStateLib.create();
  var snap = rs.snapshot('r1');
  assert.strictEqual(snap.v, 0);
  assert.deepStrictEqual(snap.keys.chyron, { value: null, v: 0, by: null, at: 0 });

  var a = rs.patch('r1', 'chyron', { text: '  Breaking\u0007 news ', color: '#fff' }, 0, HOST, 1000);
  assert.strictEqual(a.ok, true);
  assert.strictEqual(a.entry.value.text, 'Breaking  news');
  assert.strictEqual(a.entry.value.color, '#fff');
  assert.strictEqual(a.entry.by, 'Domi');

  // Different key from an old global base: no conflict (per-key versions).
  assert.strictEqual(rs.patch('r1', 'layout', 'featured', 0, HOST, 1001).ok, true);
  // Same key from a stale base: conflict, current value returned for rollback.
  var c = rs.patch('r1', 'chyron', { text: 'Other' }, 0, { role: 'cohost', name: 'Co' }, 1002);
  assert.strictEqual(c.ok, false);
  assert.strictEqual(c.error, 'conflict');
  assert.strictEqual(c.entry.value.text, 'Breaking  news');
  // No baseV = last-writer-wins.
  assert.strictEqual(rs.patch('r1', 'chyron', { text: 'Other' }, undefined, HOST, 1003).ok, true);

  assert.strictEqual(rs.patch('r1', 'chyron', { text: 'x' }, undefined, { role: 'viewer' }).error, 'forbidden');
  assert.strictEqual(rs.patch('r1', 'chyron', { text: 'x' }, undefined, { role: 'guest' }).error, 'forbidden');
  assert.strictEqual(rs.patch('r1', 'nope', 1, undefined, HOST).error, 'unknown-key');
  assert.strictEqual(rs.patch('r1', 'layout', 'tetris', undefined, HOST).error, 'invalid');
  assert.strictEqual(rs.patch('r1', 'goal', { target: -5 }, undefined, HOST).error, 'invalid');
  assert.strictEqual(rs.patch('r1', 'pinned', '<script>', undefined, HOST).error, 'invalid');
  assert.strictEqual(rs.patch('r1', 'stageLocked', 'yes', undefined, HOST).error, 'invalid');
  assert.strictEqual(rs.patch('r1', 'chyron', { text: 'x', color: 'red;}' }, undefined, HOST).entry.value.color, '#C9A84C');
  // Empty chyron text clears.
  assert.strictEqual(rs.patch('r1', 'chyron', { text: '   ' }, undefined, HOST).entry.value, null);
  assert.strictEqual(rs.patch('r1', 'goal', { type: 'bogus', target: 99.9 }, undefined, HOST).entry.value.type, 'viewers');

  var t = rs.touch('r1', 'ticker', { text: 'Hi' }, 'Domi');
  assert.strictEqual(t.entry.value.text, 'Hi');
  assert.ok(t.v > a.v);
  assert.strictEqual(rs.touch('r1', 'bogus', 1), null);
  rs.drop('r1');
  assert.strictEqual(rs.snapshot('r1').v, 0);
});

test('presence: roster per user, devices, activity TTL, viewers hidden', function() {
  var p = presenceLib.create();
  var host = { userId: 'u1', name: 'Domi', role: 'host' };
  assert.strictEqual(p.update('r', 's1', host, { device: 'desktop' }, 1000), true);
  assert.strictEqual(p.update('r', 's2', host, { device: 'phone', view: 'control', activity: 'editing:chyron' }, 1000), true);
  // Throttled.
  assert.strictEqual(p.update('r', 's2', host, { device: 'phone', view: 'control', activity: null }, 1100), false);
  // ...but a view change right after join is never dropped.
  p.update('r', 's6', { userId: 'u7', name: 'J', role: 'cohost' }, null, 1000);
  assert.strictEqual(p.update('r', 's6', { userId: 'u7', name: 'J', role: 'cohost' }, { view: 'control' }, 1010), true);
  p.update('r', 's3', { userId: 'anon-1', name: 'v', role: 'viewer' }, {}, 1000);
  p.update('r', 's4', { userId: 'anon-2', name: 'TV', role: 'viewer' }, { device: 'tv', view: 'stage' }, 1000);
  p.update('r', 's5', { userId: 'u9', name: 'x', role: 'host' }, { activity: 'rm -rf' }, 1000);

  var r = p.roster('r', 2000);
  var ids = r.map(function(u) { return u.userId; }).sort();
  assert.deepStrictEqual(ids, ['anon-2', 'u1', 'u7', 'u9']);
  var u1 = r.filter(function(u) { return u.userId === 'u1'; })[0];
  assert.strictEqual(u1.devices.length, 2);
  assert.strictEqual(u1.activity, 'editing:chyron');
  assert.strictEqual(u1.activityDevice, 'phone', 'studio can say "Your phone is editing…"');
  assert.strictEqual(r.filter(function(u) { return u.userId === 'u9'; })[0].activity, null);

  assert.deepStrictEqual(p.expiredRooms(5000), []);
  assert.deepStrictEqual(p.expiredRooms(1000 + presenceLib.create().ACTIVITY_TTL_MS), ['r']);
  assert.strictEqual(p.roster('r', 20000).filter(function(u) { return u.userId === 'u1'; })[0].activity, null);

  assert.strictEqual(p.remove('r', 's1'), true);
  assert.strictEqual(p.remove('r', 's1'), false);
});

test('display pairing: 6-digit single-use codes with expiry and caps', function() {
  var db = new Database(':memory:');
  var dp = pairingLib.init(db);
  var a = dp.create('room-1', 'host-1', 'stage', 1000);
  assert.strictEqual(a.ok, true);
  assert.match(a.code, /^\d{6}$/);
  assert.strictEqual(a.expiresAt, 1000 + pairingLib.TTL_SEC);

  assert.deepStrictEqual(dp.claim('12', 1001), { ok: false, error: 'invalid' });
  var c = dp.claim(a.code.slice(0, 3) + ' ' + a.code.slice(3), 1001);
  assert.deepStrictEqual(c, { ok: true, roomId: 'room-1', view: 'stage' });
  assert.strictEqual(dp.claim(a.code, 1002).error, 'used');

  var b = dp.create('room-1', 'host-1', 'weird', 1000);
  assert.strictEqual(b.view, 'stage');
  assert.strictEqual(dp.claim(b.code, 1000 + pairingLib.TTL_SEC + 1).error, 'invalid', 'expired');

  dp.create('room-1', 'host-2', 'control', 5000);
  dp.create('room-1', 'host-2', 'stage', 5000);
  dp.create('room-1', 'host-2', 'stage', 5000);
  assert.strictEqual(dp.create('room-1', 'host-2', 'stage', 5000).error, 'too-many-codes');
});

test('index.js wires state, presence and pairing with permission checks', function() {
  var src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  ['state:get', 'state:patch', 'presence:update', 'presence:get', 'display:pair-create', 'display:pair-claim'].forEach(function(ev) {
    assert.ok(src.indexOf("socket.on('" + ev + "'") >= 0, ev);
  });
  // Legacy events write through to the versioned state.
  ['chyron', 'ticker', 'brb', 'goal', 'stageLocked', 'pinned'].forEach(function(k) {
    assert.ok(src.indexOf("stateTouch(") >= 0 && new RegExp("stateTouch\\([^)]*'" + k + "'").test(src), k);
  });
  var create = src.slice(src.indexOf("socket.on('display:pair-create'"), src.indexOf("socket.on('display:pair-claim'"));
  assert.match(create, /forbidden/);
  var claim = src.slice(src.indexOf("socket.on('display:pair-claim'"), src.indexOf("socket.on('ping-presence'"));
  assert.match(claim, /lim\.n > 10/);
  assert.match(src, /presence\.remove\(roomId, socket\.id\)/);
});
