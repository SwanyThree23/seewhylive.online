'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const jwt = require('jsonwebtoken');
const lib = require('../lib/staffRoles');

const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001';
const ANA = 'bbbbbbbb-0000-4000-8000-000000000002';
const BO = 'cccccccc-0000-4000-8000-000000000003';
const T = 't1';

// A tiny fake of the users table, enough for the queries lib/staffRoles.js sends.
function fakePg() {
  const users = [
    { id: OWNER, username: 'boss', display_name: 'Boss', account_type: 'owner', tenant_id: T },
    { id: ANA, username: 'Ana', display_name: 'Ana', account_type: 'standard', tenant_id: T },
    { id: BO, username: 'bo', display_name: 'Bo', account_type: 'standard', tenant_id: 'other' },
  ];
  const q = async (sql, p) => {
    assert.ok(!/email/i.test(sql), 'never reads email');
    if (/^UPDATE users/.test(sql)) { const u = users.find((x) => x.id === p[1] && x.tenant_id === p[2]); if (u) u.account_type = p[0]; return { rowCount: u ? 1 : 0 }; }
    if (/account_type IN/.test(sql)) return { rows: users.filter((u) => u.tenant_id === p[0] && ['admin', 'owner'].includes(u.account_type)) };
    if (/lower\(username\)/.test(sql)) return { rows: users.filter((u) => u.tenant_id === p[0] && u.username.toLowerCase() === p[1].toLowerCase()) };
    if (/id::text = \$2/.test(sql)) return { rows: users.filter((u) => u.tenant_id === p[0] && u.id === p[1]) };
    throw new Error('unexpected sql ' + sql);
  };
  return { q, users };
}

test('owner adds an admin by @handle; the team and the log show it', async () => {
  const pg = fakePg(); let t = 1000;
  const s = lib.create({ db: new Database(':memory:'), pgQuery: pg.q, now: () => t });
  const out = await s.setRole({ actorId: OWNER, tenantId: T, handle: '@ana', role: 'admin' });
  assert.deepStrictEqual(out, { id: ANA, handle: 'Ana', role: 'admin', changed: true });
  const l = await s.list(T);
  assert.deepStrictEqual(l.team.map((u) => [u.handle, u.role]).sort(), [['Ana', 'admin'], ['boss', 'owner']]);
  assert.deepStrictEqual(l.log.map((x) => [x.handle, x.label]), [['Ana', 'Admin']]);
  assert.strictEqual((await s.setRole({ actorId: OWNER, tenantId: T, handle: 'ana', role: 'admin' })).changed, false);
});

test('refuses: own role, the owner, unknown or other-workspace handles, and any role but admin/standard', async () => {
  const pg = fakePg();
  const s = lib.create({ db: new Database(':memory:'), pgQuery: pg.q });
  await assert.rejects(s.setRole({ actorId: OWNER, tenantId: T, handle: 'boss', role: 'standard' }), /own role/);
  await assert.rejects(s.setRole({ actorId: ANA, tenantId: T, handle: 'boss', role: 'standard' }), /owner's role/);
  await assert.rejects(s.setRole({ actorId: OWNER, tenantId: T, handle: 'bo', role: 'admin' }), /No account/);
  await assert.rejects(s.setRole({ actorId: OWNER, tenantId: T, handle: 'ana', role: 'owner' }), /Pick Admin/);
  await assert.rejects(s.setRole({ actorId: OWNER, tenantId: T, handle: '', role: 'admin' }), /handle/);
});

test('removing an admin takes effect at once: older tokens lose the admin role; a new admin token is fine', async () => {
  const pg = fakePg(); let t = 10_000_000;
  const db = new Database(':memory:');
  const s = lib.create({ db, pgQuery: pg.q, now: () => t });
  await s.setRole({ actorId: OWNER, tenantId: T, handle: 'ana', role: 'admin' });
  const iatBefore = Math.floor(t / 1000) + 5;
  assert.strictEqual(s.effectiveRole(ANA, 'admin', iatBefore), 'admin');
  t += 60_000;
  await s.setRole({ actorId: OWNER, tenantId: T, handle: 'ana', role: 'standard' });
  assert.strictEqual(s.effectiveRole(ANA, 'admin', iatBefore), 'viewer', 'old admin token is downgraded');
  assert.strictEqual(s.effectiveRole(ANA, 'standard', iatBefore), 'standard');
  assert.strictEqual(s.effectiveRole(OWNER, 'owner', 1), 'owner');
  // Survives a restart (kept in the database).
  const s2 = lib.create({ db, pgQuery: pg.q, now: () => t });
  assert.strictEqual(s2.effectiveRole(ANA, 'admin', iatBefore), 'viewer');
  t += 60_000;
  await s2.setRole({ actorId: OWNER, tenantId: T, handle: 'ana', role: 'admin' });
  assert.strictEqual(s2.effectiveRole(ANA, 'admin', Math.floor(t / 1000) + 1), 'admin', 'made admin again');
  s2.noteRoleChange(ANA, 'admin', 'viewer');
  assert.strictEqual(s2.effectiveRole(ANA, 'admin', Math.floor(t / 1000) - 1), 'viewer', 'older route records removals too');
});

test('middleware applies the role check to every request', () => {
  process.env.JWT_SECRET = 'staff-test';
  const auth = require('../middleware/auth');
  auth.setRoleCheck((uid, role) => (uid === ANA && role === 'admin' ? 'viewer' : role));
  const run = (claims) => { const req = { headers: { authorization: 'Bearer ' + jwt.sign(claims, 'staff-test') } }; let u = null; auth(req, { status: () => ({ json: () => {} }) }, () => { u = req.user; }); return u; };
  assert.strictEqual(run({ userId: ANA, role: 'admin' }).role, 'viewer');
  assert.strictEqual(run({ userId: OWNER, role: 'owner' }).role, 'owner');
  auth.setRoleCheck(null);
  assert.strictEqual(run({ userId: ANA, role: 'admin' }).role, 'admin');
});

test('wiring: team routes are operator-only; only the owner may change roles; nobody can be made owner', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.get\('\/api\/admin\/team', requireAuth, requireAuth\.requireSiteOperator/);
  assert.match(idx, /app\.post\('\/api\/admin\/team', requireAuth, requireAuth\.requireSiteOperator/);
  assert.match(idx, /if \(req\.user\.role !== 'owner'\) return res\.status\(403\)/);
  assert.match(idx, /requireAuth\.setRoleCheck\(staffRoles\.effectiveRole\)/);
  const rts = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  assert.match(rts, /var VALID_ROLES = \['host', 'cohost', 'guest', 'viewer', 'admin', 'standard'\];/);
});
