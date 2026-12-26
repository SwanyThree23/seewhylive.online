'use strict';
// lib/keyActivity.js: the provider-call log behind Admin -> Server keys -> Activity.
var test = require('node:test');
var assert = require('node:assert');
var EventEmitter = require('events');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var keyActivity = require('../lib/keyActivity');

function setup(env) {
  var t = { now: 1000000 };
  var db = new Database(':memory:');
  var ka = keyActivity.create({ db: db, now: function() { return t.now; }, env: env || { OPENAI_API_KEY: 'sk-server-secret', OPENROUTER_API_KEY: 'or-server-secret' } });
  return { t: t, db: db, ka: ka };
}
function fakeHttps() {
  var reqs = [];
  return { reqs: reqs, request: function(opts) { var r = new EventEmitter(); r.opts = opts; reqs.push(r); return r; } };
}

test('fetch calls to providers are logged with feature, whose key, result and time; others are not', async function() {
  var s = setup();
  var g = { fetch: function(url) { s.t.now += 250; return String(url).indexOf('fail') !== -1 ? Promise.reject(new Error('net')) : Promise.resolve({ status: String(url).indexOf('elevenlabs') !== -1 ? 401 : 200 }); } };
  s.ka.install({ global: g });
  await g.fetch('https://api.openai.com/v1/audio/transcriptions', { headers: { Authorization: 'Bearer sk-server-secret' } });
  await g.fetch('https://openrouter.ai/api/v1/chat/completions', { headers: { Authorization: 'Bearer sk-or-creator-own' } });
  await g.fetch('https://api.elevenlabs.io/v1/music?x=1', { headers: { 'xi-api-key': 'el' } });
  await g.fetch('https://api.resend.com/fail/emails').catch(function() {});
  await g.fetch('https://example.com/v1/audio/speech');
  var out = s.ka.list({ range: '24h' });
  assert.strictEqual(out.rows.length, 4, 'example.com not logged');
  var byP = {}; out.rows.forEach(function(r) { byP[r.provider] = r; });
  assert.deepStrictEqual([byP.openai.feature, byP.openai.whose, byP.openai.result, byP.openai.ms], ['Speech to text', 'server', 'ok', 250]);
  assert.deepStrictEqual([byP.openrouter.feature, byP.openrouter.whose], ['AI text', 'creator']);
  assert.deepStrictEqual([byP.elevenlabs.feature, byP.elevenlabs.result, byP.elevenlabs.status], ['Song audio', 'refused', 401]);
  assert.strictEqual(byP.resend.result, 'no-answer');
  var or = out.providers.filter(function(p) { return p.id === 'openrouter'; })[0];
  assert.deepStrictEqual([or.label, or.calls, or.problems], ['OpenRouter', 1, 0]);
});

test('nothing secret is stored: no key, URL query, body or reply', async function() {
  var s = setup();
  var g = { fetch: function() { return Promise.resolve({ status: 200, body: 'reply-text-xyz' }); } };
  s.ka.install({ global: g });
  await g.fetch('https://api.openai.com/v1/audio/speech?token=q-secret', { method: 'POST', headers: { Authorization: 'Bearer sk-server-secret' }, body: 'hello private words' });
  var dump = JSON.stringify(s.db.prepare('SELECT * FROM key_activity').all());
  ['sk-server-secret', 'q-secret', 'hello private words', 'reply-text-xyz', 'token'].forEach(function(x) { assert.ok(dump.indexOf(x) === -1, x + ' stored'); });
  var cols = s.db.prepare('PRAGMA table_info(key_activity)').all().map(function(c) { return c.name; });
  assert.deepStrictEqual(cols, ['id', 'ts', 'provider', 'feature', 'whose', 'result', 'status', 'ms']);
});

test('https.request (OpenAI SDK, tts.js) is logged once per call and passes through', function() {
  var s = setup();
  var h = fakeHttps();
  s.ka.install({ https: h });
  var r1 = h.request({ hostname: 'api.openai.com', path: '/v1/audio/speech', headers: { Authorization: 'Bearer sk-server-secret' } });
  s.t.now += 1200;
  r1.emit('response', { statusCode: 200 }); r1.emit('close');
  var r2 = h.request('https://api.openai.com/v1/images/generations', { headers: { authorization: 'Bearer other' } });
  r2.emit('error', new Error('timeout')); r2.emit('close');
  h.request({ hostname: 'localhost', path: '/x' }).emit('response', { statusCode: 200 });
  var rows = s.ka.list({ range: '24h' }).rows;
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual([rows[1].feature, rows[1].result, rows[1].ms, rows[1].whose], ['Voices', 'ok', 1200, 'server']);
  assert.deepStrictEqual([rows[0].feature, rows[0].result, rows[0].whose], ['Images', 'no-answer', 'creator']);
  assert.strictEqual(h.reqs.length, 3, 'every request still made');
});

test('installs once; a broken log never breaks a call', async function() {
  var s = setup();
  var g = { fetch: function() { return Promise.resolve({ status: 200, ok: true }); } };
  s.ka.install({ global: g });
  var once = g.fetch;
  s.ka.install({ global: g });
  assert.strictEqual(g.fetch, once);
  s.db.exec('DROP TABLE key_activity');
  var res = await g.fetch('https://api.openai.com/v1/models');
  assert.strictEqual(res.ok, true);
  var bad = await g.fetch({ nonsense: true });
  assert.strictEqual(bad.ok, true);
});

test('filters by provider, problems and range; 180 days kept', function() {
  var s = setup();
  function call(url, status, auth) { var d = s.ka.start(url, { authorization: auth || '' }); d(status); }
  call('https://api.openai.com/v1/audio/speech', 200);
  call('https://api.openai.com/v1/audio/speech', 500);
  call('https://openrouter.ai/api/v1/chat/completions', 429);
  assert.strictEqual(s.ka.list({ provider: 'openai', range: '24h' }).rows.length, 2);
  assert.strictEqual(s.ka.list({ result: 'problems', range: '24h' }).rows.length, 2);
  assert.strictEqual(s.ka.list({ result: 'failed', range: '24h' }).rows[0].status, 500);
  assert.strictEqual(s.ka.list({ provider: "x' OR 1=1 --", range: 'bogus' }).range, '7d', 'unknown filters ignored');
  s.t.now += 8 * 24 * 3600 * 1000;
  assert.strictEqual(s.ka.list({ range: '7d' }).rows.length, 0);
  assert.strictEqual(s.ka.list({ range: '30d' }).rows.length, 3);
  s.t.now += 180 * 24 * 3600 * 1000;
  s.ka.prune();
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM key_activity').get().n, 0);
});

test('feature names and results', function() {
  assert.strictEqual(keyActivity.feature('/v1/text-to-speech/abc'), 'Voices');
  assert.strictEqual(keyActivity.feature('/v9/unknown'), 'Other');
  assert.deepStrictEqual([0, 204, 403, 503].map(keyActivity.resultOf), ['no-answer', 'ok', 'refused', 'failed']);
});

test('index.js installs it and the activity route is admin-only', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /keyActivity\.install\(\{ global: globalThis, https: require\('https'\) \}\)/);
  assert.match(idx, /app\.get\('\/api\/admin\/server-keys\/activity', requireAuth, _keysAdmin,/);
});
