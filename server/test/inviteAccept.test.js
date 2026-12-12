'use strict';
// POST /api/agency/invite/accept must not let the holder of an invite link
// take over an account that already exists for the invited email.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const jwt = require('jsonwebtoken');
const express = require('express');

const TOKEN = 'a'.repeat(64);
function fakeDb(state) {
  return { query: async (sql, p) => {
    if (/FROM team_invites ti/.test(sql)) return { rows: state.invite && p[0] === state.invite.token ? [Object.assign({ tenant_id_fk: 't1', subdomain: 'acme' }, state.invite)] : [] };
    if (/SELECT id, role FROM users/.test(sql)) return { rows: state.users.filter((u) => u.email.toLowerCase() === String(p[0]).toLowerCase()) };
    if (/UPDATE team_invites SET accepted_at/.test(sql)) { if (state.invite.accepted_at || state.raceLost) return { rowCount: 0 }; state.invite.accepted_at = new Date(); return { rowCount: 1 }; }
    if (/UPDATE team_invites SET accepted_by/.test(sql)) { state.invite.accepted_by = p[0]; return { rowCount: 1 }; }
    if (/UPDATE users SET tenant_id/.test(sql)) { const u = state.users.find((x) => x.id === p[3]); u.tenant_id = p[0]; u.role = p[1]; return { rowCount: 1 }; }
    if (/INSERT INTO users/.test(sql)) { state.users.push({ id: p[0], tenant_id: p[1], email: p[2], username: p[3], password_hash: p[5], role: p[6] }); return { rowCount: 1 }; }
    throw new Error('unexpected sql: ' + sql);
  } };
}

async function withApp(state, fn) {
  const stub = (rel, exp) => { const f = require.resolve(rel); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('../db', fakeDb(state));
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} });
  stub('../notifications', { sendTeamInviteEmail: async () => {} });
  delete require.cache[require.resolve('../routes/agency')];
  const app = express(); app.use(express.json()); app.use('/a', require('../routes/agency'));
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const post = (body, auth) => fetch('http://127.0.0.1:' + server.address().port + '/a/invite/accept', { method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, auth ? { authorization: 'Bearer ' + jwt.sign({ userId: auth }, process.env.JWT_SECRET, { algorithm: 'HS256' }) } : {}),
    body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try { await fn(post); } finally { server.close(); }
}

const invite = (email, role) => ({ id: 'inv1', token: TOKEN, email, role: role || 'host', expires_at: new Date(Date.now() + 864e5), accepted_at: null });

test('existing account: the link holder cannot sign in as it', async () => {
  const state = { invite: invite('victim@example.com'), users: [{ id: 'victim', email: 'Victim@Example.com', role: 'admin', tenant_id: 'home' }] };
  await withApp(state, async (post) => {
    const anon = await post({ token: TOKEN, username: 'attacker', password: 'password123' });
    assert.strictEqual(anon.status, 409);
    assert.strictEqual(anon.body.signInRequired, true);
    assert.strictEqual(anon.body.token, undefined, 'no session handed out');
    const other = await post({ token: TOKEN }, 'attacker');
    assert.strictEqual(other.status, 409, 'signed in as someone else');
    assert.strictEqual(state.users[0].tenant_id, 'home', 'account untouched');
    assert.strictEqual(state.users[0].role, 'admin');
    assert.strictEqual(state.invite.accepted_at, null, 'invite still usable by the right person');
    const ok = await post({ token: TOKEN }, 'victim');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(jwt.verify(ok.body.token, process.env.JWT_SECRET).userId, 'victim');
    const claims = jwt.verify(ok.body.token, process.env.JWT_SECRET);
    assert.strictEqual(claims.tenantId, 't1', 'session is scoped to the inviting workspace');
    assert.ok(claims.exp - claims.iat <= 7 * 86400, 'no longer than a login session');
    assert.strictEqual(state.users[0].tenant_id, 't1');
    assert.strictEqual(state.users[0].role, 'admin', 'an admin is never lowered by an invite');
    assert.strictEqual((await post({ token: TOKEN }, 'victim')).status, 410, 'one use only');
  });
});

test('new account: created with a real bcrypt hash; invite used once', async () => {
  const state = { invite: invite('new@example.com', 'cohost'), users: [] };
  await withApp(state, async (post) => {
    assert.strictEqual((await post({ token: TOKEN, username: 'ab', password: 'password123' })).status, 400);
    const r = await post({ token: TOKEN, username: 'newbie', password: 'password123' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.role, 'cohost');
    assert.match(state.users[0].password_hash, /^\$2[aby]\$12\$/);
    assert.ok(await require('bcrypt').compare('password123', state.users[0].password_hash));
    assert.strictEqual((await post({ token: TOKEN, username: 'again1', password: 'password123' })).status, 410);
  });
});

test('two requests racing for one link: only one wins', async () => {
  const state = { invite: invite('race@example.com'), users: [], raceLost: true };
  await withApp(state, async (post) => {
    const r = await post({ token: TOKEN, username: 'racer', password: 'password123' });
    assert.strictEqual(r.status, 410);
    assert.strictEqual(state.users.length, 0, 'no account made by the losing request');
  });
});

test('uses the installed bcrypt, not the missing bcryptjs', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'routes', 'agency.js'), 'utf8');
  assert.ok(!src.includes("require('bcryptjs')"));
  assert.ok(src.includes("require('bcrypt')"));
});
