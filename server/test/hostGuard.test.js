'use strict';
// scripts/host-guard.sh: swap, log rotation, journal cap, disk check (dry run).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');

var SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'host-guard.sh');
function run(env) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-'));
  var root = path.join(dir, 'root');
  var out = cp.execFileSync('bash', [SCRIPT], { env: Object.assign({ PATH: process.env.PATH, SEEWHY_DIR: dir, HOST_GUARD_DRY_RUN: '1', HOST_GUARD_ROOT: root }, env || {}), encoding: 'utf8' });
  return { dir: dir, root: root, out: out, status: fs.readFileSync(path.join(dir, 'logs', 'host-guard.status'), 'utf8').trim() };
}

test('dry run writes the rotation, journal and swappiness files and reports dry-run', function() {
  var r = run({ HOST_GUARD_SWAP_MB: '1' });
  assert.strictEqual(r.status, 'dry-run');
  var lr = fs.readFileSync(path.join(r.root, 'etc/logrotate.d/seewhy'), 'utf8');
  assert.match(lr, /managed by seewhy/);
  assert.match(lr, /\/var\/log\/seewhy\/\*\.log .*\/logs\/\*\.log \{/);
  assert.match(lr, /maxsize 100M/);
  assert.match(lr, /rotate 7/);
  assert.match(lr, /copytruncate/);
  assert.match(fs.readFileSync(path.join(r.root, 'etc/systemd/journald.conf.d/seewhy.conf'), 'utf8'), /\[Journal\]\nSystemMaxUse=500M/);
  assert.match(fs.readFileSync(path.join(r.root, 'etc/sysctl.d/90-seewhy.conf'), 'utf8'), /vm\.swappiness=10/);
  assert.match(r.out, /would add a 1 MB \/swapfile/);
});

test('second run changes nothing; existing swap is left alone', function() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-'));
  var env = { PATH: process.env.PATH, SEEWHY_DIR: dir, HOST_GUARD_DRY_RUN: '1', HOST_GUARD_ROOT: path.join(dir, 'root'), HOST_GUARD_FAKE_SWAP: '/dev/sda2 partition 2G' };
  cp.execFileSync('bash', [SCRIPT], { env: env });
  var f = path.join(dir, 'root/etc/systemd/journald.conf.d/seewhy.conf');
  var t0 = fs.statSync(f).mtimeMs;
  var out = cp.execFileSync('bash', [SCRIPT], { env: env, encoding: 'utf8' });
  assert.strictEqual(fs.statSync(f).mtimeMs, t0, 'unchanged file not rewritten');
  assert.match(out, /swap already on/);
  assert.doesNotMatch(out, /journal capped/, 'journald not restarted when nothing changed');
});

test('not enough disk for a swapfile: reports swap-failed, adds nothing', function() {
  var r = run({ HOST_GUARD_SWAP_MB: '999999999' });
  assert.strictEqual(r.status, 'swap-failed');
  assert.match(r.out, /not adding one/);
});

test('a dry run without a scratch root never writes the real /etc', function() {
  var src = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(src, /if \[ "\$DRY" = 1 \] && \[ -z "\$ROOT" \]; then ROOT="\$DIR\/\.host-guard-dry"; fi/);
});

test('deploy runs it and health reports it', function() {
  var dep = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'deploy-release.sh'), 'utf8');
  assert.match(dep, /bash scripts\/host-guard\.sh \|\| true/);
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /hostGuard: \(function\(\)/);
  assert.match(idx, /\^\(ok\|low-disk\|not-root\|swap-failed\|dry-run\)\$/);
  assert.match(idx, /diskFreePct:/);
});
