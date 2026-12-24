'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var pm = require('../lib/panelMode');
var stageQueue = require('../lib/stageQueue');

test('normalize clamps seats and question time', function() {
  assert.deepStrictEqual(pm.normalize({ on: 1, seats: 99, askSeconds: 7 }), { on: true, seats: 12, askSeconds: 120 });
  assert.deepStrictEqual(pm.normalize({ on: true, seats: 1, askSeconds: 300 }), { on: true, seats: 2, askSeconds: 300 });
  assert.strictEqual(pm.normalize({}).seats, 4);
});

test('on locks the stage; off restores the lock it found; question seat adds one', function() {
  var room = {};
  var r = pm.set(room, { on: true, seats: 3 }, false);
  assert.strictEqual(r.lockStage, true);
  assert.strictEqual(pm.limit(room), 3);
  assert.ok(pm.startAsk(room, 'u1', 'Ann', 1000).ok);
  assert.strictEqual(pm.limit(room), 4);
  assert.strictEqual(pm.startAsk(room, 'u2', 'Bo', 1000).reason, 'asker_busy');
  assert.strictEqual(room.panel.asker.until, 1000 + 120000);
  // changing settings keeps the asker and the lock it found
  pm.set(room, { on: true, seats: 5 }, true);
  assert.strictEqual(room.panel.asker.userId, 'u1');
  assert.strictEqual(room.panel.prevLocked, false);
  var off = pm.set(room, { on: false }, true);
  assert.strictEqual(off.lockStage, false, 'the stage was open before the panel');
  assert.strictEqual(off.endedAsker.userId, 'u1');
  assert.strictEqual(pm.limit(room), Infinity);
  assert.strictEqual(pm.set(room, { on: false }, false).changed, false);
  var locked = {}; pm.set(locked, { on: true }, true);
  assert.strictEqual(pm.set(locked, { on: false }, true).lockStage, true, 'a stage locked before stays locked');
});

test('endAsk only for the right person; publicState', function() {
  var room = {}; pm.set(room, { on: true, seats: 2, askSeconds: 60 }, false);
  pm.startAsk(room, 'u1', 'Ann', 0);
  assert.strictEqual(pm.endAsk(room, 'u2'), null);
  assert.ok(pm.isAsker(room, 'u1'));
  var st = pm.publicState(room, 2);
  assert.deepStrictEqual(st, { on: true, seats: 2, askSeconds: 60, onStage: 2, asker: { userId: 'u1', username: 'Ann', until: 60000 } });
  assert.strictEqual(pm.endAsk(room).userId, 'u1');
  assert.deepStrictEqual(pm.publicState({}, 0), { on: false });
});

test('stageQueue refuses past the panel seats with panel_full', function() {
  var room = { guests: new Map([['s1', { guestId: 'h' }], ['s2', { guestId: 'a' }]]), viewers: new Set(['s3']) };
  pm.set(room, { on: true, seats: 2 }, false);
  var ctx = { io: { in: function() { return { fetchSockets: function() {} }; }, sockets: { adapter: { rooms: new Map() }, sockets: new Map() } }, panelLimit: pm.limit };
  assert.strictEqual(stageQueue.promote(ctx, 'r', room, 'v').reason, 'panel_full');
});

test('index.js wires panel mode', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var set = src.slice(src.indexOf("socket.on('panel-mode:set'"), src.indexOf("socket.on('panel:end-ask'"));
  assert.match(set, /socket\.data\.role !== 'host' && socket\.data\.role !== 'cohost'\) return cb\(\{ ok: false, error: 'forbidden' \}\)/);
  var end = src.slice(src.indexOf("socket.on('panel:end-ask'"), src.indexOf("socket.on('panel:end-ask'") + 500);
  assert.match(end, /if \(!crew && !panelMode\.isAsker\(room, socket\.data\.userId\)\) return;/);
  assert.match(src, /var _sjaAsk = !!data\.ask && !_sjaBack && panelMode\.isOn\(room\)/);
  assert.match(src, /panelLimit: function\(room\) \{ return panelMode\.limit\(room\); \}/);
  assert.match(src, /if \(panelMode\.isOn\(_pnRoom\)\) io\.to\(socketId\)\.emit\('panel-mode'/);
});
