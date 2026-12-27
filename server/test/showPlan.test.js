'use strict';
const test = require('node:test');
const assert = require('node:assert');
const lib = require('../lib/showPlan');

test('show plan: segments are cleaned, capped and timed', () => {
  let t = 1000;
  const sp = lib.create({ now: () => t });
  assert.deepStrictEqual(sp.get('r').items, []);
  assert.strictEqual(sp.go('r', 0), null, 'no plan, nothing to start');
  assert.strictEqual(sp.set('r', 'nope'), null);
  const s = sp.set('r', [{ t: '  Hello <b>there</b>\n', min: 3.6 }, { t: '', min: 5 }, { t: 'Long', min: 999 }, { t: 'Short', min: 0 }, { t: 'x'.repeat(90), min: 'abc' }]);
  assert.deepStrictEqual(s.items, [{ t: 'Hello bthere/b', min: 4 }, { t: 'Long', min: 180 }, { t: 'Short', min: 1 }, { t: 'x'.repeat(60), min: 5 }]);
  assert.strictEqual(s.cur, -1);
  assert.strictEqual(sp.set('r', Array.from({ length: 30 }, (_, i) => ({ t: 'S' + i, min: 2 }))).items.length, 20);

  sp.set('r', [{ t: 'Intro', min: 2 }, { t: 'Guest', min: 10 }, { t: 'Q&A', min: 5 }]);
  let g = sp.go('r', 0); assert.strictEqual(g.cur, 0); assert.strictEqual(g.startedAt, 1000); assert.strictEqual(g.now, 1000);
  t = 5000; g = sp.next('r'); assert.strictEqual(g.cur, 1); assert.strictEqual(g.startedAt, 5000);
  assert.strictEqual(sp.go('r', 3), null); assert.strictEqual(sp.go('r', -2), null);
  // Editing keeps the running segment when it still exists.
  g = sp.set('r', [{ t: 'Intro', min: 2 }, { t: 'Guest', min: 12 }]); assert.strictEqual(g.cur, 1); assert.strictEqual(g.startedAt, 5000);
  t = 9000; g = sp.next('r'); assert.strictEqual(g.cur, -1, 'past the last segment the plan stops'); assert.strictEqual(g.startedAt, 0);
  g = sp.go('r', 1); g = sp.set('r', [{ t: 'Only', min: 1 }]); assert.strictEqual(g.cur, -1, 'running segment removed: stopped');
  assert.deepStrictEqual(sp.set('r', []).items, [], 'empty list clears');
  sp.set('r', [{ t: 'A', min: 1 }]); sp.forget('r'); assert.deepStrictEqual(sp.get('r').items, []);
});
