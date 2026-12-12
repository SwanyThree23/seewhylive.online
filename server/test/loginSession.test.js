'use strict';
// routes/login.js against a stand-in Supabase Auth server:
// one request must never act with the session of another user's sign-in.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const express = require('express');

async function setup(opts) {
  const seen = [];
  const gotrue = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url.startsWith('/auth/v1/token')) {
        const email = JSON.parse(b).email;
        return res.end(JSON.stringify({ access_token: 'AT-' + email, refresh_token: 'r', token_type: 'bearer', expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: '11111111-1111-1111-1111-111111111111', email, aud: 'authenticated', email_confirmed_at: opts.confirmed ? new Date().toISOString() : null } }));
      }
      if (req.url.startsWith('/auth/v1/user') && req.method === 'PUT') {
        seen.push(req.headers.authorization);
        if (req.headers.authorization !== 'Bearer ' + opts.validRecovery) { res.statusCode = 401; return res.end('{"msg":"bad jwt"}'); }
        return res.end('{"id":"x"}');
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => gotrue.listen(0, '127.0.0.1', ok));
  process.env.SUPABASE_URL = 'http://127.0.0.1:' + gotrue.address().port;
  process.env.SUPABASE_ANON_KEY = 'anon';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  const claims = [];
  const stub = (rel, exp) => { const f = require.resolve(rel); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('../db', {
    query: async () => ({ rows: opts.profile ? [{ account_type: 'standard', deleted_at: null }] : [] }),
    pool: { connect: async () => ({
      query: async (sql, p) => {
        if (/FROM tenants/.test(sql)) return { rows: [{ owner_id: null, owner_email: 'owner@example.com' }] };
        if (/INSERT INTO users/.test(sql)) { claims.push(p[2]); return { rowCount: 1, rows: [{ account_type: 'owner', deleted_at: null }] }; }
        return { rows: [{ account_type: 'owner', deleted_at: null }], rowCount: 1 };
      },
      release() {},
    }) },
  });
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} });
  delete require.cache[require.resolve('../routes/login')];
  const app = express(); app.use(express.json()); app.use((q, _r, n) => { q.tenantId = 't1'; n(); });
  app.use('/api', require('../routes/login'));
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  return { post, seen, claims, close() { server.close(); gotrue.close(); } };
}

test('reset-password uses the link’s token, never the last sign-in', async () => {
  const VALID = 'recovery.' + 'a'.repeat(40);
  const s = await setup({ profile: true, confirmed: true, validRecovery: VALID });
  try {
    assert.strictEqual((await s.post('/login', { email: 'victim@example.com', password: 'pw' })).status, 200);
    const junk = await s.post('/reset-password', { resetToken: 'anything', newPassword: 'attacker-pass' });
    assert.strictEqual(junk.status, 400);
    const forged = await s.post('/reset-password', { resetToken: 'b'.repeat(40), newPassword: 'attacker-pass' });
    assert.strictEqual(forged.status, 400, 'Supabase rejects a token it did not issue');
    assert.ok(!s.seen.includes('Bearer AT-victim@example.com'), 'the victim’s session was never used');
    assert.strictEqual((await s.post('/reset-password', { resetToken: VALID, newPassword: 'short' })).status, 400);
    const ok = await s.post('/reset-password', { resetToken: VALID, newPassword: 'a-new-password' });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(s.seen[s.seen.length - 1], 'Bearer ' + VALID);
  } finally { s.close(); }
});

test('claiming a new workspace by owner email needs a confirmed email', async () => {
  const un = await setup({ profile: false, confirmed: false });
  try {
    const r = await un.post('/login', { email: 'owner@example.com', password: 'pw' });
    assert.strictEqual(r.status, 403);
    assert.deepStrictEqual(un.claims, []);
  } finally { un.close(); }
  const c = await setup({ profile: false, confirmed: true });
  try {
    const r = await c.post('/login', { email: 'owner@example.com', password: 'pw' });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(c.claims, ['owner@example.com']);
  } finally { c.close(); }
});
