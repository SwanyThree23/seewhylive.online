'use strict';
// Sign-in key choice: anon key normally, the service key while Supabase
// refuses the anon key, and health/panel wiring.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../lib/supabaseAuthKey');

function withEnv(env, fn) {
  const keep = {};
  for (const k of Object.keys(env)) { keep[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  return Promise.resolve().then(fn).finally(() => { for (const k of Object.keys(keep)) { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; } });
}
const ENV = { SUPABASE_URL: 'https://proj.example', SUPABASE_ANON_KEY: 'anon-test', SUPABASE_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: 'svc-test' };

test('decide', () => {
  assert.strictEqual(K.decide(true, true, true), 'ok');
  assert.strictEqual(K.decide(false, true, true), 'fallback');
  assert.strictEqual(K.decide(false, true, false), 'refused');
  assert.strictEqual(K.decide(null, false, true), 'fallback');
  assert.strictEqual(K.decide(null, false, false), 'missing');
  assert.strictEqual(K.decide(null, true, true), null);
});

test('accepted anon key is used; refused one falls back to the service key', () => withEnv(ENV, async () => {
  K._reset();
  let asked;
  assert.strictEqual(await K.check(async (url, o) => { asked = [url, o.headers.apikey]; return { ok: true, status: 200 }; }), 'ok');
  assert.deepStrictEqual(asked, ['https://proj.example/auth/v1/settings', 'anon-test']);
  assert.strictEqual(K.key(), 'anon-test');
  K._reset();
  const logs = [];
  assert.strictEqual(await K.check(async () => ({ ok: false, status: 401 }), { warn: (m) => logs.push(m) }), 'fallback');
  assert.strictEqual(K.key(), 'svc-test');
  assert.strictEqual(logs.length, 1);
  assert.ok(!logs[0].includes('svc-test') && !logs[0].includes('anon-test'));
  // a network error keeps the last answer; a fresh check is throttled
  assert.strictEqual(await K.check(async () => { throw new Error('x'); }), 'fallback');
  K._reset();
  assert.strictEqual(await K.check(async () => { throw new Error('x'); }), null);
  assert.strictEqual(K.key(), 'anon-test');
  K.markRefused();
  assert.strictEqual(K.state(), 'fallback');
  assert.strictEqual(K.key(), 'svc-test');
  K._reset();
}));

test('wired into sign-in, health and Server status', () => {
  const login = fs.readFileSync(path.join(__dirname, '..', 'routes', 'login.js'), 'utf8');
  assert.match(login, /function authClient\(\) \{\n  return createClient\(\n    process\.env\.SUPABASE_URL,\n    authKey\.key\(\),/);
  assert.ok(!/SUPABASE_ANON_KEY \|\| process\.env\.SUPABASE_KEY/.test(login));
  assert.match(login, /keyRefused: function\(\)/);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /supabaseAuth: require\('\.\/lib\/supabaseAuthKey'\)\.state\(\),/);
  const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'InsForgeTab.jsx'), 'utf8');
  assert.match(panel, /id: 'sbauth', name: 'Supabase sign-in \(email links\)'/);
});
