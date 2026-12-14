'use strict';
// Workspaces: roles, team rules, invites and the audit log, over HTTP with an
// in-memory store. test/workspaceStorePg.test.js runs the same flows against
// a real Postgres when WORKSPACES_TEST_PG_URL is set.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const express = require('express');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const jwt = require('jsonwebtoken');
const W = require('../lib/workspaces');
const T = '00000000-0000-0000-0000-000000000001';

function memStore() {
  const users = new Map(); const wss = []; const members = []; const invites = []; const audit = [];
  let auditId = 0;
  const live = (w) => !w.deleted_at;
  const s = {
    users, wss, members, invites, audit, failAudit: false,
    async findBySlug(t, slug) { return wss.find((w) => w.tenant_id === (t || T) && w.slug === slug && live(w)) || null; },
    async membership(wsId, uid) { const w = wss.find((x) => x.id === wsId && live(x)); const m = w && members.find((x) => x.workspace_id === wsId && x.user_id === uid); return m ? m.role : null; },
    async member(wsId, uid) { return members.find((x) => x.workspace_id === wsId && x.user_id === uid) || null; },
    async listForUser(t, uid) { return members.filter((m) => m.user_id === uid).map((m) => Object.assign({}, wss.find((w) => w.id === m.workspace_id), { role: m.role })).filter((w) => live(w) && w.tenant_id === (t || T)); },
    async personalFor(uid) { return wss.find((w) => w.owner_id === uid && w.is_personal && live(w)) || null; },
    async slugExists(t, slug) { return wss.some((w) => w.tenant_id === (t || T) && w.slug === slug); },
    async countOwned(uid) { return wss.filter((w) => w.owner_id === uid && live(w)).length; },
    async getUser(uid) { return users.get(uid) || null; },
    async createWorkspace(o) {
      if (await s.slugExists(o.tenantId, o.slug)) { const e = new Error('slug_taken'); e.code = 'slug_taken'; throw e; }
      const w = { id: crypto.randomUUID(), tenant_id: o.tenantId || T, slug: o.slug, name: o.name, owner_id: o.ownerId, plan: 'free', avatar_url: null, brand_colors: {}, is_personal: !!o.isPersonal };
      wss.push(w); members.push({ workspace_id: w.id, user_id: o.ownerId, role: 'owner', joined_at: new Date() });
      return Object.assign({ role: 'owner' }, w);
    },
    async updateWorkspace(id, f) { const w = wss.find((x) => x.id === id); Object.assign(w, f); return w; },
    async softDelete(id) { wss.find((x) => x.id === id).deleted_at = new Date(); },
    async listMembers(id) { return members.filter((m) => m.workspace_id === id).map((m) => Object.assign({}, m, users.get(m.user_id))); },
    async memberByEmail(id, email) { return members.find((m) => m.workspace_id === id && (users.get(m.user_id) || {}).email === email) || null; },
    async setRole(id, uid, role) { const m = members.find((x) => x.workspace_id === id && x.user_id === uid && x.role !== 'owner'); if (m) m.role = role; },
    async removeMember(id, uid) { const i = members.findIndex((x) => x.workspace_id === id && x.user_id === uid && x.role !== 'owner'); if (i >= 0) members.splice(i, 1); },
    async transferOwnership(id, from, to) { members.find((m) => m.workspace_id === id && m.user_id === from).role = 'admin'; members.find((m) => m.workspace_id === id && m.user_id === to).role = 'owner'; wss.find((w) => w.id === id).owner_id = to; },
    async countOpenInvites(id) { return invites.filter((i) => i.workspace_id === id && !i.accepted_at && !i.revoked_at).length; },
    async openInviteFor(id, email) { return invites.find((i) => i.workspace_id === id && i.email === email && !i.accepted_at && !i.revoked_at) || null; },
    async createInvite(o) { const i = { id: crypto.randomUUID(), workspace_id: o.workspaceId, email: o.email, role: o.role, token_hash: o.tokenHash, invited_by: o.invitedBy, expires_at: o.expiresAt, created_at: new Date() }; invites.push(i); return i; },
    async listInvites(id) { return invites.filter((i) => i.workspace_id === id && !i.accepted_at && !i.revoked_at); },
    async getInvite(id, inv) { return invites.find((i) => i.workspace_id === id && i.id === inv) || null; },
    async refreshInvite(inv, h, exp) { const i = invites.find((x) => x.id === inv); i.token_hash = h; i.expires_at = exp; return i; },
    async revokeInvite(inv) { invites.find((x) => x.id === inv).revoked_at = new Date(); },
    async acceptInvite(hash, uid, email, at) {
      const inv = invites.find((i) => i.token_hash === hash && !i.accepted_at && !i.revoked_at);
      const w = inv && wss.find((x) => x.id === inv.workspace_id && live(x));
      if (!inv || !w) return { error: 'invite_not_found' };
      if (inv.expires_at <= at) return { error: 'invite_expired' };
      if (inv.email !== email) return { error: 'email_mismatch' };
      const cur = members.find((m) => m.workspace_id === w.id && m.user_id === uid);
      if (!cur) members.push({ workspace_id: w.id, user_id: uid, role: inv.role, joined_at: new Date() });
      inv.accepted_at = at;
      return { workspace: w, role: cur ? cur.role : inv.role, alreadyMember: !!cur };
    },
    async insertAudit(a) { if (s.failAudit) throw new Error('db down'); audit.push(Object.assign({ id: String(++auditId), created_at: new Date() }, a)); },
    async listAudit(id, before, lim) { return audit.filter((a) => a.workspace_id === id && (!before || +a.id < +before)).reverse().slice(0, lim); },
  };
  return s;
}

const U = { owner: 'u-owner', admin: 'u-admin', editor: 'u-editor', mod: 'u-mod', viewer: 'u-viewer', out: 'u-out', admin2: 'u-admin2' };
function setup() {
  const store = memStore();
  Object.entries(U).forEach(([k, id]) => store.users.set(id, { id, username: 'user_' + k, display_name: 'User ' + k, email: k + '@example.com' }));
  const svc = W.create({ store, appUrl: 'https://app.example' });
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = req.headers['x-tenant'] || T; next(); });
  const r = require('../routes/workspaces').create({ service: svc, rateLimit: false });
  app.use('/api/workspaces', r.list); app.use('/api/w', r.one);
  return { store, svc, app };
}
const hdr = (uid) => ({ authorization: 'Bearer ' + jwt.sign({ userId: uid, role: 'owner' }, process.env.JWT_SECRET), 'content-type': 'application/json' });
async function listen(app, fn) {
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (uid, method, path, body) => {
    const r = await fetch(base + path, { method, headers: uid ? hdr(uid) : {}, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  try { await fn(call); } finally { server.close(); }
}
const tokenOf = (url) => url.split('#token=')[1];

// A team: owner made "studio" and everyone joined through invites.
async function team(call, store) {
  const made = await call(U.owner, 'POST', '/api/workspaces', { name: 'The Studio', slug: 'studio' });
  assert.strictEqual(made.status, 201);
  for (const [k, role] of [['admin', 'admin'], ['editor', 'editor'], ['mod', 'moderator'], ['viewer', 'viewer']]) {
    const inv = await call(U.owner, 'POST', '/api/w/studio/invites', { email: k + '@example.com', role });
    assert.strictEqual(inv.status, 201, k + ' invite');
    const acc = await call(U[k], 'POST', '/api/workspaces/invites/accept', { token: tokenOf(inv.body.invite_url) });
    assert.strictEqual(acc.status, 200, k + ' accept');
    assert.strictEqual(acc.body.role, role);
  }
  return store.wss.find((w) => w.slug === 'studio');
}

test('permission matrix: each role gets exactly its actions, unknown actions never', () => {
  assert.ok(W.can('owner', 'ownership.transfer'));
  assert.ok(!W.can('admin', 'ownership.transfer'));
  assert.ok(W.can('admin', 'members.invite') && !W.can('admin', 'members.manage_admins'));
  assert.ok(W.can('editor', 'ads.run') && !W.can('editor', 'members.invite'));
  assert.ok(W.can('moderator', 'chat.moderate') && !W.can('moderator', 'stream.edit'));
  assert.ok(W.can('viewer', 'overview.view') && !W.can('viewer', 'chat.moderate'));
  assert.ok(!W.can('owner', 'made.up') && !W.can(null, 'workspace.view') && !W.can('superuser', 'workspace.view'));
  const counts = W.ROLES.map((r) => W.permissionsFor(r).length);
  assert.deepStrictEqual(counts, [...counts].sort((a, b) => a - b), 'higher roles can do strictly more');
  assert.strictEqual(W.permissionsFor('owner').length, W.ACTIONS.length);
});

test('slugs: cleaned from names, reserved and malformed ones refused', () => {
  assert.strictEqual(W.slugify('Hana Live!!'), 'hana-live');
  assert.match(W.slugify('A'), /^channel-[0-9a-f]{6}$/);
  assert.match(W.slugify('dashboard'), /^channel-/);
  assert.ok(W.validSlug('my-show') && !W.validSlug('-bad') && !W.validSlug('ab') && !W.validSlug('new') && !W.validSlug('Caps'));
});

test('hasPermission fails closed on errors and unknown actions', async () => {
  const svc = W.create({ store: { membership: async () => { throw new Error('db down'); } } });
  assert.strictEqual(await svc.hasPermission('u', 'w', 'workspace.view'), false);
  const ok = W.create({ store: { membership: async () => 'owner' } });
  assert.strictEqual(await ok.hasPermission('u', 'w', 'workspace.view'), true);
  assert.strictEqual(await ok.hasPermission('u', 'w', 'nope.nope'), false);
  assert.throws(() => ok.requirePermission('nope.nope'), /unknown workspace action/);
});

test('first visit makes a personal workspace; listing is per user', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    assert.strictEqual((await call(null, 'GET', '/api/workspaces')).status, 401);
    const a = await call(U.owner, 'GET', '/api/workspaces');
    assert.strictEqual(a.status, 200);
    assert.deepStrictEqual(a.body.workspaces.map((w) => [w.slug, w.role, w.is_personal]), [['user-owner', 'owner', true]]);
    await call(U.owner, 'GET', '/api/workspaces');
    assert.strictEqual(store.wss.filter((w) => w.owner_id === U.owner).length, 1, 'only one personal workspace');
    const b = await call(U.out, 'GET', '/api/workspaces');
    assert.deepStrictEqual(b.body.workspaces.map((w) => w.slug), ['user-out']);
  });
});

test('create: slug rules, duplicates, and the owner can see it', async () => {
  const { app } = setup();
  await listen(app, async (call) => {
    assert.strictEqual((await call(U.owner, 'POST', '/api/workspaces', { name: '' })).body.error, 'name_required');
    assert.strictEqual((await call(U.owner, 'POST', '/api/workspaces', { name: 'X', slug: 'Bad Slug' })).body.error, 'invalid_slug');
    assert.strictEqual((await call(U.owner, 'POST', '/api/workspaces', { name: 'X', slug: 'admin' })).body.error, 'invalid_slug');
    assert.strictEqual((await call(U.owner, 'POST', '/api/workspaces', { name: 'Studio', slug: 'studio' })).status, 201);
    assert.strictEqual((await call(U.out, 'POST', '/api/workspaces', { name: 'Mine', slug: 'studio' })).body.error, 'slug_taken');
    const me = await call(U.owner, 'GET', '/api/w/studio/me');
    assert.strictEqual(me.body.role, 'owner');
    assert.strictEqual(me.body.user_id, U.owner);
    assert.ok(me.body.permissions.includes('ownership.transfer'));
  });
});

test('non-members get 404 (existence hidden); members get their own permissions', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/me')).status, 404);
    assert.strictEqual((await call(U.out, 'GET', '/api/w/nope-nope/me')).status, 404);
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/members')).status, 404);
    const v = await call(U.viewer, 'GET', '/api/w/studio/me');
    assert.strictEqual(v.body.role, 'viewer');
    assert.ok(!v.body.permissions.includes('chat.moderate'));
    const m = await call(U.mod, 'GET', '/api/w/studio/me');
    assert.ok(m.body.permissions.includes('chat.moderate') && !m.body.permissions.includes('stream.edit'));
    const ed = await call(U.editor, 'PATCH', '/api/w/studio', { name: 'Renamed' });
    assert.strictEqual(ed.status, 403);
    assert.strictEqual(ed.body.needs, 'admin');
  });
});

test('a workspace in another tenant is invisible', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => { await team(call, store); });
  const svc = W.create({ store });
  const req = { user: { id: U.owner }, params: { workspaceSlug: 'studio' }, tenantId: '00000000-0000-0000-0000-000000000099' };
  const res = { code: 0, status(c) { this.code = c; return this; }, json() { return this; } };
  await new Promise((done) => { res.json = function () { done(); return this; }; svc.requirePermission('workspace.view')(req, res, () => { res.code = 200; done(); }); });
  assert.strictEqual(res.code, 404);
});

test('members list: everyone sees the team, only admins see emails', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    const v = await call(U.viewer, 'GET', '/api/w/studio/members');
    assert.strictEqual(v.body.members.length, 5);
    assert.ok(v.body.members.every((m) => !('email' in m)));
    assert.strictEqual(v.body.members[0].role, 'owner');
    const a = await call(U.admin, 'GET', '/api/w/studio/members');
    assert.ok(a.body.members.every((m) => m.email));
  });
});

test('role changes: owner untouchable, no self-change, only the owner manages admins', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    const patch = (by, uid, role) => call(by, 'PATCH', '/api/w/studio/members/' + uid, { role });
    assert.strictEqual((await patch(U.admin, U.owner, 'viewer')).body.error, 'cannot_change_owner');
    assert.strictEqual((await patch(U.admin, U.admin, 'viewer')).body.error, 'cannot_change_own_role');
    assert.strictEqual((await patch(U.admin, U.editor, 'admin')).body.error, 'only_owner_manages_admins');
    assert.strictEqual((await patch(U.admin, U.editor, 'owner')).body.error, 'invalid_role');
    assert.strictEqual((await patch(U.editor, U.viewer, 'editor')).status, 403, 'editors cannot manage members');
    assert.strictEqual((await patch(U.admin, U.out, 'viewer')).status, 404);
    const ok = await patch(U.admin, U.viewer, 'moderator');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual((await call(U.viewer, 'GET', '/api/w/studio/me')).body.role, 'moderator', 'role cache cleared');
    assert.strictEqual((await patch(U.owner, U.editor, 'admin')).status, 200);
    assert.strictEqual((await patch(U.admin, U.editor, 'viewer')).body.error, 'only_owner_manages_admins', 'admin cannot demote another admin');
    assert.strictEqual((await patch(U.owner, U.editor, 'editor')).status, 200);
  });
});

test('removing and leaving', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    const del = (by, uid) => call(by, 'DELETE', '/api/w/studio/members/' + uid);
    assert.strictEqual((await del(U.owner, U.owner)).body.error, 'owner_must_transfer_first');
    assert.strictEqual((await del(U.admin, U.owner)).body.error, 'cannot_remove_owner');
    assert.strictEqual((await del(U.editor, U.viewer)).status, 403);
    assert.strictEqual((await del(U.viewer, U.viewer)).status, 204, 'anyone may leave');
    assert.strictEqual((await call(U.viewer, 'GET', '/api/w/studio/me')).status, 404, 'gone right away');
    assert.strictEqual((await del(U.admin, U.mod)).status, 204);
    assert.ok(store.audit.some((a) => a.action === 'member.left' && a.resource_id === U.viewer));
    assert.ok(store.audit.some((a) => a.action === 'member.removed' && a.resource_id === U.mod && a.user_id === U.admin));
  });
});

test('invites: hashed token, one per email, right email only, single use, expiry', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await call(U.owner, 'POST', '/api/workspaces', { name: 'Studio', slug: 'studio' });
    const bad = await call(U.owner, 'POST', '/api/w/studio/invites', { email: 'not-an-email', role: 'viewer' });
    assert.strictEqual(bad.body.error, 'invalid_email');
    const inv = await call(U.owner, 'POST', '/api/w/studio/invites', { email: ' Editor@Example.com ', role: 'editor' });
    assert.strictEqual(inv.status, 201);
    const token = tokenOf(inv.body.invite_url);
    assert.ok(inv.body.invite_url.startsWith('https://app.example/dashboard/join#token='));
    assert.strictEqual(inv.body.invite.email, 'editor@example.com');
    assert.ok(!('token_hash' in inv.body.invite));
    assert.strictEqual(store.invites[0].token_hash, W.hashToken(token), 'only the hash is stored');
    assert.ok(!JSON.stringify(store.invites).includes(token));
    assert.strictEqual((await call(U.owner, 'POST', '/api/w/studio/invites', { email: 'editor@example.com', role: 'viewer' })).body.error, 'already_invited');
    assert.strictEqual((await call(U.viewer, 'POST', '/api/workspaces/invites/accept', { token })).body.error, 'email_mismatch');
    assert.strictEqual((await call(U.editor, 'POST', '/api/workspaces/invites/accept', { token: 'x'.repeat(43) })).status, 404);
    assert.strictEqual((await call(U.editor, 'POST', '/api/workspaces/invites/accept', { token })).status, 200);
    assert.strictEqual((await call(U.editor, 'POST', '/api/workspaces/invites/accept', { token })).status, 404, 'single use');
    assert.strictEqual((await call(U.owner, 'POST', '/api/w/studio/invites', { email: 'editor@example.com', role: 'viewer' })).body.error, 'already_a_member');
    const late = await call(U.owner, 'POST', '/api/w/studio/invites', { email: 'viewer@example.com', role: 'viewer' });
    store.invites.find((i) => i.id === late.body.invite.id).expires_at = new Date(Date.now() - 1000);
    assert.strictEqual((await call(U.viewer, 'POST', '/api/workspaces/invites/accept', { token: tokenOf(late.body.invite_url) })).status, 410);
  });
});

test('invites: admin cannot invite admins; resend rotates the link; revoke kills it', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    assert.strictEqual((await call(U.admin, 'POST', '/api/w/studio/invites', { email: 'admin2@example.com', role: 'admin' })).body.error, 'only_owner_manages_admins');
    assert.strictEqual((await call(U.editor, 'POST', '/api/w/studio/invites', { email: 'admin2@example.com', role: 'viewer' })).status, 403);
    const inv = await call(U.admin, 'POST', '/api/w/studio/invites', { email: 'admin2@example.com', role: 'editor' });
    const id = inv.body.invite.id;
    assert.strictEqual((await call(U.admin, 'GET', '/api/w/studio/invites')).body.invites.length, 1);
    assert.strictEqual((await call(U.editor, 'GET', '/api/w/studio/invites')).status, 403);
    const again = await call(U.admin, 'POST', '/api/w/studio/invites/' + id + '/resend');
    assert.strictEqual(again.status, 200);
    assert.notStrictEqual(tokenOf(again.body.invite_url), tokenOf(inv.body.invite_url));
    assert.strictEqual((await call(U.admin2, 'POST', '/api/workspaces/invites/accept', { token: tokenOf(inv.body.invite_url) })).status, 404, 'old link dead');
    assert.strictEqual((await call(U.admin, 'DELETE', '/api/w/studio/invites/' + id)).status, 204);
    assert.strictEqual((await call(U.admin2, 'POST', '/api/workspaces/invites/accept', { token: tokenOf(again.body.invite_url) })).status, 404, 'revoked');
    assert.strictEqual((await call(U.admin, 'DELETE', '/api/w/studio/invites/' + id)).status, 404);
  });
});

test('ownership transfer: owner only, to an admin; old owner becomes admin', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    const ws = await team(call, store);
    assert.strictEqual((await call(U.admin, 'POST', '/api/w/studio/transfer', { user_id: U.admin })).status, 403);
    assert.strictEqual((await call(U.owner, 'POST', '/api/w/studio/transfer', { user_id: U.editor })).body.error, 'new_owner_must_be_admin');
    assert.strictEqual((await call(U.owner, 'POST', '/api/w/studio/transfer', { user_id: U.admin })).status, 204);
    assert.strictEqual(ws.owner_id, U.admin);
    assert.strictEqual((await call(U.owner, 'GET', '/api/w/studio/me')).body.role, 'admin');
    assert.strictEqual((await call(U.admin, 'GET', '/api/w/studio/me')).body.role, 'owner');
    assert.strictEqual((await call(U.owner, 'DELETE', '/api/w/studio/members/' + U.owner)).status, 204, 'former owner can now leave');
  });
});

test('settings and delete', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    assert.strictEqual((await call(U.admin, 'PATCH', '/api/w/studio', { brand_colors: { primary: 'red' } })).body.error, 'invalid_color');
    assert.strictEqual((await call(U.admin, 'PATCH', '/api/w/studio', { avatar_url: 'javascript:alert(1)' })).body.error, 'invalid_avatar_url');
    const ok = await call(U.admin, 'PATCH', '/api/w/studio', { name: 'New Name', slug: 'new-studio', brand_colors: { primary: '#FF0000' } });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body.workspace.slug, 'new-studio');
    assert.deepStrictEqual(ok.body.workspace.brand_colors, { primary: '#ff0000' });
    assert.strictEqual((await call(U.admin, 'DELETE', '/api/w/new-studio')).status, 403);
    assert.strictEqual((await call(U.owner, 'DELETE', '/api/w/new-studio')).status, 204);
    assert.strictEqual((await call(U.admin, 'GET', '/api/w/new-studio/me')).status, 404);
    const personal = (await call(U.owner, 'GET', '/api/workspaces')).body.workspaces[0];
    assert.strictEqual((await call(U.owner, 'DELETE', '/api/w/' + personal.slug)).body.error, 'cannot_delete_personal');
  });
});

test('activity feed: every member reads it, emails only for admins, paged', async () => {
  const { app, store } = setup();
  await listen(app, async (call) => {
    await team(call, store);
    await new Promise((r) => setImmediate(r));
    const v = await call(U.viewer, 'GET', '/api/w/studio/activity?limit=3');
    assert.strictEqual(v.status, 200);
    assert.strictEqual(v.body.entries.length, 3);
    const all = (await call(U.viewer, 'GET', '/api/w/studio/activity')).body.entries;
    const invite = all.find((e) => e.action === 'invite.created');
    assert.ok(invite && !('email' in invite.new_value) && invite.new_value.role);
    const a = (await call(U.admin, 'GET', '/api/w/studio/activity')).body.entries;
    assert.ok(a.find((e) => e.action === 'invite.created').new_value.email);
    const older = await call(U.viewer, 'GET', '/api/w/studio/activity?before=' + v.body.entries[2].id + '&limit=100');
    assert.ok(older.body.entries.every((e) => +e.id < +v.body.entries[2].id));
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/activity')).status, 404);
  });
});

test('audit writes never fail the action and are retried', async () => {
  const { app, store, svc } = setup();
  await listen(app, async (call) => {
    store.failAudit = true;
    assert.strictEqual((await call(U.owner, 'POST', '/api/workspaces', { name: 'Studio', slug: 'studio' })).status, 201);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(store.audit.length, 0);
    assert.strictEqual(svc._auditQueue.length, 1);
    store.failAudit = false;
    svc._flushAudit();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(store.audit.length, 1);
    assert.strictEqual(store.audit[0].action, 'workspace.created');
  });
  assert.strictEqual(await svc.audit('w', 'u', 'Bad Action!'), false, 'malformed action names are dropped');
});

test('overview and broadcasts: members only, earnings for editors and up', async () => {
  const store = memStore();
  Object.entries(U).forEach(([k, id]) => store.users.set(id, { id, username: 'user_' + k, display_name: 'User ' + k, email: k + '@example.com' }));
  const svc = W.create({ store });
  const seen = [];
  const data = {
    remember: (uid, w) => seen.push([uid, w.slug]),
    overview: (id, o) => ({ id, withEarnings: !!o.withEarnings }),
    broadcasts: (id, q) => [{ id, limit: q.limit }],
  };
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = T; next(); });
  const r = require('../routes/workspaces').create({ service: svc, rateLimit: false, getData: () => data });
  app.use('/api/workspaces', r.list); app.use('/api/w', r.one);
  await listen(app, async (call) => {
    const ws = await team(call, store);
    await call(U.owner, 'GET', '/api/workspaces');
    assert.deepStrictEqual(seen.find((x) => x[0] === U.owner), [U.owner, 'user-owner'], 'personal workspace cached on listing');
    const v = await call(U.viewer, 'GET', '/api/w/studio/overview');
    assert.deepStrictEqual(v.body, { id: ws.id, withEarnings: false });
    assert.strictEqual((await call(U.editor, 'GET', '/api/w/studio/overview')).body.withEarnings, true);
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/overview')).status, 404);
    assert.deepStrictEqual((await call(U.viewer, 'GET', '/api/w/studio/broadcasts?limit=5')).body, { broadcasts: [{ id: ws.id, limit: '5' }] });
  });
});

test('live control: members see destinations, editors stop and retry, only in their own rooms', async () => {
  const store = memStore();
  Object.entries(U).forEach(([k, id]) => store.users.set(id, { id, username: 'user_' + k, display_name: 'User ' + k, email: k + '@example.com' }));
  const svc = W.create({ store });
  const ROOM = '6990f5f2-4823-453e-a1fc-dc9d00000001';
  const OTHER = '6990f5f2-4823-453e-a1fc-dc9d00000002';
  let wsId = null;
  const relays = {
    rooms: { [ROOM]: [{ id: 'd1', label: 'YouTube', platform: 'youtube', state: 'live' }, { id: 'd2', label: 'Twitch', platform: 'twitch', state: 'stopped' }], [OTHER]: [{ id: 'x1', label: 'Theirs', state: 'live' }] },
    list(room) { return (this.rooms[room] || []).map((r) => Object.assign({}, r)); },
    remove(room, id) { const l = this.rooms[room] || []; const i = l.findIndex((r) => r.id === id); if (i < 0) return false; l.splice(i, 1); return true; },
    retry(room, id) { const r = (this.rooms[room] || []).find((x) => x.id === id); if (!r || r.state !== 'stopped') return null; r.state = 'starting'; return Object.assign({}, r); },
  };
  const data = {
    remember() {}, overview: () => ({}), broadcasts: () => [],
    live: (id) => (id === wsId ? [{ roomId: ROOM, title: 'Show', watchingNow: 4, samples: [] }] : []),
    roomWorkspace: (room) => (room === ROOM ? wsId : room === OTHER ? 'someone-else' : null),
  };
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = T; next(); });
  const r = require('../routes/workspaces').create({ service: svc, rateLimit: false, getData: () => data, getRelays: () => relays });
  app.use('/api/workspaces', r.list); app.use('/api/w', r.one);
  await listen(app, async (call) => {
    wsId = (await team(call, store)).id;
    const v = await call(U.viewer, 'GET', '/api/w/studio/live');
    assert.strictEqual(v.status, 200);
    assert.strictEqual(v.body.canControl, false);
    assert.deepStrictEqual(v.body.rooms[0].destinations.map((d) => d.id), ['d1', 'd2']);
    assert.ok(!JSON.stringify(v.body).match(/key/i), 'no keys');
    assert.strictEqual((await call(U.editor, 'GET', '/api/w/studio/live')).body.canControl, true);
    const base = '/api/w/studio/live/' + ROOM + '/destinations/';
    assert.strictEqual((await call(U.mod, 'DELETE', base + 'd1')).status, 403, 'moderators cannot stop destinations');
    assert.strictEqual((await call(U.editor, 'DELETE', '/api/w/studio/live/' + OTHER + '/destinations/x1')).status, 404, 'another workspace’s room');
    assert.strictEqual(relays.rooms[OTHER].length, 1);
    assert.strictEqual((await call(U.editor, 'DELETE', '/api/w/studio/live/not-a-room/destinations/d1')).status, 404);
    assert.strictEqual((await call(U.editor, 'DELETE', base + 'nope')).status, 404);
    assert.strictEqual((await call(U.editor, 'POST', base + 'd2/retry')).status, 200);
    assert.strictEqual((await call(U.editor, 'POST', base + 'd2/retry')).body.error, 'destination_running');
    assert.strictEqual((await call(U.editor, 'DELETE', base + 'd1')).status, 204);
    assert.deepStrictEqual(relays.rooms[ROOM].map((d) => d.id), ['d2']);
    await new Promise((res) => setImmediate(res));
    const acts = store.audit.map((a) => a.action);
    assert.ok(acts.includes('destination.stopped') && acts.includes('destination.retried'));
    assert.strictEqual(store.audit.find((a) => a.action === 'destination.stopped').user_id, U.editor);
  });
});

test('content plan: team reads, editors write, assignees must be members, moves are logged', async () => {
  const Database = require('better-sqlite3');
  const CP = require('../lib/contentPlan');
  const { store, svc } = setup();
  const plan = CP.create({ db: new Database(':memory:') });
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = T; next(); });
  const r = require('../routes/workspaces').create({ service: svc, rateLimit: false, getPlan: () => plan });
  app.use('/api/workspaces', r.list); app.use('/api/w', r.one);
  await listen(app, async (call) => {
    const wsId = (await team(call, store)).id;
    const due = Date.now() + 86400000;
    assert.strictEqual((await call(U.viewer, 'POST', '/api/w/studio/plan', { title: 'x' })).status, 403, 'viewers read only');
    assert.strictEqual((await call(U.mod, 'POST', '/api/w/studio/plan', { title: 'x' })).status, 403, 'moderators read only');
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/plan')).status, 404, 'outsiders see nothing');
    assert.strictEqual((await call(U.editor, 'POST', '/api/w/studio/plan', { title: 'x', assignee_id: U.out })).body.error, 'assignee_not_member');
    assert.strictEqual((await call(U.editor, 'POST', '/api/w/studio/plan', { title: ' ' })).body.error, 'title_required');
    assert.strictEqual((await call(U.editor, 'POST', '/api/w/studio/plan', { title: 'x', link: 'javascript:alert(1)' })).body.error, 'invalid_link');
    assert.strictEqual((await call(U.editor, 'POST', '/api/w/studio/plan', { title: 'x', stage: 'done' })).body.error, 'invalid_stage');
    const made = await call(U.editor, 'POST', '/api/w/studio/plan', {
      title: 'Friday Q&A stream', kind: 'stream', due_at: due, assignee_id: U.mod, link: 'https://docs.example/script',
      checklist: [{ text: 'Write questions' }, { text: '' }, { text: 'Test mic', done: true }], workspace_id: 'other', created_by: U.owner,
    });
    assert.strictEqual(made.status, 201);
    const it = made.body.item;
    assert.deepStrictEqual([it.stage, it.kind, it.due_at, it.assignee_id, it.created_by], ['idea', 'stream', due, U.mod, U.editor], 'ids from the session, not the body');
    assert.deepStrictEqual(it.checklist, [{ text: 'Write questions', done: false }, { text: 'Test mic', done: true }]);
    const v = await call(U.viewer, 'GET', '/api/w/studio/plan');
    assert.strictEqual(v.status, 200);
    assert.strictEqual(v.body.canEdit, false);
    assert.deepStrictEqual(v.body.items.map((x) => x.id), [it.id]);
    assert.strictEqual((await call(U.editor, 'GET', '/api/w/studio/plan')).body.canEdit, true);
    assert.strictEqual((await call(U.viewer, 'PATCH', '/api/w/studio/plan/' + it.id, { stage: 'script' })).status, 403);
    const moved = await call(U.editor, 'PATCH', '/api/w/studio/plan/' + it.id, { stage: 'review', notes: 'Cut the intro' });
    assert.strictEqual(moved.status, 200);
    assert.deepStrictEqual([moved.body.item.stage, moved.body.item.notes, moved.body.item.title], ['review', 'Cut the intro', 'Friday Q&A stream']);
    assert.strictEqual((await call(U.editor, 'PATCH', '/api/w/studio/plan/' + it.id, { assignee_id: null })).body.item.assignee_id, null);
    assert.strictEqual((await call(U.editor, 'PATCH', '/api/w/studio/plan/not-an-id', { stage: 'edit' })).status, 404);
    // Another workspace can't reach this item by id.
    const other = await call(U.out, 'POST', '/api/workspaces', { name: 'Other', slug: 'other-show' });
    assert.strictEqual(other.status, 201);
    assert.strictEqual((await call(U.out, 'PATCH', '/api/w/other-show/plan/' + it.id, { title: 'mine now' })).status, 404);
    assert.strictEqual((await call(U.out, 'DELETE', '/api/w/other-show/plan/' + it.id)).status, 404);
    assert.strictEqual(plan.get(wsId, it.id).title, 'Friday Q&A stream');
    assert.strictEqual((await call(U.admin, 'DELETE', '/api/w/studio/plan/' + it.id)).status, 204);
    assert.strictEqual(plan.list(wsId).length, 0);
    await new Promise((res) => setImmediate(res));
    const acts = store.audit.filter((a) => a.workspace_id === wsId).map((a) => a.action);
    assert.ok(acts.includes('content.item_created') && acts.includes('content.item_deleted'));
    assert.strictEqual(acts.filter((a) => a === 'content.item_moved').length, 1, 'only stage changes are logged as moves');
  });
});

test('content plan: validation and the 500-item cap', () => {
  const Database = require('better-sqlite3');
  const CP = require('../lib/contentPlan');
  let t = Date.UTC(2026, 11, 14);
  const plan = CP.create({ db: new Database(':memory:'), now: () => t });
  assert.strictEqual(CP.validate({ title: 'a', due_at: t + 6 * 365 * 86400000 }, false, t).error, 'invalid_date');
  assert.strictEqual(CP.validate({ title: 'a', link: 'http://x.example' }, false, t).error, 'invalid_link');
  assert.strictEqual(CP.validate({ title: 'a', link: 'https://u:p@x.example' }, false, t).error, 'invalid_link');
  assert.strictEqual(CP.validate({ title: 'a', checklist: new Array(21).fill({ text: 'x' }) }, false, t).error, 'invalid_checklist');
  assert.strictEqual(CP.validate({ title: 'a\u0000b'.padEnd(300, 'z') }, false, t).fields.title.length, 140);
  assert.deepStrictEqual(CP.validate({ notes: 'n' }, true, t).fields, { notes: 'n' }, 'partial keeps only what was sent');
  for (let i = 0; i < CP.MAX_ITEMS; i++) assert.ok(plan.add('w1', 'u', { title: 'i' + i }).item);
  assert.strictEqual(plan.add('w1', 'u', { title: 'one more' }).error, 'plan_full');
  assert.ok(plan.add('w2', 'u', { title: 'other workspace' }).item);
});

test('monthly goals: progress for the team, earnings only for editors and up, values kept out of the log', async () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  let t = Date.UTC(2026, 11, 16, 12);
  const G = require('../lib/workspaceGoals').create({ db, now: () => t });
  db.exec('CREATE TABLE broadcasts (id TEXT, workspace_id TEXT, started_at INTEGER, ended_at INTEGER, watch_seconds INTEGER, unique_viewers INTEGER, follows INTEGER)');
  db.exec('CREATE TABLE creator_earnings (id TEXT, workspace_id TEXT, payment_type TEXT, creator_cents INTEGER, created_at INTEGER)');
  const { store, svc } = setup();
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = T; next(); });
  const r = require('../routes/workspaces').create({ service: svc, rateLimit: false, getGoals: () => G });
  app.use('/api/workspaces', r.list); app.use('/api/w', r.one);
  await listen(app, async (call) => {
    const wsId = (await team(call, store)).id;
    const ins = db.prepare('INSERT INTO broadcasts VALUES (?, ?, ?, ?, ?, ?, ?)');
    ins.run('b1', wsId, Date.UTC(2026, 11, 2, 18), Date.UTC(2026, 11, 2, 20), 7200, 40, 5);
    ins.run('b2', wsId, Date.UTC(2026, 11, 9, 18), Date.UTC(2026, 11, 9, 19), 3600, 25, 3);
    ins.run('old', wsId, Date.UTC(2026, 10, 20, 18), Date.UTC(2026, 10, 20, 19), 3600, 99, 9);
    ins.run('theirs', 'other', Date.UTC(2026, 11, 3, 18), Date.UTC(2026, 11, 3, 19), 3600, 99, 9);
    db.prepare('INSERT INTO creator_earnings VALUES (?, ?, ?, ?, ?)').run('e1', wsId, 'tip', 2500, Date.UTC(2026, 11, 2, 19));
    db.prepare('INSERT INTO creator_earnings VALUES (?, ?, ?, ?, ?)').run('e2', wsId, 'payout', -2500, Date.UTC(2026, 11, 5));
    assert.strictEqual((await call(U.mod, 'PUT', '/api/w/studio/goals', { goals: { broadcasts: 8 } })).status, 403, 'moderators cannot set goals');
    assert.strictEqual((await call(U.editor, 'PUT', '/api/w/studio/goals', { goals: { broadcasts: -1 } })).body.error, 'invalid_goals');
    assert.strictEqual((await call(U.editor, 'PUT', '/api/w/studio/goals', { goals: { nope: 1 } })).body.error, 'invalid_goals');
    const put = await call(U.editor, 'PUT', '/api/w/studio/goals', { goals: { broadcasts: 8, hoursStreamed: 10.04, follows: 0, earningsCents: 50000 } });
    assert.deepStrictEqual(put.body.goals, { broadcasts: 8, hoursStreamed: 10, earningsCents: 50000 }, 'zero means no goal; hours to 0.1');
    const ed = (await call(U.editor, 'GET', '/api/w/studio/goals?tz=0')).body;
    assert.strictEqual(ed.month, '2026-12');
    assert.deepStrictEqual(ed.totals, { broadcasts: 2, hoursStreamed: 3, viewers: 65, follows: 8, watchHours: 3, earningsCents: 2500 }, 'this month, this workspace, payouts excluded');
    assert.strictEqual(ed.canEdit, true);
    assert.strictEqual(ed.elapsed, 0.5, 'noon on the 16th of 31 days');
    const v = (await call(U.viewer, 'GET', '/api/w/studio/goals?tz=0')).body;
    assert.strictEqual(v.canEdit, false);
    assert.strictEqual(v.goals.earningsCents, undefined, 'viewers never see the earnings goal');
    assert.strictEqual(v.totals.earningsCents, undefined);
    assert.strictEqual(v.goals.broadcasts, 8);
    assert.strictEqual((await call(U.viewer, 'GET', '/api/w/studio/goals?month=2026-13')).body.error, 'invalid_month');
    assert.strictEqual((await call(U.editor, 'GET', '/api/w/studio/goals?month=2026-11&tz=0')).body.totals.broadcasts, 1);
    assert.strictEqual((await call(U.out, 'GET', '/api/w/studio/goals')).status, 404);
    await new Promise((res) => setImmediate(res));
    const row = store.audit.find((a) => a.action === 'workspace.goals_updated');
    assert.ok(row);
    assert.ok(!JSON.stringify(row).includes('50000'), 'the earnings target is not in the activity log');
  });
});
