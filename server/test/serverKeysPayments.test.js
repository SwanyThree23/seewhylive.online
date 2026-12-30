'use strict';
// Server keys: Stripe, storage and crash-alert settings (lib/serverKeys.js,
// lib/connectionCheck.js, GET /api/stripe/config).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var sk = require('../lib/serverKeys');

var SK_LIVE = 'sk_live_' + 'A1b2'.repeat(8);
var SK_TEST = 'sk_test_' + 'C3d4'.repeat(8);
var PK_LIVE = 'pk_live_' + 'E5f6'.repeat(8);
var PK_TEST = 'pk_test_' + 'G7h8'.repeat(8);
var WHSEC = 'whsec_' + 'k'.repeat(32);
var DISCORD = 'https://discord.com/api/webhooks/123456789012345678/' + 'Ab_-'.repeat(12);
var SLACK = 'https://hooks.slack.com/services/T0123ABCD/B0123ABCD/' + 'x'.repeat(24);

function resp(status, body) { return { status: status, ok: status >= 200 && status < 300, text: function() { return Promise.resolve(body || ''); } }; }

test('Stripe, storage and alert keys have shapes; junk and other settings are refused', function() {
  assert.ok(sk.check('STRIPE_SECRET_KEY', SK_LIVE));
  assert.ok(sk.check('STRIPE_SECRET_KEY', 'rk_test_' + 'z'.repeat(30)));
  assert.ok(sk.check('STRIPE_PUBLISHABLE_KEY', PK_TEST));
  assert.ok(sk.check('STRIPE_WEBHOOK_SECRET', WHSEC));
  assert.throws(function() { sk.check('STRIPE_SECRET_KEY', PK_LIVE); }, /doesn.t look like/);
  assert.throws(function() { sk.check('STRIPE_PUBLISHABLE_KEY', SK_LIVE); }, /doesn.t look like/);
  assert.throws(function() { sk.check('STRIPE_SECRET_KEY', SK_LIVE + '\nJWT_SECRET=evil'); }, /doesn.t look like/);
  assert.ok(sk.check('S3_BUCKET', 'seewhy-replays'));
  assert.throws(function() { sk.check('S3_BUCKET', 'Bad_Bucket'); }, /doesn.t look like/);
  assert.strictEqual(sk.check('S3_ENDPOINT', 'https://s3.us-west-004.backblazeb2.com/').value, 'https://s3.us-west-004.backblazeb2.com');
  assert.throws(function() { sk.check('S3_ENDPOINT', 'http://s3.example.com'); }, /doesn.t look like/);
  assert.ok(sk.check('S3_REGION', 'auto'));
  assert.ok(sk.check('ERROR_ALERT_WEBHOOK', DISCORD));
  assert.ok(sk.check('ERROR_ALERT_WEBHOOK', SLACK));
  assert.throws(function() { sk.check('ERROR_ALERT_WEBHOOK', 'https://evil.example.com/api/webhooks/1/abc'); }, /doesn.t look like/);
  ['JWT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'VAULT_SECRET', 'ENCRYPTION_KEY', 'DB_PATH', 'STRIPE_PRICE_PRO'].forEach(function(n) {
    assert.throws(function() { sk.check(n, 'x'.repeat(40)); }, /can.t be set here/, n);
  });
});

test('status shows the Stripe mode (from the prefix) and restart flags, never a value; warns on mixed modes', function() {
  var rows = sk.status({ STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_TEST, S3_BUCKET: 'my-private-bucket-77' });
  var by = {}; rows.forEach(function(r) { by[r.name] = r; });
  assert.strictEqual(by.STRIPE_SECRET_KEY.mode, 'live');
  assert.strictEqual(by.STRIPE_PUBLISHABLE_KEY.mode, 'test');
  assert.strictEqual(by.STRIPE_SECRET_KEY.restart, true);
  assert.strictEqual(by.S3_BUCKET.restart, true);
  assert.ok(!by.ERROR_ALERT_WEBHOOK.restart, 'alerts apply at once');
  var json = JSON.stringify(rows);
  [SK_LIVE, PK_TEST, 'my-private-bucket-77'].forEach(function(v) { assert.ok(json.indexOf(v) === -1, 'value leaked'); });
  var w = sk.warnings({ STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_TEST });
  assert.deepStrictEqual(w.map(function(x) { return x.id; }), ['stripe-mode']);
  assert.ok(JSON.stringify(w).indexOf(SK_LIVE) === -1);
  assert.deepStrictEqual(sk.warnings({ STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_LIVE }), []);
  assert.deepStrictEqual(sk.warnings({ STRIPE_SECRET_KEY: SK_TEST }).map(function(x) { return x.id; }), ['stripe-pk']);
});

test('a Stripe secret key is saved only after Stripe accepts it; refusals change nothing and never echo the key', async function() {
  var calls = [];
  var ok = function(url, opts) { calls.push([url, opts.headers.Authorization]); return Promise.resolve(resp(200, '{}')); };
  await sk.verify('STRIPE_SECRET_KEY', SK_LIVE, ok);
  assert.deepStrictEqual(calls, [['https://api.stripe.com/v1/balance', 'Bearer ' + SK_LIVE]]);
  var cases = [[401, /Stripe refused this key/], [403, /restricted key/], [500, /error \(500\)/]];
  for (var i = 0; i < cases.length; i++) {
    var c = cases[i];
    await assert.rejects(sk.verify('STRIPE_SECRET_KEY', SK_LIVE, function() { return Promise.resolve(resp(c[0], 'sk_live_echo ' + SK_LIVE)); }), function(e) {
      assert.match(e.message, c[1]); assert.strictEqual(e.status, 400); assert.ok(e.message.indexOf(SK_LIVE) === -1); return true;
    });
  }
  await assert.rejects(sk.verify('STRIPE_SECRET_KEY', SK_LIVE, function() { return Promise.reject(new Error('down ' + SK_LIVE)); }), function(e) {
    assert.match(e.message, /Couldn.t reach Stripe/); assert.ok(e.message.indexOf(SK_LIVE) === -1); return true;
  });
  // Other keys aren't sent anywhere before saving.
  var none = function() { throw new Error('no call expected'); };
  await sk.verify('STRIPE_WEBHOOK_SECRET', WHSEC, none);
  await sk.verify('ERROR_ALERT_WEBHOOK', DISCORD, none);
  await assert.rejects(sk.verify('JWT_SECRET', 'x'.repeat(40), none), /can.t be set here/);
});

test('saving writes the .env line and the live env', function() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skp-'));
  var envPath = path.join(dir, '.env');
  fs.writeFileSync(envPath, 'JWT_SECRET=keep\nSTRIPE_SECRET_KEY=' + SK_TEST + '\n');
  var env = {};
  sk.save(envPath, env, 'STRIPE_SECRET_KEY', SK_LIVE);
  sk.save(envPath, env, 'S3_ENDPOINT', 'https://s3.example.com/');
  var text = fs.readFileSync(envPath, 'utf8');
  assert.match(text, /^JWT_SECRET=keep$/m);
  assert.strictEqual((text.match(/STRIPE_SECRET_KEY=/g) || []).length, 1);
  assert.ok(text.indexOf('STRIPE_SECRET_KEY=' + SK_LIVE) >= 0);
  assert.ok(text.indexOf('S3_ENDPOINT=https://s3.example.com\n') >= 0);
  assert.strictEqual(env.STRIPE_SECRET_KEY, SK_LIVE);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Check connections: Stripe mode + webhook, storage bucket, alerts; no secret in any result', async function() {
  var seen = [];
  var replies = {};
  var fetchFake = function(url, opts) {
    seen.push({ url: url, method: (opts && opts.method) || 'GET', body: opts && opts.body });
    var key = Object.keys(replies).filter(function(k) { return url.indexOf(k) >= 0; })[0];
    return Promise.resolve(key ? replies[key] : resp(404, ''));
  };
  var cc = require('../lib/connectionCheck').create({ fetch: fetchFake, jwt: require('jsonwebtoken') });
  var env = { STRIPE_SECRET_KEY: SK_LIVE, STRIPE_WEBHOOK_SECRET: WHSEC, S3_BUCKET: 'seewhy-replays', S3_ACCESS_KEY_ID: 'AKIA' + 'Q'.repeat(16), S3_SECRET_ACCESS_KEY: 's'.repeat(40), S3_ENDPOINT: 'https://s3.example.com', ERROR_ALERT_WEBHOOK: DISCORD };
  var pick = function(results, name) { return results.filter(function(r) { return r.name === name; })[0]; };

  replies['/v1/balance'] = resp(200, '{}');
  replies['/v1/webhook_endpoints'] = resp(200, JSON.stringify({ data: [{ url: 'https://api.seewhylive.online/api/stripe/webhook', status: 'enabled' }] }));
  replies['s3.example.com'] = resp(404, '<Error><Code>NoSuchKey</Code></Error>');
  replies['discord.com'] = resp(200, '{"id":"1"}');
  var r = await cc.check(env);
  assert.strictEqual(pick(r, 'STRIPE_SECRET_KEY').state, 'ok');
  assert.match(pick(r, 'STRIPE_SECRET_KEY').note, /LIVE mode · webhook found/);
  assert.strictEqual(pick(r, 'S3_BUCKET').state, 'ok');
  assert.strictEqual(pick(r, 'ERROR_ALERT_WEBHOOK').state, 'ok');
  var discordCall = seen.filter(function(c) { return c.url === DISCORD; })[0];
  assert.strictEqual(discordCall.method, 'GET', 'the alert check posts no message');
  var s3Call = seen.filter(function(c) { return c.url.indexOf('s3.example.com') >= 0; })[0];
  assert.strictEqual(s3Call.method, 'GET');
  assert.match(s3Call.url, /^https:\/\/s3\.example\.com\/seewhy-replays\/seewhy\/connection-check-\d+$/);

  replies['/v1/webhook_endpoints'] = resp(200, JSON.stringify({ data: [{ url: 'https://old.example.com/hook', status: 'enabled' }, { url: 'https://api.seewhylive.online/api/stripe/webhook', status: 'disabled' }] }));
  replies['s3.example.com'] = resp(404, '<Error><Code>NoSuchBucket</Code></Error>');
  replies['discord.com'] = resp(404, '{"message":"Unknown Webhook"}');
  r = await cc.check(env);
  assert.strictEqual(pick(r, 'STRIPE_SECRET_KEY').state, 'bad');
  assert.match(pick(r, 'STRIPE_SECRET_KEY').note, /no webhook/);
  assert.strictEqual(pick(r, 'S3_BUCKET').state, 'bad');
  assert.match(pick(r, 'S3_BUCKET').note, /no bucket/);
  assert.strictEqual(pick(r, 'ERROR_ALERT_WEBHOOK').state, 'bad');

  replies['/v1/balance'] = resp(401, '{"error":{"message":"Invalid API Key provided: ' + SK_LIVE + '"}}');
  replies['s3.example.com'] = resp(403, '<Error><Code>SignatureDoesNotMatch</Code></Error>');
  r = await cc.check(env);
  assert.strictEqual(pick(r, 'STRIPE_SECRET_KEY').state, 'bad');
  assert.strictEqual(pick(r, 'S3_BUCKET').state, 'bad');
  var all = JSON.stringify(r);
  [SK_LIVE, WHSEC, 's'.repeat(40), DISCORD].forEach(function(v) { assert.ok(all.indexOf(v) === -1, 'a secret came back'); });

  // Slack: an empty POST that Slack answers with no_text (nothing is posted).
  replies['hooks.slack.com'] = resp(400, 'no_text');
  r = await cc.check({ ERROR_ALERT_WEBHOOK: SLACK });
  assert.strictEqual(pick(r, 'ERROR_ALERT_WEBHOOK').state, 'ok');
  var slackCall = seen.filter(function(c) { return c.url === SLACK; })[0];
  assert.strictEqual(slackCall.method, 'POST'); assert.strictEqual(slackCall.body, '{}');

  // Storage with only some keys says which are missing.
  r = await cc.check({ S3_BUCKET: 'my-private-bucket-77' });
  assert.match(pick(r, 'S3_BUCKET').note, /Missing: S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/);
});

test('server wiring: Stripe secret checked before saving; publishable key only when the modes match', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var put = src.slice(src.indexOf("app.put('/api/admin/server-keys/:name'"), src.indexOf("app.get('/api/stripe/config'"));
  assert.ok(put.indexOf('serverKeys.verify(') >= 0 && put.indexOf('serverKeys.verify(') < put.indexOf('serverKeys.save('), 'verify runs before save');
  var cfg = src.slice(src.indexOf("app.get('/api/stripe/config'"), src.indexOf("app.get('/api/stripe/config'") + 900);
  assert.match(cfg, /publishableKey: ok \? pk : ''/);
  assert.ok(cfg.indexOf('STRIPE_SECRET_KEY') >= 0 && cfg.indexOf('res.json({ configured: true, publishableKey: ok ? pk') >= 0);
  assert.ok(!/publishableKey:\s*process\.env\.STRIPE_SECRET_KEY/.test(cfg), 'the secret key is never sent');
});
