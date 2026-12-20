'use strict';
var test = require('node:test');
var assert = require('node:assert');
var RA = require('../lib/roleAudit');

test('records changes in order, with actor, target and time', function() {
  var t = 100; var a = RA.create({ now: function() { return t++; } });
  var e = a.record('r1', { actorId: 'h', actorName: 'Hana', targetId: 'g', targetName: 'Gil', from: 'guest', to: 'cohost' });
  assert.strictEqual(e.from, 'guest'); assert.strictEqual(e.to, 'cohost'); assert.strictEqual(e.at, 100);
  a.record('r1', { actorId: 'h', targetId: 'g', from: 'cohost', to: 'guest' });
  var l = a.list('r1');
  assert.strictEqual(l.length, 2);
  assert.strictEqual(l[1].actorName, 'Host');
  assert.strictEqual(l[1].targetName, 'Someone');
  assert.ok(l[1].id > l[0].id);
  assert.deepStrictEqual(a.list('r2'), []);
});

test('refuses no-ops, unknown roles and missing target', function() {
  var a = RA.create();
  assert.strictEqual(a.record('r', { targetId: 'g', from: 'guest', to: 'guest' }), null);
  assert.strictEqual(a.record('r', { targetId: 'g', from: 'guest', to: 'king' }), null);
  assert.strictEqual(a.record('r', { from: 'guest', to: 'cohost' }), null);
  assert.strictEqual(a.record('', { targetId: 'g', from: 'guest', to: 'cohost' }), null);
});

test('caps per room, strips control characters, list returns copies, clear', function() {
  var a = RA.create({ max: 3 });
  for (var i = 0; i < 5; i++) a.record('r', { targetId: 'g' + i, targetName: 'N\u0007' + i, from: 'viewer', to: 'stage' });
  var l = a.list('r');
  assert.strictEqual(l.length, 3);
  assert.strictEqual(l[0].targetId, 'g2');
  assert.strictEqual(l[0].targetName, 'N2');
  l[0].targetName = 'changed';
  assert.strictEqual(a.list('r')[0].targetName, 'N2');
  a.clear('r');
  assert.deepStrictEqual(a.list('r'), []);
});
