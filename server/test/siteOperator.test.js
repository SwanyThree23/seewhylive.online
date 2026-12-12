'use strict';
// Things shared by the whole site (promo banner, state rankings) belong to the
// site's operators, not to every customer who owns a self-serve workspace.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const auth = require('../middleware/auth');

const MAIN = '00000000-0000-0000-0000-000000000001';

test('isSiteOperator', () => {
  const op = (role, tenantId) => auth.isSiteOperator({ user: role ? { id: 'u', role } : null, tenantId });
  assert.strictEqual(op('admin', 'some-workspace'), true);
  assert.strictEqual(op('owner', MAIN), true, 'owner of the main workspace');
  assert.strictEqual(op('owner', 'customer-workspace'), false, 'a customer who owns their own workspace');
  assert.strictEqual(op('host', MAIN), false);
  assert.strictEqual(op(null, MAIN), false);
});

test('the main workspace id matches resolveTenant', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'middleware', 'resolveTenant.js'), 'utf8');
  assert.match(src, new RegExp("DEFAULT_TENANT_ID = '" + MAIN + "'"));
});

test('site-wide write routes use it', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  for (const route of ["app.post('/api/state-rankings/results'", "app.put('/api/promo-banner'", "app.delete('/api/promo-banner'"]) {
    const body = src.slice(src.indexOf(route), src.indexOf(route) + 300);
    assert.match(body, /if \(!requireAuth\.isSiteOperator\(req\)\) return res\.status\(403\)/, route);
  }
});
