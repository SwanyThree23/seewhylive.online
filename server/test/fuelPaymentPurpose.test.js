'use strict';
// FUEL is credited only for a PaymentIntent created as a FUEL purchase for the caller.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
const fnSrc = src.slice(src.indexOf('function _fuelIntentIsMine'), src.indexOf('\n}\n', src.indexOf('function _fuelIntentIsMine')) + 2);
const isMine = new Function(fnSrc + '\nreturn _fuelIntentIsMine;')();
const ME = '11111111-1111-4111-8111-111111111111';

test('only FUEL intents for the same user count', () => {
  assert.strictEqual(isMine({ metadata: { type: 'fuel', userId: ME } }, ME), true);
  assert.strictEqual(isMine({ metadata: { type: 'ppv', userId: ME } }, ME), false, 'a pay-per-view payment');
  assert.strictEqual(isMine({ metadata: { type: 'gift' } }, ME), false, 'a gift');
  assert.strictEqual(isMine({ metadata: { type: 'fuel', userId: 'someone-else' } }, ME), false, "someone else's purchase");
  assert.strictEqual(isMine({ metadata: {} }, ME), false);
  assert.strictEqual(isMine({}, ME), false);
});

test('both FUEL credit routes check it after the payment succeeded', () => {
  for (const route of ["app.post('/api/fuel/purchase'", "app.post('/api/fuel/confirm'"]) {
    const i = src.indexOf(route); assert.ok(i > 0, route);
    const body = src.slice(i, src.indexOf('\n});', i));
    assert.match(body, /if \(!_fuelIntentIsMine\(pi, userId\)\) return res\.status\(400\)/, route);
    assert.ok(body.indexOf('_fuelIntentIsMine') < body.indexOf('db.transaction'), route + ': before crediting');
  }
});
