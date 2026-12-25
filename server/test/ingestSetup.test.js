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

// A stand-in systemctl: records calls; MediaMTX starts "stopped" (after a reboot).
function fakeSystemd(dir, opts) {
  var bin = path.join(dir, 'bin'); fs.mkdirSync(bin, { recursive: true });
  var state = path.join(dir, 'unit-state');
  fs.writeFileSync(state, 'inactive');
  fs.writeFileSync(path.join(bin, 'systemctl'), '#!/bin/bash\necho "$*" >> ' + JSON.stringify(path.join(dir, 'calls')) + '\n' +
    'case "$1" in\n  cat) ' + (opts && opts.conf ? 'echo "ExecStart=/usr/local/bin/mediamtx ' + opts.conf + '"; ' : '') + 'exit 0;;\n  enable|daemon-reload) exit 0;;\n' +
    '  is-active) [ "$(cat ' + JSON.stringify(state) + ')" = active ]; exit $?;;\n' +
    '  start|restart) ' + (opts && opts.cantStart ? 'exit 1' : 'echo active > ' + JSON.stringify(state) + '; exit 0') + ';;\nesac\nexit 0\n', { mode: 0o755 });
  return bin;
}
function runLive(dir, bin) {
  var env = Object.assign({}, process.env, { SEEWHY_DIR: dir, INGEST_DRY_RUN: '0', MTX_DROPIN_DIR: path.join(dir, 'dropin'), MTX_SETTLE_S: '0', PATH: bin + ':' + process.env.PATH });
  return cp.execFileSync('bash', [SCRIPT], { env: env, encoding: 'utf8' });
}

test('after a reboot an unchanged deploy starts MediaMTX and enables it at boot', { skip: process.getuid && process.getuid() !== 0 ? 'needs root (no sudo stub)' : false }, function() {
  var dir = fresh('PORT=3001\nRTMP_CALLBACK_SECRET=' + 'a'.repeat(48) + '\n');
  var bin = fakeSystemd(dir);
  runLive(dir, bin);                          // first deploy: writes the drop-in, restarts
  assert.strictEqual(status(dir), 'ok');
  fs.writeFileSync(path.join(dir, 'unit-state'), 'inactive'); // the reboot
  fs.writeFileSync(path.join(dir, 'calls'), '');
  var out = runLive(dir, bin);                // unchanged deploy
  var calls = read(dir, 'calls');
  assert.match(calls, /^enable mediamtx$/m);
  assert.match(calls, /^start mediamtx$/m);
  assert.match(out, /was stopped; started it/);
  assert.strictEqual(status(dir), 'ok');
  assert.strictEqual(read(dir, 'unit-state').trim(), 'active');
});

test('a MediaMTX that will not start is reported, not called ok', { skip: process.getuid && process.getuid() !== 0 ? 'needs root (no sudo stub)' : false }, function() {
  var dir = fresh('PORT=3001\nRTMP_CALLBACK_SECRET=' + 'b'.repeat(48) + '\n');
  var bin = fakeSystemd(dir, { cantStart: true });
  runLive(dir, bin);
  assert.strictEqual(status(dir), 'restart-failed');
  runLive(dir, bin);
  assert.strictEqual(status(dir), 'start-failed');
});

test('the config the unit reads is replaced by ours (old kept); put back if MediaMTX will not start', { skip: process.getuid && process.getuid() !== 0 ? 'needs root (no sudo stub)' : false }, function() {
  var ours = fs.readFileSync(path.join(__dirname, '..', '..', 'deploy', 'mediamtx.yml'), 'utf8');
  var dir = fresh('PORT=3001\nRTMP_CALLBACK_SECRET=' + 'c'.repeat(48) + '\n');
  var conf = path.join(dir, 'etc', 'mediamtx.yml');
  fs.mkdirSync(path.dirname(conf)); fs.writeFileSync(conf, 'api:\n  broken: true\n');
  var bin = fakeSystemd(dir, { conf: conf });
  runLive(dir, bin);
  assert.strictEqual(fs.readFileSync(conf, 'utf8'), ours);
  assert.strictEqual(fs.readFileSync(conf + '.bak', 'utf8'), 'api:\n  broken: true\n');
  assert.strictEqual(status(dir), 'ok');
  // A second deploy with nothing changed leaves it alone.
  fs.writeFileSync(path.join(dir, 'calls'), '');
  runLive(dir, bin);
  assert.doesNotMatch(read(dir, 'calls'), /^restart/m);
  // Won't start on ours: the old file goes back.
  var dir2 = fresh('PORT=3001\nRTMP_CALLBACK_SECRET=' + 'd'.repeat(48) + '\n');
  var conf2 = path.join(dir2, 'etc', 'mediamtx.yml');
  fs.mkdirSync(path.dirname(conf2)); fs.writeFileSync(conf2, 'old: config\n');
  runLive(dir2, fakeSystemd(dir2, { conf: conf2, cantStart: true }));
  assert.strictEqual(fs.readFileSync(conf2, 'utf8'), 'old: config\n');
  assert.strictEqual(status(dir2), 'restart-failed');
});
