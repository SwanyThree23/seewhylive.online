'use strict';
var test = require('node:test');
var assert = require('node:assert');
var h = require('./helpers');
var router = require('../routes');

var api;
var ADMIN = '11111111-1111-4111-8111-111111111111';
var TARGET = '22222222-2222-4222-8222-222222222222';
test.before(async function() { api = await h.startApi(router); });
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });
test.beforeEach(function() { h.reset(); h.setRows(function(sql) { return /UPDATE users/.test(sql) ? [{ id: TARGET, role: 'host' }] : []; }); });

test('BYPASS: non-admins cannot list or change users', async function() {
  assert.strictEqual((await h.call(api.base, 'GET', '/admin/users', { user: TARGET, role: 'owner' })).status, 403);
  assert.strictEqual((await h.call(api.base, 'PATCH', '/admin/users/' + ADMIN + '/role', { user: TARGET, role: 'host', body: { role: 'admin' } })).status, 403);
  assert.strictEqual(h.queries.length, 0);
});

test('BYPASS: admin user list is limited to the admin’s tenant', async function() {
  var res = await h.call(api.base, 'GET', '/admin/users', { user: ADMIN, role: 'admin' });
  assert.strictEqual(res.status, 200);
  assert.match(h.queries[0].sql, /WHERE tenant_id = \$3/);
  assert.strictEqual(h.queries[0].params[2], 'tenant-1');
});

test('BYPASS: role change is limited to the admin’s tenant', async function() {
  var res = await h.call(api.base, 'PATCH', '/admin/users/' + TARGET + '/role', { user: ADMIN, role: 'admin', body: { role: 'host' } });
  assert.strictEqual(res.status, 200);
  // The old role is read first (same tenant), then the update (same tenant).
  assert.match(h.queries[0].sql, /^SELECT account_type FROM users WHERE id = \$1 AND tenant_id = \$2/);
  assert.deepStrictEqual(h.queries[0].params, [TARGET, 'tenant-1']);
  var upd = h.queries.filter(function(q) { return /^UPDATE users/.test(q.sql); })[0];
  assert.match(upd.sql, /AND tenant_id = \$3/);
  assert.deepStrictEqual(upd.params, ['host', TARGET, 'tenant-1']);
});

test('an admin cannot change their own role', async function() {
  var res = await h.call(api.base, 'PATCH', '/admin/users/' + ADMIN + '/role', { user: ADMIN, role: 'admin', body: { role: 'viewer' } });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(h.queries.length, 0);
});
