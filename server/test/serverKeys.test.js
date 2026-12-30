'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var sk = require('../lib/serverKeys');

var OR = 'sk-or-v1-' + 'a'.repeat(40);

test('cleans phone paste junk; checks the shape per provider', function() {
  assert.strictEqual(sk.clean(' \u200B"' + OR + '"\n\u00A0'), OR);
  assert.strictEqual(sk.check('OPENROUTER_API_KEY', OR + '\n').value, OR);
  assert.throws(function() { sk.check('OPENROUTER_API_KEY', 'sk-' + 'a'.repeat(40)); }, /doesn.t look like an OpenRouter key/);
  assert.ok(sk.check('OPENAI_API_KEY', 'sk-proj-' + 'b'.repeat(40)));
  assert.ok(sk.check('RESEND_API_KEY', 're_' + 'C'.repeat(20)));
  assert.ok(sk.check('ELEVENLABS_API_KEY', 'sk_' + 'd'.repeat(40)));
  assert.throws(function() { sk.check('JWT_SECRET', 'x'.repeat(40)); }, /can.t be set here/);
  assert.throws(function() { sk.check('STRIPE_SECRET_KEY', 'sk_live_' + 'x'.repeat(40)); }, /can.t be set here/);
  assert.throws(function() { sk.check('RESEND_API_KEY', 're_abc\nJWT_SECRET=evil'); }, /doesn.t look like/);
  assert.throws(function() { sk.check('RESEND_API_KEY', ''); }, /Paste the key first/);
});

test('error messages never contain the pasted value', function() {
  var secret = 'sk-or-' + 'z'.repeat(10) + '!!!';
  try { sk.check('OPENROUTER_API_KEY', secret); assert.fail('should throw'); } catch (e) { assert.ok(e.message.indexOf(secret) === -1 && e.message.indexOf('zzzz') === -1); }
});

test('save replaces the line (and duplicates), keeps the rest, mode 600, sets the live env; status shows only set/not set', function() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-'));
  var f = path.join(dir, '.env');
  fs.writeFileSync(f, 'PORT=4000\nOPENROUTER_API_KEY=old\n# note\nexport OPENROUTER_API_KEY=old2\nJWT_SECRET=keep\n', { mode: 0o644 });
  var env = {};
  sk.save(f, env, 'OPENROUTER_API_KEY', OR);
  var txt = fs.readFileSync(f, 'utf8');
  assert.strictEqual(txt, 'PORT=4000\nOPENROUTER_API_KEY=' + OR + '\n# note\nJWT_SECRET=keep\n');
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
  assert.strictEqual(env.OPENROUTER_API_KEY, OR);
  sk.save(f, env, 'RESEND_API_KEY', 're_' + 'Q'.repeat(20));
  assert.match(fs.readFileSync(f, 'utf8'), /JWT_SECRET=keep\nRESEND_API_KEY=re_Q+\n$/);
  var st = sk.status(env);
  assert.deepStrictEqual(st.slice(0, 4).map(function(k) { return [k.name, k.set]; }), [['OPENROUTER_API_KEY', true], ['OPENAI_API_KEY', false], ['ELEVENLABS_API_KEY', false], ['RESEND_API_KEY', true]]);
  assert.deepStrictEqual(st.slice(4).map(function(k) { return k.name; }), ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME', 'ERROR_ALERT_WEBHOOK', 'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'TURN_URL', 'TURN_SECRET', 'TURN_USERNAME', 'TURN_CREDENTIAL', 'TTS_VOICE']);
  assert.ok(JSON.stringify(st).indexOf(OR) === -1, 'status never carries a value');
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['.env'], 'no temp file left');
});

test('index.js: admin in token AND in the users table; restart refuses while live unless forced', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var mw = src.slice(src.indexOf('function _keysAdmin'), src.indexOf('function _liveRoomCount'));
  assert.match(mw, /req\.user\.role !== 'admin'\) return res\.status\(403\)/);
  assert.match(mw, /SELECT role FROM users WHERE id::text = \$1 AND deleted_at IS NULL/);
  assert.match(mw, /row\.role !== 'admin'\) return res\.status\(403\)/);
  assert.match(mw, /res\.status\(503\)/);
  assert.match(src, /app\.put\('\/api\/admin\/server-keys\/:name', requireAuth, _keysLimit, _keysAdmin,/);
  assert.match(src, /if \(live && !\(req\.body && req\.body\.force === true\)\) return res\.status\(409\)/);
  var put = src.slice(src.indexOf("app.put('/api/admin/server-keys/:name'"), src.indexOf("app.post('/api/admin/server-keys/restart'"));
  assert.ok(put.indexOf('req.body.value') === -1 || !/logger\.[a-z]+\([^)]*req\.body/.test(put), 'the value is never logged');
});

test('Telegram bot and crash-alert link can be set from the phone; wrong shapes are refused', function() {
  var tok = [1234567, 'A'.repeat(35)].join(':');            // built here: no token-shaped literal in the repo
  assert.strictEqual(sk.check('TELEGRAM_BOT_TOKEN', ' ' + tok + '\n').value, tok);
  assert.strictEqual(sk.check('TELEGRAM_BOT_USERNAME', 'MyShowBot').value, 'MyShowBot');
  assert.strictEqual(sk.check('ERROR_ALERT_WEBHOOK', 'https://discord.com/api/webhooks/123/abc_DEF').name, 'ERROR_ALERT_WEBHOOK');
  assert.throws(function() { sk.check('TELEGRAM_BOT_TOKEN', 'not-a-token'); }, /look like/);
  assert.throws(function() { sk.check('TELEGRAM_BOT_USERNAME', '@nobotname'); }, /look like/);
  assert.throws(function() { sk.check('ERROR_ALERT_WEBHOOK', 'https://evil.example/api/webhooks/1/x'); }, /look like/);
  assert.throws(function() { sk.check('ERROR_ALERT_WEBHOOK', 'http://discord.com/api/webhooks/1/x'); }, /look like/);
  assert.throws(function() { sk.check('STRIPE_SECRET_KEY', 'x'); }, /can\u2019t be set here|can’t be set here/);
});
