'use strict';
var test = require('node:test');
var assert = require('node:assert');
var presence = require('../lib/presenceRoster');

test('each connection gets a stable opaque key that finds its socket', function () {
  var p = presence.create();
  var base = { userId: 'u1', name: 'Ana', role: 'cohost' };
  p.update('r', 'sockA', base, { device: 'phone' }, 1000);
  p.update('r', 'sockB', base, { device: 'desktop' }, 1000);
  var devs = p.roster('r', 1000)[0].devices;
  assert.strictEqual(devs.length, 2);
  devs.forEach(function (d) { assert.match(d.key, /^[0-9a-f]{10}$/); assert.notStrictEqual(d.key, 'sockA'); });
  var phone = devs.find(function (d) { return d.device === 'phone'; });
  p.update('r', 'sockA', base, { device: 'phone', activity: 'typing' }, 5000);
  assert.strictEqual(p.roster('r', 5000)[0].devices.find(function (d) { return d.device === 'phone'; }).key, phone.key);
  assert.strictEqual(p.findSocket('r', 'u1', phone.key), 'sockA');
  assert.strictEqual(p.findSocket('r', 'u2', phone.key), null);
  assert.strictEqual(p.findSocket('r', 'u1', 'nope'), null);
});
