'use strict';
var test = require('node:test');
var assert = require('node:assert');
var EL = require('../lib/emailLogin');

var UID = '11111111-2222-4333-8444-555555555555';
function fakeDb(rows) {
  var users = rows || [];
  return {
    users: users,
    query: async function(sql, p) {
      if (/^SELECT id, tenant_id/.test(sql)) return { rows: users.filter(function(u) { return u.id === p[0]; }) };
      if (/lower\(email\)/.test(sql)) return { rows: users.filter(function(u) { return u.email === p[0]; }) };
      if (/^INSERT INTO users/.test(sql)) {
        if (users.some(function(u) { return u.id === p[0]; })) return { rows: [] };
        var u = { id: p[0], tenant_id: p[1], email: p[2], username: p[3], account_type: 'standard', deleted_at: null };
        users.push(u); return { rows: [u] };
      }
      throw new Error('unexpected ' + sql);
    }
  };
}
function mk(opts) {
  opts = opts || {};
  var d = opts.db || fakeDb();
  var calls = [];
  var auth = { auth: {
    signInWithOtp: async function(a) { calls.push(['otp', a]); var seq = opts.otpSeq; return (seq && seq.length ? seq.shift() : opts.otpResult) || { error: null }; },
    verifyOtp: async function(a) { calls.push(['verify', a]); return a.token === '123456' ? { data: { user: { id: UID, email: 'Fan@Example.com' } } } : { error: { message: 'bad' } }; },
    getUser: async function(t) { calls.push(['getUser', t]); return t === 'a'.repeat(40) ? { data: { user: { id: UID, email: 'fan@example.com' } } } : { error: { message: 'bad' } }; }
  } };
  var logs = [];
  var el = EL.create({ auth: function() { return auth; }, log: { warn: function(m) { logs.push(m); } }, keyRefused: opts.keyRefused, query: d.query, pgUp: function() { return opts.pgDown ? false : true; }, sign: function(c) { return 'jwt:' + JSON.stringify(c); }, redirectTo: 'https://x/?signin=link' });
  return { el: el, calls: calls, db: d, logs: logs };
}

test('start: sends a link with the redirect, same answer for any valid email', async function() {
  var m = mk();
  var r = await m.el.start(' Fan@Example.com ');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(m.calls[0][1], { email: 'fan@example.com', options: { shouldCreateUser: true, emailRedirectTo: 'https://x/?signin=link' } });
  assert.strictEqual((await m.el.start('nope')).status, 400);
});

test('start: passes on a rate limit, hides other errors', async function() {
  assert.strictEqual((await mk({ otpResult: { error: { message: 'For security purposes, you can only request this after 30 seconds' } } }).el.start('a@b.co')).status, 429);
  assert.strictEqual((await mk({ otpResult: { error: { message: 'Signups not allowed' } } }).el.start('a@b.co')).status, 200);
});

test('code: new fan gets an account, a viewer token and the welcome flag', async function() {
  var m = mk();
  var r = await m.el.verifyCode('fan@example.com', '123 456', 't1');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.role, 'viewer');
  assert.strictEqual(r.userId, UID);
  assert.strictEqual(r.isNew, true);
  assert.strictEqual(r.username, '');
  assert.match(r.token, /"userId":"11111111/);
  assert.strictEqual(m.db.users[0].username, 'fan_1111111122');
  assert.strictEqual(m.db.users[0].email, 'fan@example.com');
});

test('code: wrong code refused; malformed refused without calling Supabase', async function() {
  var m = mk();
  assert.strictEqual((await m.el.verifyCode('fan@example.com', '999999')).status, 401);
  assert.strictEqual((await m.el.verifyCode('fan@example.com', 'abc')).status, 400);
  assert.strictEqual(m.calls.length, 1);
});

test('link: access token checked with Supabase; returning user with a handle is not new', async function() {
  var d = fakeDb([{ id: UID, tenant_id: 't1', email: 'fan@example.com', username: 'ana', account_type: 'standard', deleted_at: null }]);
  var m = mk({ db: d });
  var r = await m.el.session('a'.repeat(40), 't1');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.isNew, false);
  assert.strictEqual(r.username, 'ana');
  assert.strictEqual((await m.el.session('b'.repeat(40), 't1')).status, 401);
  assert.strictEqual((await m.el.session('x', 't1')).status, 400);
});

test('creators keep their account type as role', async function() {
  var d = fakeDb([{ id: UID, tenant_id: 't1', email: 'fan@example.com', username: 'boss', account_type: 'owner', deleted_at: null }]);
  assert.strictEqual((await mk({ db: d }).el.session('a'.repeat(40), 't1')).role, 'owner');
});

test('deleted, other site, email taken by a password account, database down', async function() {
  var del = fakeDb([{ id: UID, tenant_id: 't1', username: 'x', account_type: 'standard', deleted_at: new Date() }]);
  assert.strictEqual((await mk({ db: del }).el.session('a'.repeat(40), 't1')).status, 403);
  var other = fakeDb([{ id: UID, tenant_id: 't2', username: 'x', account_type: 'standard', deleted_at: null }]);
  assert.strictEqual((await mk({ db: other }).el.session('a'.repeat(40), 't1')).status, 403);
  var taken = fakeDb([{ id: 'another', tenant_id: 't1', email: 'fan@example.com', username: 'x' }]);
  assert.strictEqual((await mk({ db: taken }).el.session('a'.repeat(40), 't1')).status, 409);
  assert.strictEqual((await mk({ pgDown: true }).el.session('a'.repeat(40), 't1')).status, 503);
});

test('start: a refused key switches to the backup key and retries once', async function() {
  var switched = 0;
  var m = mk({ otpSeq: [{ error: { message: 'Invalid API key', status: 401 } }, { error: null }], keyRefused: function() { switched++; return true; } });
  var r = await m.el.start('fan@example.com');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(switched, 1);
  assert.strictEqual(m.calls.filter(function(c) { return c[0] === 'otp'; }).length, 2);
});

test('start: no email sent is said honestly and logged without the address', async function() {
  var m = mk({ otpResult: { error: { message: 'Invalid API key', status: 401 } }, keyRefused: function() { return false; } });
  var r = await m.el.start('Secret.Person@Example.com');
  assert.strictEqual(r.status, 503);
  assert.match(r.error, /couldn.t send the email/);
  assert.strictEqual(m.calls.length, 1);
  assert.strictEqual(m.logs.length, 1);
  assert.ok(!/secret\.person|example\.com/i.test(m.logs[0]));
  assert.strictEqual((await mk({ otpResult: { error: { message: 'Signups not allowed for otp', status: 422 } } }).el.start('a@b.co')).status, 200);
});
