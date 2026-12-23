'use strict';

// Runs the real scripts/deploy-release.sh against a throwaway git repo.
// Fake pm2 "starts" whatever commit is checked out; fake curl answers
// /api/health with that commit, unless the commit is marked BROKEN (then it
// never comes up, like a crash loop).

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'deploy-release.sh');
const haveTools = ['git', 'flock', 'bash'].every((t) => spawnSync('which', [t]).status === 0);

function sh(cwd, cmd) { return execFileSync('bash', ['-c', cmd], { cwd, encoding: 'utf8' }).trim(); }

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-'));
  const origin = path.join(root, 'origin.git');
  const work = path.join(root, 'work');
  const dir = path.join(root, 'seewhy');
  const bin = path.join(root, 'bin');
  const live = path.join(root, 'live-commit');
  fs.mkdirSync(bin);
  sh(root, `git init -q --bare -b main ${origin} && git clone -q ${origin} ${work} 2>/dev/null`);
  const commit = (msg) => sh(work, `git -c user.email=t@t -c user.name=t commit -q --allow-empty -m "${msg}" && git push -q origin HEAD:main && git rev-parse HEAD`);
  const c1 = commit('v1');
  sh(root, `git clone -q ${origin} ${dir}`);
  fs.writeFileSync(path.join(bin, 'pm2'), `#!/usr/bin/env bash
[ "$1" = reload ] || exit 0
cd "${dir}"
if git log -1 --format=%s | grep -q BROKEN; then echo none > "${live}"; else git rev-parse HEAD > "${live}"; fi
`);
  fs.writeFileSync(path.join(bin, 'curl'), `#!/usr/bin/env bash
c=$(cat "${live}" 2>/dev/null); [ "$c" = none ] || [ -z "$c" ] && exit 7
printf '{"status":"ok","commit":"%s"}' "$c"
`);
  fs.chmodSync(path.join(bin, 'pm2'), 0o755);
  fs.chmodSync(path.join(bin, 'curl'), 0o755);
  fs.writeFileSync(live, c1);
  const run = (ref) => spawnSync('bash', [SCRIPT].concat(ref ? [ref] : []), {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { PATH: bin + ':' + process.env.PATH, SEEWHY_DIR: dir, SKIP_INSTALL: '1', WAIT_SECS: '6', HEALTH_URL: 'http://x/api/health' }),
  });
  const head = () => sh(dir, 'git rev-parse HEAD');
  const lastGood = () => { try { return fs.readFileSync(path.join(dir, '.deploy-last-good'), 'utf8').trim(); } catch (e) { return ''; } };
  return { commit, run, head, lastGood, c1, root, work, origin, dir };
}

test('deploys the latest main and records it as the last good version', { skip: !haveTools }, () => {
  const t = setup();
  const c2 = t.commit('v2');
  const r = t.run();
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.strictEqual(t.head(), c2);
  assert.strictEqual(t.lastGood(), c2);
  assert.match(r.stdout, /ok: .* is live/);
});

test('a version that never comes up healthy is rolled back by itself', { skip: !haveTools }, () => {
  const t = setup();
  const c2 = t.commit('v2');
  assert.strictEqual(t.run().status, 0);
  t.commit('v3 BROKEN');
  const r = t.run();
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /did not come up healthy; rolling back/);
  assert.match(r.stdout, /rolled back: .* is live again/);
  assert.strictEqual(t.head(), c2, 'back on the last good commit');
  assert.strictEqual(t.lastGood(), c2);
});

test('rollback to an earlier commit of main, and nothing that is off main', { skip: !haveTools }, () => {
  const t = setup();
  t.commit('v2');
  assert.strictEqual(t.run().status, 0);
  const r = t.run(t.c1.slice(0, 12));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.strictEqual(t.head(), t.c1);
  // A commit that exists but was never merged to main is refused.
  const side = sh(t.work, 'git checkout -q -b side && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m side && git push -q origin side && git rev-parse HEAD');
  let bad = t.run(side);
  assert.strictEqual(bad.status, 5);
  assert.match(bad.stdout, /unknown commit/);
  sh(t.dir, 'git fetch -q origin side');   // known locally, still not on main
  bad = t.run(side);
  assert.strictEqual(bad.status, 5);
  assert.match(bad.stdout, /refused: .* is not on main/);
  assert.strictEqual(t.head(), t.c1, 'nothing changed');
  assert.strictEqual(t.run('not;a-commit').status, 5);
});
