'use strict';
// PM2 crash-loop watch: keeps only name/status/restarts/memory/CPU (never the
// app's settings, which hold secrets), spots crash loops and a swollen manager.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const pw = require('../lib/pm2Watch');

const SECRETISH = 'not-a-real-value-for-tests';
const jl = (apps) => JSON.stringify(apps.map((a) => ({ name: a[0], pm2_env: { status: a[1], restart_time: a[2], SOME_PASSWORD: SECRETISH, env: { DB_URL: SECRETISH } }, monit: { memory: a[3] * 1048576, cpu: a[4] } })));

test('summary keeps only safe fields; settings never come out', () => {
  const apps = pw.summarize(jl([['seewhy-server', 'online', 2, 120, 3], ['tsmooth-server', 'stopped', 4229, 0, 0]]));
  assert.deepStrictEqual(apps, [
    { name: 'seewhy-server', status: 'online', restarts: 2, memMb: 120, cpu: 3 },
    { name: 'tsmooth-server', status: 'stopped', restarts: 4229, memMb: 0, cpu: 0 },
  ]);
  const text = pw.formatList(jl([['seewhy-server', 'online', 2, 120, 3]]));
  assert.ok(!text.includes(SECRETISH) && !JSON.stringify(apps).includes(SECRETISH));
  assert.match(text, /seewhy-server  online  ·  2 restarts  ·  120 MB  ·  3% CPU/);
  assert.strictEqual(pw.summarize('not json'), null);
  assert.strictEqual(pw.formatList('oops'), 'Could not read the PM2 app list.');
});

test('crash loop: more than 20 restarts between checks, or errored', () => {
  const a = pw.summarize(jl([['a', 'online', 10, 1, 0], ['b', 'online', 454, 1, 0], ['c', 'online', 0, 1, 0]]));
  const b = pw.summarize(jl([['a', 'online', 12, 1, 0], ['b', 'online', 3174, 1, 0], ['c', 'errored', 0, 0, 0], ['new', 'online', 99, 1, 0]]));
  assert.deepStrictEqual(pw.looping(a, b), ['b', 'c']);
});

test('PM2 manager memory from ps, and health + panel wiring', () => {
  const ps = ' 6350208 PM2 v7.1.4: God Daemon (/root/.pm2)\n  66860 PM2 v7.1.4: God Daemon (/home/x/.pm2)\n 143384 node /opt/seewhy/server/index.js\n';
  assert.strictEqual(pw.daemonMb(ps), Math.round((6350208 + 66860) / 1024));
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /pm2Looping: \(_checkPm2\(\)/);
  assert.match(idx, /pm2apps: +\{ cmd: 'pm2', +args: \['jlist'\], maxBuffer: [^}]*format: require\('\.\/lib\/pm2Watch'\)\.formatList \}/);
  assert.match(idx, /out = null; \/\/ full settings \(secrets\) dropped here/);
  const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'InsForgeTab.jsx'), 'utf8');
  assert.match(panel, /id: 'pm2', name: 'Apps on this server \(PM2\)'/);
  assert.match(panel, /id: 'pm2apps'/);
});
