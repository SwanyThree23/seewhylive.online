'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var aura = require('../aura');

test('AURA personality is kept per host, not shared', function() {
  aura.setMode('user:host-a', 'sassy');
  aura.setMode('user:host-b', 'calm');
  assert.strictEqual(aura.getMode('user:host-a'), 'sassy');
  assert.strictEqual(aura.getMode('user:host-b'), 'calm');
  assert.strictEqual(aura.getMode('user:someone-new'), 'hype');
  aura.setMode('user:host-a', 'not-a-mode');
  assert.strictEqual(aura.getMode('user:host-a'), 'sassy', 'unknown modes are ignored');
});

test('every room line uses the host\u2019s personality, and the endpoint accepts AURA\u2019s own modes', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var calls = idx.match(/aura\.trigger[A-Za-z]+\([^;]*\);/g) || [];
  assert.ok(calls.length >= 12);
  calls.forEach(function(c) { assert.match(c, /, cb, k\);$/, c); });
  assert.match(idx, /var _arKey = _arHost \? 'user:' \+ _arHost : undefined;[\s\S]{0,400}mode: aura\.getMode\(_arKey\)[\s\S]{0,120}\}, _arKey\);/);
  var routes = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  assert.match(routes, /var VALID_MODES = \['hype', 'sassy', 'calm', 'kind'\];/);
  assert.match(routes, /aura\.setMode\('user:' \+ uid, mode\)/);
  (routes.match(/aura\.trigger[A-Za-z]+\([^;]*\);/g) || []).forEach(function(c) { assert.match(c, /_modeKey\);$/, c); });
  var src = fs.readFileSync(path.join(__dirname, '..', 'aura.js'), 'utf8');
  ['hype', 'sassy', 'calm', 'kind'].forEach(function(m) { assert.match(src, new RegExp('\\n  ' + m + ': \\(')); });
});
