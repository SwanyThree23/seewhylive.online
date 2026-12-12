'use strict';
// Workspace settings, billing and per-broadcast analytics: a role claim alone
// must not open another workspace's data.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const bs = require('../lib/broadcastStats');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const jwt = require('jsonwebtoken');
const express = require('express');

// t1 is managed by "boss"; creator c1 belongs to t1, c9 to t2.
const members = { c1: 't1', c9: 't2', boss: 't1' };
const fakePg = { query: async (sql, p) => {
  if (/AS ok/.test(sql)) return { rows: [{ ok: p[0] === 't1' && p[1] === 'boss' }] };
  if (/SELECT 1 FROM users WHERE id::text = \$1 AND tenant_id::text = \$2/.test(sql)) return { rows: members[p[0]] === p[1] ? [{}] : [] };
  if (/FROM tenants WHERE id = \$1/.test(sql)) return { rows: [{ id: p[0], name: 'X', plan_tier: 'pro', theme_config: {}, active: true, owner_email: 'owner@example.com', stripe_customer_id: null }] };
  if (/^UPDATE tenants/.test(sql)) return { rowCount: 1 };
  throw new Error('unexpected sql: ' + sql);
} };

const tok = (uid, role, tenant) => ({ authorization: 'Bearer ' + jwt.sign({ userId: uid, role, tenantId: tenant }, process.env.JWT_SECRET), 'x-tenant': tenant, 'content-type': 'application/json' });
const withTenant = (req, _res, next) => { req.tenantId = req.headers['x-tenant']; next(); };
async function listen(app, fn) {
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  try { await fn('http://127.0.0.1:' + server.address().port); } finally { server.close(); }
}

test('broadcast detail: host, or a manager of the host’s workspace — not any owner', async () => {
  const stats = bs.create({ db: new Database(':memory:') });
  const mine = stats.start('r1', { hostId: 'c1' }); stats.end('r1');
  const theirs = stats.start('r9', { hostId: 'c9' }); stats.end('r9');
  const app = express(); app.use(withTenant);
  app.use('/bs', require('../broadcastStatsRoutes')(stats, () => null, fakePg));
  await listen(app, async (base) => {
    const get = (id, h) => fetch(base + '/bs/' + id, { headers: h }).then((r) => r.status);
    assert.strictEqual(await get(mine, tok('c1', 'host', 't1')), 200, 'host');
    assert.strictEqual(await get(mine, tok('boss', 'owner', 't1')), 200, 'manager of the creator’s workspace');
    assert.strictEqual(await get(theirs, tok('boss', 'owner', 't1')), 404, 'creator in another workspace');
    assert.strictEqual(await get(mine, tok('other', 'owner', 't1')), 404, 'owner claim without being this workspace’s owner');
    assert.strictEqual(await get(mine, tok('boss', 'host', 't1')), 404, 'no manager role');
  });
});

test('workspace settings and billing need this workspace’s owner or admin', async () => {
  const stub = (rel, exp) => { const f = require.resolve(rel); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('../db', fakePg);
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} });
  stub('../tenantBilling', { PLAN_FEATURES: {}, createTenantBillingPortalSession: async () => 'https://billing.example/portal' });
  delete require.cache[require.resolve('../routes/tenants')];
  const app = express(); app.use(express.json()); app.use(withTenant); app.use('/t', require('../routes/tenants'));
  await listen(app, async (base) => {
    const patch = (h) => fetch(base + '/t/me', { method: 'PATCH', headers: h, body: JSON.stringify({ name: 'Hijacked' }) }).then((r) => r.status);
    const portal = (h) => fetch(base + '/t/billing-portal', { method: 'POST', headers: h }).then((r) => r.status);
    assert.strictEqual(await patch(tok('other', 'owner', 't1')), 403, 'owner claim, not this workspace’s owner');
    assert.strictEqual(await portal(tok('other', 'admin', 't1')), 403);
    assert.strictEqual(await patch(tok('boss', 'owner', 't1')), 200);
    assert.strictEqual(await portal(tok('boss', 'owner', 't1')), 200);
    const asViewer = await (await fetch(base + '/t/me', { headers: tok('c1', 'viewer', 't1') })).json();
    assert.strictEqual(asViewer.owner_email, undefined, 'members do not see the owner’s email');
    const asOwner = await (await fetch(base + '/t/me', { headers: tok('boss', 'owner', 't1') })).json();
    assert.strictEqual(asOwner.owner_email, 'owner@example.com');
  });
});
