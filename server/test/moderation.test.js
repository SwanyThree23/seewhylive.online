'use strict';
var test = require('node:test');
var assert = require('node:assert');
var h = require('./helpers');
var router = require('../routes');

var api;
test.before(async function() { api = await h.startApi(router); });
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });

test('moderation/action no longer reports success for an action it did not take', async function() {
  var res = await h.call(api.base, 'POST', '/moderation/action', { user: 'host-1', role: 'host', body: { target_name: 'troll', action: 'ban', room_id: 'r1' } });
  assert.strictEqual(res.status, 501);
  var body = await res.json();
  assert.notStrictEqual(body.ok, true);
});

test('BYPASS: a viewer cannot use the real ban endpoint', async function() {
  var res = await h.call(api.base, 'POST', '/moderation/ban', { user: 'viewer-1', role: 'viewer', body: { bannedUserId: '33333333-3333-4333-8333-333333333333' } });
  assert.strictEqual(res.status, 403);
});
