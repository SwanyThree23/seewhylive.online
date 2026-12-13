'use strict';
// lib/workspaceStore.js against a real Postgres that has the workspaces
// migration applied. Skipped unless WORKSPACES_TEST_PG_URL is set, e.g. to the
// throwaway database supabase/tests/workspaces/run.sh builds (pass --keep).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const URL_ = process.env.WORKSPACES_TEST_PG_URL;

test('workspace store on Postgres', { skip: !URL_ && 'WORKSPACES_TEST_PG_URL not set' }, async () => {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: URL_ });
  const db = { pool, query: (q, p) => pool.query(q, p) };
  const W = require('../lib/workspaces');
  const svc = W.create({ store: require('../lib/workspaceStore').create({ db }), appUrl: 'https://app.example' });
  const T = '00000000-0000-0000-0000-000000000001';
  const run = crypto.randomBytes(3).toString('hex');
  const id = {};
  try {
    for (const k of ['own', 'adm', 'edt', 'viw', 'out']) {
      id[k] = crypto.randomUUID();
      await pool.query('INSERT INTO users (id, email, username, display_name) VALUES ($1, $2, $3, $4)', [id[k], k + run + '@example.com', k + '_' + run, 'User ' + k]);
    }
    const list = await svc.listMine(T, id.own);
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].slug, 'own-' + run);
    assert.strictEqual(list[0].role, 'owner');
    await svc.listMine(T, id.own);
    assert.strictEqual((await pool.query('SELECT count(*)::int n FROM workspaces WHERE owner_id = $1', [id.own])).rows[0].n, 1);

    const slug = 'team-' + run;
    const ws = await svc.createWorkspace(T, id.own, { name: 'Team ' + run, slug }, '203.0.113.7');
    await assert.rejects(svc.createWorkspace(T, id.out, { name: 'x', slug }), { code: 'slug_taken' });
    const found = await require('../lib/workspaceStore').create({ db }).findBySlug(T, slug);
    assert.strictEqual(found.id, ws.id);

    for (const [k, role] of [['adm', 'admin'], ['edt', 'editor'], ['viw', 'viewer']]) {
      const inv = await svc.createInvite(ws, id.own, 'owner', { email: k + run + '@Example.com', role }, '203.0.113.7');
      if (k === 'viw') await assert.rejects(svc.acceptInvite(id.out, inv.invite_url.split('#token=')[1]), { code: 'email_mismatch' });
      const acc = await svc.acceptInvite(id[k], inv.invite_url.split('#token=')[1], '::ffff:203.0.113.8');
      assert.strictEqual(acc.role, role);
      await assert.rejects(svc.acceptInvite(id[k], inv.invite_url.split('#token=')[1]), { code: 'invite_not_found' });
    }
    await assert.rejects(svc.createInvite(ws, id.own, 'owner', { email: 'edt' + run + '@example.com', role: 'viewer' }), { code: 'already_a_member' });
    const open = await svc.createInvite(ws, id.own, 'owner', { email: 'later' + run + '@example.com', role: 'viewer' });
    await assert.rejects(svc.createInvite(ws, id.own, 'owner', { email: 'later' + run + '@example.com', role: 'viewer' }), { code: 'already_invited' });
    const resent = await svc.resendInvite(ws, id.own, 'owner', open.invite.id);
    assert.notStrictEqual(resent.invite_url, open.invite_url);
    assert.strictEqual((await svc.listInvites(ws)).length, 1);
    await svc.revokeInvite(ws, id.own, 'owner', open.invite.id);
    assert.strictEqual((await svc.listInvites(ws)).length, 0);
    const stored = (await pool.query('SELECT token_hash FROM workspace_invites WHERE workspace_id = $1', [ws.id])).rows;
    assert.ok(stored.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash)));

    const members = await svc.listMembers(ws, 'admin');
    assert.deepStrictEqual(members.map((m) => m.role), ['owner', 'admin', 'editor', 'viewer']);
    assert.strictEqual(await svc.roleIn(id.edt, ws.id), 'editor');
    assert.strictEqual(await svc.hasPermission(id.edt, ws.id, 'stream.edit'), true);
    assert.strictEqual(await svc.hasPermission(id.out, ws.id, 'workspace.view'), false);

    await svc.changeRole(ws, id.own, 'owner', id.viw, 'moderator');
    assert.strictEqual(await svc.roleIn(id.viw, ws.id), 'moderator');
    await svc.removeMember(ws, id.viw, 'moderator', id.viw);
    assert.strictEqual(await svc.roleIn(id.viw, ws.id), null);

    await svc.transferOwnership(ws, id.own, id.adm);
    const after = (await pool.query('SELECT owner_id::text o, stripe_account_id s FROM workspaces WHERE id = $1', [ws.id])).rows[0];
    assert.strictEqual(after.o, id.adm);
    assert.strictEqual(await svc.roleIn(id.own, ws.id), 'admin');
    assert.strictEqual(await svc.roleIn(id.adm, ws.id), 'owner');

    const ws2 = await svc.updateSettings(Object.assign({}, ws, { tenant_id: T }), id.adm, { name: 'Renamed', brand_colors: { primary: '#123456' } });
    assert.strictEqual(ws2.name, 'Renamed');
    assert.deepStrictEqual(ws2.brand_colors, { primary: '#123456' });

    await new Promise((r) => setTimeout(r, 100));
    const feed = await svc.listAudit(ws, 'viewer', { limit: 100 });
    const actions = feed.map((e) => e.action);
    for (const a of ['workspace.created', 'invite.created', 'member.joined', 'invite.resent', 'invite.revoked', 'member.role_changed', 'member.left', 'ownership.transferred', 'workspace.settings_updated']) {
      assert.ok(actions.includes(a), 'audit has ' + a);
    }
    assert.ok(feed.every((e) => !('ip_address' in e)));
    assert.ok(!feed.some((e) => e.new_value && e.new_value.email), 'viewers do not see invitee emails');
    const ips = (await pool.query('SELECT DISTINCT host(ip_address) ip FROM audit_logs WHERE workspace_id = $1 AND ip_address IS NOT NULL ORDER BY 1', [ws.id])).rows.map((r) => r.ip);
    assert.deepStrictEqual(ips, ['203.0.113.7', '203.0.113.8']);
    const page2 = await svc.listAudit(ws, 'viewer', { before: feed[1].id, limit: 100 });
    assert.strictEqual(page2.length, feed.length - 2);

    await svc.deleteWorkspace(ws, id.adm);
    assert.strictEqual(await svc.roleIn(id.edt, ws.id), null, 'deleted workspace has no members');
  } finally {
    await pool.query('DELETE FROM audit_logs WHERE workspace_id IN (SELECT id FROM workspaces WHERE owner_id = ANY($1::uuid[]))', [Object.values(id)]);
    await pool.query('DELETE FROM workspaces WHERE owner_id = ANY($1::uuid[])', [Object.values(id)]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [Object.values(id)]);
    await pool.end();
  }
});
