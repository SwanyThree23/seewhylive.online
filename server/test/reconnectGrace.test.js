'use strict';
var test = require('node:test');
var assert = require('node:assert');
var rg = require('../lib/reconnectGrace');

function fakeClock() {
  var t = 1000, timers = [], id = 0;
  return {
    now: function() { return t; },
    setTimeout: function(fn, ms) { var h = { id: ++id, at: t + ms, fn: fn }; timers.push(h); return h; },
    clearTimeout: function(h) { timers = timers.filter(function(x) { return x !== h; }); },
    tick: function(ms) { t += ms; var due = timers.filter(function(x) { return x.at <= t; }); timers = timers.filter(function(x) { return x.at > t; }); due.forEach(function(x) { x.fn(); }); },
    pending: function() { return timers.length; },
  };
}

test('isAbrupt only for network-level drops', function() {
  ['transport close', 'transport error', 'ping timeout', 'parse error'].forEach(function(r) { assert.strictEqual(rg.isAbrupt(r), true, r); });
  ['client namespace disconnect', 'server namespace disconnect', 'server shutting down', '', undefined].forEach(function(r) { assert.strictEqual(rg.isAbrupt(r), false, String(r)); });
});

test('hold → expire calls onExpire once and releases the seat', function() {
  var c = fakeClock(), expired = [];
  var g = rg.create({ graceMs: 5000, now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
    onExpire: function(roomId, room, userId) { expired.push(roomId + ':' + userId); } });
  var room = {};
  var e = g.hold('r1', room, 'u1', { username: 'Ann', role: 'guest' });
  assert.strictEqual(e.until, 6000);
  assert.ok(g.isHeld(room, 'u1'));
  assert.ok(g.any(room));
  assert.deepStrictEqual(g.list(room), [{ userId: 'u1', username: 'Ann', role: 'guest', since: 1000, until: 6000 }]);
  c.tick(4999); assert.deepStrictEqual(expired, []);
  c.tick(1); assert.deepStrictEqual(expired, ['r1:u1']);
  assert.ok(!g.any(room));
});

test('take before expiry cancels the timer', function() {
  var c = fakeClock(), expired = 0;
  var g = rg.create({ graceMs: 5000, now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, onExpire: function() { expired++; } });
  var room = {};
  g.hold('r1', room, 'u1', {});
  assert.strictEqual(g.take(room, 'u1').role, 'guest');
  assert.strictEqual(g.take(room, 'u1'), null);
  assert.strictEqual(c.pending(), 0);
  c.tick(10000); assert.strictEqual(expired, 0);
});

test('re-hold restarts the window; forget clears everything', function() {
  var c = fakeClock(), expired = 0;
  var g = rg.create({ graceMs: 5000, now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, onExpire: function() { expired++; } });
  var room = {};
  g.hold('r1', room, 'u1', {});
  c.tick(4000);
  g.hold('r1', room, 'u1', {});
  c.tick(4000); assert.strictEqual(expired, 0);
  c.tick(1000); assert.strictEqual(expired, 1);
  g.hold('r1', room, 'a', {}); g.hold('r1', room, 'b', {});
  g.forget(room);
  assert.ok(!g.any(room)); assert.strictEqual(c.pending(), 0);
  assert.strictEqual(g.hold('r1', null, 'x', {}), null);
  assert.strictEqual(rg.create({}).graceMs, rg.DEFAULT_GRACE_MS);
});
