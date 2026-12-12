'use strict';
// Team workspaces: only this workspace's owner/admin sees its creators, and the
// numbers come from real broadcast data instead of hard-coded zeros.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const bs = require('../lib/broadcastStats');
const workspaceAccess = require('../lib/workspaceAccess');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const jwt = require('jsonwebtoken');
const express = require('express');

test('teamTotals and liveHosts: per-creator numbers for a set of hosts', () => {
  let t = 1_000_000_000_000;
  const s = bs.create({ db: new Database(':memory:'), now: () => t });
  s.start('r1', { hostId: 'u1', title: 'Morning show' });
  s.join('r1', 'a', { userKey: 'v1' }); s.join('r1', 'b', { userKey: 'v2' });
  t += 30 * 60000; s.tick(() => null);
  s.end('r1');
  s.start('r2', { hostId: 'u2', title: 'Late set' });
  s.join('r2', 'c', { userKey: 'v3' });
  t += 5 * 60000;

  const totals = s.teamTotals(['u1', 'u2', 'u3'], 0);
  assert.strictEqual(totals.u1.broadcasts, 1);
  assert.strictEqual(totals.u1.viewers, 2);
  assert.strictEqual(totals.u1.watchHours, 1, 'two viewers × 30 min');
  assert.strictEqual(totals.u1.bestPeak, 2);
  assert.strictEqual(totals.u3.broadcasts, 0, 'hosts with no broadcasts still listed');
  assert.deepStrictEqual(Object.keys(s.teamTotals([], 0)), []);
  assert.strictEqual(s.teamTotals(['u1'], t).u1.broadcasts, 0, 'window respected');

  const live = s.liveHosts(['u1', 'u2']);
  assert.deepStrictEqual(Object.keys(live), ['u2']);
  assert.strictEqual(live.u2.watchingNow, 1);
  assert.strictEqual(live.u2.title, 'Late set');
  assert.strictEqual(live.u2.durationSec, 300);
  assert.deepStrictEqual(Object.keys(s.liveHosts(['u1'])), [], 'only the hosts asked about');
});

function accessDb(rows, fail) {
  return { query: async (sql, p) => {
    if (fail) throw new Error('db down');
    assert.match(sql, /FROM tenants/); assert.match(sql, /FROM users/);
    return { rows: [{ ok: rows.some((r) => r.tenant === p[0] && r.user === p[1]) }] };
  } };
}

async function run(mw, req) {
  return new Promise((done) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b }); } };
    mw(req, res, () => done({ code: 'next' }));
  });
}

test('workspaceAccess: a role claim alone does not open another workspace', async () => {
  const a = workspaceAccess.create({ db: accessDb([{ tenant: 't1', user: 'boss' }]) });
  assert.strictEqual((await run(a.requireManager, { tenantId: 't1', user: { id: 'boss', role: 'owner' } })).code, 'next');
  assert.strictEqual((await run(a.requireManager, { tenantId: 't2', user: { id: 'boss', role: 'owner' } })).code, 403, 'owner elsewhere');
  assert.strictEqual((await run(a.requireManager, { tenantId: 't1', user: { id: 'boss', role: 'host' } })).code, 403, 'role claim still required');
  assert.strictEqual((await run(a.requireManager, { tenantId: 't1', user: { id: 'stranger', role: 'admin' } })).code, 403);
  assert.strictEqual((await run(a.requireManager, { user: { id: 'boss', role: 'owner' } })).code, 403, 'no workspace');
  const down = workspaceAccess.create({ db: accessDb([], true) });
  assert.strictEqual((await run(down.requireManager, { tenantId: 't1', user: { id: 'boss', role: 'owner' } })).code, 503, 'fails closed');
});

test('agency routes: real numbers, live wall, and the workspace check', async () => {
  let t = Date.now();
  const stats = bs.create({ db: new Database(':memory:'), now: () => t });
  stats.start('r1', { hostId: 'c1', title: 'Sunday service' });
  stats.join('r1', 's1', { userKey: 'v1' }); stats.join('r1', 's2', { userKey: 'v2' });

  const users = [{ id: 'c1', username: 'grace', display_name: 'Grace', role: 'host', created_at: new Date(), revenue_cents: 0, tip_count: 0 },
    { id: 'c2', username: 'mo', display_name: null, role: 'host', created_at: new Date(), revenue_cents: 500, tip_count: 1 }];
  const fake = { query: async (sql, p) => {
    if (/AS ok/.test(sql)) return { rows: [{ ok: p[0] === 't1' && p[1] === 'boss' }] };
    if (/FROM users u/.test(sql)) return { rows: users };
    if (/FROM streams/.test(sql)) return { rows: /COUNT/.test(sql) ? [{ n: 0 }] : [] };
    if (/FROM super_chats/.test(sql)) return { rows: [{ total_revenue_cents: 500 }] };
    if (/COUNT\(\*\)::int AS n FROM users/.test(sql)) return { rows: [{ n: 2 }] };
    if (/FROM users/.test(sql)) return { rows: users };
    throw new Error('unexpected sql: ' + sql);
  } };
  const stub = (rel, exp) => { const f = require.resolve(rel); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('../db', fake);
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} });
  stub('../notifications', { sendTeamInviteEmail: async () => {} });
  delete require.cache[require.resolve('../routes/agency')];
  const app = express(); app.locals.broadcastStats = stats;
  app.use((req, _res, next) => { req.tenantId = req.headers['x-tenant']; next(); });
  app.use('/a', require('../routes/agency'));
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const get = (path, user, tenant) => fetch('http://127.0.0.1:' + server.address().port + '/a' + path, { headers: {
    authorization: 'Bearer ' + jwt.sign({ userId: user, role: 'owner', tenantId: tenant }, process.env.JWT_SECRET), 'x-tenant': tenant } })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    const wall = await get('/live', 'boss', 't1');
    assert.strictEqual(wall.status, 200);
    assert.strictEqual(wall.body.channels.length, 1);
    assert.strictEqual(wall.body.channels[0].display_name, 'Grace');
    assert.strictEqual(wall.body.channels[0].watching_now, 2);

    const creators = await get('/creators', 'boss', 't1');
    assert.strictEqual(creators.status, 200, JSON.stringify(creators.body));
    const grace = creators.body.find((c) => c.id === 'c1');
    assert.strictEqual(grace.is_live, true, 'live from broadcast data even without a streams row');
    assert.strictEqual(grace.watching_now, 2);
    assert.strictEqual(creators.body.find((c) => c.id === 'c2').is_live, false);

    t += 60 * 60000; stats.end('r1');
    const after = await get('/creators', 'boss', 't1');
    assert.strictEqual(after.body.find((c) => c.id === 'c1').total_viewers, 2);
    assert.strictEqual(after.body.find((c) => c.id === 'c1').watch_hours, 2);
    const kpis = await get('/analytics', 'boss', 't1');
    assert.strictEqual(kpis.body.total_viewers, 2);
    assert.strictEqual(kpis.body.total_watch_hours, 2);
    assert.strictEqual(kpis.body.total_broadcasts, 1);

    assert.strictEqual((await get('/creators', 'mallory', 't1')).status, 403, 'owner token from someone who is not this workspace’s owner');
    assert.strictEqual((await get('/live', 'boss', 't2')).status, 403, 'the owner of t1 cannot read t2');
  } finally { server.close(); }
});
