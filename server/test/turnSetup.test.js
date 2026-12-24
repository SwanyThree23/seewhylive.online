'use strict';
// scripts/turn-setup.sh in dry-run mode (no apt, systemctl or ufw).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');

var SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'turn-setup.sh');

function run(dir, extra) {
  var env = Object.assign({}, process.env, { SEEWHY_DIR: dir, TURN_CONF: path.join(dir, 'turnserver.conf'), TURN_DRY_RUN: '1', TURN_PUBLIC_IP: '203.0.113.7' }, extra || {});
  return cp.execFileSync('bash', [SCRIPT], { env: env, encoding: 'utf8' });
}
function fresh(envText, confText) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  fs.mkdirSync(path.join(dir, 'server'));
  fs.writeFileSync(path.join(dir, 'server', '.env'), envText);
  if (confText != null) fs.writeFileSync(path.join(dir, 'turnserver.conf'), confText);
  return dir;
}
var read = function(dir, f) { return fs.readFileSync(path.join(dir, f), 'utf8'); };

test('makes a secret, writes coturn config, never prints the secret', function() {
  var dir = fresh('PORT=3001\n');
  var out = run(dir);
  var m = /^TURN_SECRET=([0-9a-f]{64})$/m.exec(read(dir, 'server/.env'));
  assert.ok(m, 'secret written to .env');
  assert.ok(out.indexOf(m[1]) === -1, 'secret not in output');
  var conf = read(dir, 'turnserver.conf');
  assert.match(conf, new RegExp('^static-auth-secret=' + m[1] + '$', 'm'));
  assert.match(conf, /^use-auth-secret$/m);
  assert.match(conf, /^external-ip=203\.0\.113\.7$/m);
  assert.match(conf, /^min-port=50000$/m);
  assert.match(conf, /^denied-peer-ip=10\.0\.0\.0-10\.255\.255\.255$/m);
  assert.match(conf, /^denied-peer-ip=127\.0\.0\.0-127\.255\.255\.255$/m);
  assert.strictEqual(fs.statSync(path.join(dir, 'server/.env')).mode & 0o077, 0, '.env is private');
  assert.doesNotMatch(read(dir, 'server/.env'), /TURN_URL/, 'dry run: no URL until coturn listens');
  assert.strictEqual(read(dir, 'logs/turn-setup.status').trim(), 'dry-run');
  // Running again keeps the same secret.
  run(dir);
  assert.strictEqual((read(dir, 'server/.env').match(/^TURN_SECRET=/mg) || []).length, 1);
  assert.match(read(dir, 'server/.env'), new RegExp('^TURN_SECRET=' + m[1] + '$', 'm'));
});

test('keeps the existing secret, or adopts coturn\'s own', function() {
  var dir = fresh('TURN_SECRET=abc123\n');
  run(dir);
  assert.match(read(dir, 'turnserver.conf'), /^static-auth-secret=abc123$/m);
  var dir2 = fresh('PORT=1\n', 'listening-port=3478\nstatic-auth-secret=fromconf\n');
  run(dir2);
  assert.match(read(dir2, 'server/.env'), /^TURN_SECRET=fromconf$/m);
  assert.match(read(dir2, 'turnserver.conf'), /^static-auth-secret=fromconf$/m);
  assert.ok(fs.existsSync(path.join(dir2, 'turnserver.conf.before-seewhy')), 'old config kept');
});

test('leaves a mismatched coturn config alone; no-op once TURN_URL is set; no public IP', function() {
  var conf = 'static-auth-secret=other\n';
  var dir = fresh('TURN_SECRET=mine\n', conf);
  var out = run(dir);
  assert.match(out, /different static-auth-secret/);
  assert.strictEqual(read(dir, 'turnserver.conf'), conf);
  var dir2 = fresh('TURN_URL=turn:x:3478\n');
  assert.match(run(dir2), /nothing to do/);
  assert.ok(!fs.existsSync(path.join(dir2, 'turnserver.conf')));
  var dir3 = fresh('PORT=1\n');
  assert.match(run(dir3, { TURN_PUBLIC_IP: '192.168.1.5' }), /no public IPv4/);
  assert.strictEqual(read(dir3, 'logs/turn-setup.status').trim(), 'no-public-ip');
  assert.strictEqual(read(dir2, 'logs/turn-setup.status').trim(), 'ok');
  // The media server's public IP setting is used when none is given.
  var dir4 = fresh('MEDIASOUP_ANNOUNCED_IP=198.51.100.9\n');
  run(dir4, { TURN_PUBLIC_IP: '' });
  assert.match(read(dir4, 'turnserver.conf'), /^external-ip=198\.51\.100\.9$/m);
  assert.doesNotMatch(read(dir3, 'server/.env'), /TURN_SECRET/);
});

test('the deploy runs it, and it can\'t fail the deploy', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'deploy-release.sh'), 'utf8');
  assert.match(src, /bash scripts\/turn-setup\.sh \|\| true/);
});
