'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var pf = require('../lib/preflight');

function byName(list, name) { return list.filter(function(r) { return r.name === name; })[0]; }

test('version parsing and comparison', function() {
  assert.deepStrictEqual(pf.parseVersion('v1.9.3'), [1, 9, 3]);
  assert.deepStrictEqual(pf.parseVersion('mediamtx v1.12'), [1, 12, 0]);
  assert.strictEqual(pf.parseVersion('garbage'), null);
  assert.strictEqual(pf.versionAtLeast('v1.8.0', '1.8.0'), true);
  assert.strictEqual(pf.versionAtLeast('v1.12.1', '1.8.0'), true);
  assert.strictEqual(pf.versionAtLeast('v1.7.9', '1.8.0'), false);
  assert.strictEqual(pf.versionAtLeast('v0.23.0', '1.8.0'), false);
  assert.strictEqual(pf.checkMediamtxVersion('v1.6.0').status, 'fail');
  assert.strictEqual(pf.checkMediamtxVersion('v1.9.0').status, 'pass');
  assert.strictEqual(pf.checkMediamtxVersion(null).status, 'warn');
});

test('production env: missing secrets fail, good env passes', function() {
  var bad = pf.checkEnv({ NODE_ENV: 'production', MEDIASOUP_ANNOUNCED_IP: '10.0.0.4', COSTREAM_ALLOW_HOSTS: '127.0.0.1' });
  ['JWT_SECRET', 'RTMP_CALLBACK_SECRET', 'VAULT_SECRET', 'SUPABASE_DB_URL', 'MEDIASOUP_ANNOUNCED_IP'].forEach(function(n) {
    assert.strictEqual(byName(bad, n).status, 'fail', n);
    assert.ok(byName(bad, n).fix, n + ' has a fix hint');
  });
  assert.strictEqual(byName(bad, 'COSTREAM_ALLOW_HOSTS').status, 'warn');
  var good = pf.checkEnv({
    NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(48), RTMP_CALLBACK_SECRET: 'y'.repeat(48),
    VAULT_SECRET: 'ab'.repeat(32), MEDIASOUP_ANNOUNCED_IP: '203.0.113.7', SUPABASE_DB_URL: 'postgres://u@h/db', RTMP_PUBLIC_HOST: 'rtmp.example.com'
  });
  assert.ok(good.every(function(r) { return r.status === 'pass'; }), JSON.stringify(good));
  // Dev: a missing callback secret is only a warning.
  assert.strictEqual(byName(pf.checkEnv({ NODE_ENV: 'development' }), 'RTMP_CALLBACK_SECRET').status, 'warn');
});

test('secret values are never echoed', function() {
  var env = { NODE_ENV: 'production', JWT_SECRET: 'SECRETJWT'.repeat(5), RTMP_CALLBACK_SECRET: 'SECRETCB'.repeat(5), VAULT_SECRET: 'cd'.repeat(32), SUPABASE_DB_URL: 'postgres://user:SECRETPW@h/db' };
  var out = JSON.stringify(pf.checkEnv(env));
  ['SECRETJWT', 'SECRETCB', 'cdcdcdcd', 'SECRETPW'].forEach(function(s) { assert.ok(out.indexOf(s) === -1, s); });
  assert.strictEqual(pf.redactUrl('rtmp://a.rtmp.youtube.com/live2/abcd-efgh'), 'rtmp://a.rtmp.youtube.com/live2/<key>');
});

test('ffmpeg capability parsing', function() {
  var enc = ' V....D libx264              libx264 H.264\n A....D aac                  AAC (Advanced Audio Coding)';
  var proto = 'Output:\n  rtmp\n  rtmps\n  tls\n';
  assert.ok(pf.checkFfmpeg('ffmpeg version 6.1', enc, proto).every(function(r) { return r.status === 'pass'; }));
  var noX = pf.checkFfmpeg('ffmpeg version 6.1', ' A....D aac  AAC', 'Output:\n  rtmp\n');
  assert.strictEqual(byName(noX, 'ffmpeg libx264').status, 'fail');
  assert.strictEqual(byName(noX, 'ffmpeg rtmps').status, 'warn');
  assert.strictEqual(pf.checkFfmpeg(null)[0].status, 'fail');
});

test('loopback probe verdicts and summary', function() {
  assert.strictEqual(pf.checkLoopbackProbe(['video:h264', 'audio:aac']).status, 'pass');
  assert.strictEqual(pf.checkLoopbackProbe([]).status, 'fail');
  assert.strictEqual(pf.checkLoopbackProbe(['video:h264']).status, 'fail');
  var s = pf.summarize([{ status: 'pass' }, { status: 'warn' }, { status: 'fail' }]);
  assert.deepStrictEqual([s.pass, s.warn, s.fail, s.ok], [1, 1, 1, false]);
});

test('npm scripts point at the real entrypoint', function() {
  var pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.strictEqual(pkg.scripts.start, 'node index.js');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'index.js')));
  assert.strictEqual(pkg.scripts.preflight, 'node scripts/preflight.js');
});

test('Node version check: 22+ passes, 20 fails with the fix', () => {
  const pf = require('../lib/preflight');
  assert.strictEqual(pf.checkNode('v22.11.0').status, 'pass');
  assert.strictEqual(pf.checkNode('v24.1.0').status, 'pass');
  const old = pf.checkNode('v20.20.2');
  assert.strictEqual(old.status, 'fail');
  assert.match(old.fix, /setup_22\.x/);
});
