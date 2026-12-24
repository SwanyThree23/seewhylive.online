'use strict';
// scripts/ingest-setup.sh in dry-run mode (no systemctl): MediaMTX gets the
// callback secret the server checks, without the secret ever being printed.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');

var SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ingest-setup.sh');

function fresh(envText) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingest-'));
  fs.mkdirSync(path.join(dir, 'server'));
  if (envText != null) fs.writeFileSync(path.join(dir, 'server', '.env'), envText);
  return dir;
}
function run(dir) {
  var env = Object.assign({}, process.env, { SEEWHY_DIR: dir, INGEST_DRY_RUN: '1', MTX_DROPIN_DIR: path.join(dir, 'dropin') });
  return cp.execFileSync('bash', [SCRIPT], { env: env, encoding: 'utf8' });
}
var read = function(dir, f) { return fs.readFileSync(path.join(dir, f), 'utf8'); };
var status = function(dir) { return read(dir, 'logs/ingest-setup.status').trim(); };

test('makes a secret, gives MediaMTX the authorize URL with it, never prints it', function() {
  var dir = fresh('PORT=3001\n');
  var out = run(dir);
  var m = /^RTMP_CALLBACK_SECRET=([0-9a-f]{48})$/m.exec(read(dir, 'server/.env'));
  assert.ok(m, 'secret written to .env');
  assert.strictEqual(out.indexOf(m[1]), -1, 'secret not in output');
  assert.strictEqual(fs.statSync(path.join(dir, 'server/.env')).mode & 0o077, 0, '.env is private');
  var d = read(dir, 'dropin/seewhy-ingest.conf');
  assert.match(d, /^\[Service\]$/m);
  assert.ok(d.indexOf('Environment="MTX_AUTHHTTPADDRESS=http://127.0.0.1:3001/api/rtmp/authorize?secret=' + m[1] + '"') !== -1);
  assert.ok(d.indexOf('Environment="RTMP_CALLBACK_SECRET=' + m[1] + '"') !== -1);
  assert.strictEqual(fs.statSync(path.join(dir, 'dropin/seewhy-ingest.conf')).mode & 0o077, 0, 'drop-in is private');
  assert.strictEqual(status(dir), 'dry-run');
  assert.ok(fs.existsSync(path.join(dir, 'mediamtx.yml')), 'config copied');
});

test('keeps the existing secret and port; a second run changes nothing', function() {
  var dir = fresh('PORT=4000\nRTMP_CALLBACK_SECRET=abcdef0123456789abcdef01\n');
  run(dir);
  var d = read(dir, 'dropin/seewhy-ingest.conf');
  assert.ok(d.indexOf('127.0.0.1:4000/api/rtmp/authorize?secret=abcdef0123456789abcdef01"') !== -1);
  assert.strictEqual((read(dir, 'server/.env').match(/^RTMP_CALLBACK_SECRET=/mg) || []).length, 1);
  run(dir);
  assert.strictEqual(status(dir), 'ok', 'unchanged drop-in: no restart');
});

test('a changed secret rewrites the drop-in', function() {
  var dir = fresh('RTMP_CALLBACK_SECRET=first0123456789first0123\n');
  run(dir);
  fs.writeFileSync(path.join(dir, 'server', '.env'), 'RTMP_CALLBACK_SECRET=second012345678second012\n');
  run(dir);
  assert.strictEqual(status(dir), 'dry-run');
  assert.match(read(dir, 'dropin/seewhy-ingest.conf'), /secret=second012345678second012"/);
});

test('refuses a secret that would need URL-encoding; no .env is a no-op', function() {
  var dir = fresh('RTMP_CALLBACK_SECRET=a&b=c\n');
  run(dir);
  assert.strictEqual(status(dir), 'bad-secret');
  assert.ok(!fs.existsSync(path.join(dir, 'dropin')), 'nothing written');
  var none = fresh(null);
  run(none);
  assert.strictEqual(status(none), 'no-env');
});

test('the deploy runs it and /api/health reports it', function() {
  var dep = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'deploy-release.sh'), 'utf8');
  assert.match(dep, /bash scripts\/ingest-setup\.sh \|\| true/);
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /ingestSetup:[\s\S]*?ingest-setup\.status/);
});
