'use strict';
var test = require('node:test');
var assert = require('node:assert');
var stageFollows = require('../lib/stageFollows');

var A = '11111111-1111-4111-8111-111111111111';
var B = '22222222-2222-4222-8222-222222222222';
var C = '33333333-3333-4333-8333-333333333333';
var D = '44444444-4444-4444-8444-444444444444';

test('returns only audience ids the query names, never stage ids or junk', async function() {
  var calls = [];
  var sf = stageFollows.create({ query: async function(s, a) { calls.push([s, a]); return [C, A, 'nope', D.toUpperCase()]; } });
  var ids = await sf.get('r1', [A, 'anon-1'], [B, C, A, 'x', D]);
  assert.deepStrictEqual(ids, [C, D]);
  assert.deepStrictEqual(calls[0], [[A], [B, C, D]]);
});

test('skips the query with an empty stage or audience', async function() {
  var n = 0;
  var sf = stageFollows.create({ query: async function() { n++; return []; } });
  assert.deepStrictEqual(await sf.get('r', [], [B]), []);
  assert.deepStrictEqual(await sf.get('r', [A], ['anon-2']), []);
  assert.strictEqual(n, 0);
});

test('caches per room until the stage or audience changes or the ttl passes', async function() {
  var t = 0, n = 0;
  var sf = stageFollows.create({ now: function() { return t; }, ttlMs: 1000, query: async function() { n++; return [B]; } });
  await sf.get('r', [A], [B, C]);
  await sf.get('r', [A], [C, B]);
  assert.strictEqual(n, 1, 'same people in another order is a cache hit');
  await sf.get('r', [A], [B, C, D]);
  assert.strictEqual(n, 2, 'a new audience member re-queries');
  t = 5000; await sf.get('r', [A], [B, C, D]);
  assert.strictEqual(n, 3, 'expired');
  sf.clear('r'); await sf.get('r', [A], [B, C, D]);
  assert.strictEqual(n, 4);
});

test('concurrent calls share one query; a failing query yields []', async function() {
  var n = 0;
  var sf = stageFollows.create({ query: async function() { n++; await new Promise(function(r) { setTimeout(r, 10); }); return [B]; } });
  var both = await Promise.all([sf.get('r', [A], [B]), sf.get('r', [A], [B])]);
  assert.deepStrictEqual(both, [[B], [B]]);
  assert.strictEqual(n, 1);
  var bad = stageFollows.create({ query: async function() { throw new Error('db down'); } });
  assert.deepStrictEqual(await bad.get('r', [A], [B]), []);
});
