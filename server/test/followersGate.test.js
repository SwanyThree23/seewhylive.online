'use strict';
var test = require('node:test');
var assert = require('node:assert');
var followersGate = require('../lib/followersGate');

var H = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var F = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
var X = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
var P = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

test('off by default; on, only followers, the host and people already present get in', async function() {
  var g = followersGate.create({ load: async function(h) { assert.strictEqual(h, H); return [F.toUpperCase()]; } });
  assert.strictEqual(g.mayEnter('r', X), true);
  assert.strictEqual(await g.enable('r', H, [P]), true);
  assert.strictEqual(g.isOn('r'), true);
  assert.strictEqual(g.mayEnter('r', F), true, 'follower (case-insensitive)');
  assert.strictEqual(g.mayEnter('r', H), true, 'host');
  assert.strictEqual(g.mayEnter('r', P), true, 'present when turned on');
  assert.strictEqual(g.mayEnter('r', X), false, 'stranger');
  assert.strictEqual(g.mayEnter('r', 'anon-123'), false, 'anonymous');
  assert.strictEqual(g.mayEnter('r', ''), false);
  g.disable('r');
  assert.strictEqual(g.mayEnter('r', X), true);
});

test('following lets you in at once; unfollowing blocks a new entry but not someone inside', async function() {
  var g = followersGate.create({ load: async function() { return []; } });
  await g.enable('r', H, []);
  assert.strictEqual(g.mayEnter('r', X), false);
  g.followed(H, X);
  assert.strictEqual(g.mayEnter('r', X), true);
  g.unfollowed(H, X);
  assert.strictEqual(g.mayEnter('r', X), true, 'already admitted on entry');
  g.followed(H, F); g.unfollowed(H, F);
  assert.strictEqual(g.mayEnter('r', F), false);
  g.followed('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', P);
  assert.strictEqual(g.mayEnter('r', P), false, 'following another creator does not count');
});

test('reloads in the background once stale; a failed load keeps the last good list', async function() {
  var t = 0, calls = 0, list = [F], fail = false;
  var g = followersGate.create({ now: function() { return t; }, refreshMs: 1000, load: async function() { calls++; if (fail) throw new Error('db'); return list; } });
  await g.enable('r', H, []);
  list = [F, X];
  assert.strictEqual(g.mayEnter('r', X), false);
  t = 2000; g.mayEnter('r', X);
  await new Promise(function(r) { setImmediate(r); }); await new Promise(function(r) { setImmediate(r); });
  assert.strictEqual(g.mayEnter('r', X), true, 'picked up after reload');
  assert.strictEqual(calls, 2);
  fail = true; t = 5000; g.mayEnter('r', P);
  await new Promise(function(r) { setImmediate(r); }); await new Promise(function(r) { setImmediate(r); });
  assert.strictEqual(g.mayEnter('r', F), true, 'kept after a failed reload');
});

test('a failed first load reports false and lets only host/present in', async function() {
  var g = followersGate.create({ load: async function() { throw new Error('down'); } });
  assert.strictEqual(await g.enable('r', H, [P]), false);
  assert.strictEqual(g.mayEnter('r', P), true);
  assert.strictEqual(g.mayEnter('r', F), false);
});
