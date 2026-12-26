'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var stripeMode = require('../lib/setupStatus').stripeMode;

test('payments mode comes from the key prefix only', function() {
  assert.strictEqual(stripeMode('sk' + '_test_' + 'x'.repeat(10)), 'test');
  assert.strictEqual(stripeMode('rk' + '_live_' + 'x'.repeat(10)), 'live');
  assert.strictEqual(stripeMode('something'), 'unknown');
  assert.strictEqual(stripeMode(''), null);
});

test('the public endpoint returns the mode word and nothing of the key', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var i = src.indexOf("app.get('/api/payments/mode'");
  assert.ok(i > 0);
  var body = src.slice(i, src.indexOf('\n});', i));
  assert.match(body, /res\.json\(\{ mode: m \|\| 'off' \}\)/);
  assert.doesNotMatch(body, /STRIPE_SECRET_KEY\s*[,)]\s*\}/);
});
