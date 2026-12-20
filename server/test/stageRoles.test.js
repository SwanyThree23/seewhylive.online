'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var load = function() { return import(path.join(__dirname, '..', '..', 'frontend', 'src', 'stageRoles.js')); };

test('guest to co-host gains the crew controls, loses nothing', async function() {
  var m = await load();
  var d = m.roleDiff('guest', 'cohost');
  assert.deepStrictEqual(d.loses, []);
  var g = d.gains.map(function(x) { return x.id; });
  ['invite', 'remove', 'mute', 'roles', 'codes'].forEach(function(id) { assert.ok(g.indexOf(id) >= 0, id); });
  assert.ok(g.indexOf('live') < 0, 'co-hosts never get go-live');
});

test('co-host back to guest loses exactly what was gained', async function() {
  var m = await load();
  var up = m.roleDiff('guest', 'cohost').gains.map(function(x) { return x.id; }).sort();
  var down = m.roleDiff('cohost', 'guest');
  assert.deepStrictEqual(down.loses.map(function(x) { return x.id; }).sort(), up);
  assert.deepStrictEqual(down.gains, []);
});

test('every listed power has a label; legend covers every role', async function() {
  var m = await load();
  m.LEGEND_ORDER.forEach(function(r) {
    assert.ok(m.ROLE_INFO[r], r);
    m.ROLE_INFO[r].powers.forEach(function(p) { assert.ok(p && p.label, r + ':' + (p && p.id)); });
  });
  assert.deepStrictEqual(m.roleDiff('viewer', 'viewer'), { gains: [], loses: [] });
  assert.ok(m.roleDiff('unknown', 'guest').gains.length > 0);
});

test('audit phrases', async function() {
  var m = await load();
  assert.strictEqual(m.auditPhrase({ from: 'guest', to: 'cohost' }), 'made a co-host');
  assert.strictEqual(m.auditPhrase({ from: 'cohost', to: 'guest' }), 'no longer a co-host');
  assert.strictEqual(m.auditPhrase({ from: 'viewer', to: 'stage' }), 'brought on stage');
  assert.strictEqual(m.auditPhrase({ from: 'backstage', to: 'stage' }), 'put on air');
  assert.strictEqual(m.auditPhrase({ from: 'audience', to: 'removed' }), 'removed from the room');
});
