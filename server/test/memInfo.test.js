'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const mem = require('../lib/memInfo');

test('health memory counts reclaimable cache as available; app memory is reported too', () => {
  const sample = 'MemTotal:        8130000 kB\nMemFree:          900000 kB\nMemAvailable:    5200000 kB\nBuffers:          100000 kB\nCached:          4000000 kB\n';
  assert.strictEqual(mem.available(sample), 5200000 * 1024);
  assert.strictEqual(mem.available('MemTotal: 1 kB\n'), 0, 'old kernels without MemAvailable fall back');
  assert.strictEqual(mem.available(''), 0);
  if (fs.existsSync('/proc/meminfo')) assert.ok(mem.available() > 0);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /var memFree {3}= _memAvailable\(\) \|\| os\.freemem\(\);/);
  assert.match(idx, /appRssMb: Math\.floor\(appMem\.rss/);
});

test('top memory users: biggest first, same names added together, names only', () => {
  const ps = ' 5000000  80.0 clickhouse\n  120000  2.5 node\n  300000  1.0 postgres\n  300000  1.0 postgres\n      10  0.0 we$ird;name\n';
  const out = mem.topProcesses(ps, 3);
  const lines = out.split('\n');
  assert.strictEqual(lines[0], 'MEMORY    CPU   PROGRAM');
  assert.match(lines[1], /^4883 MB +80% +clickhouse$/);
  assert.match(lines[2], /^586 MB +2% +postgres \(x2\)$/);
  assert.match(lines[3], /node$/);
  assert.strictEqual(lines.length, 4);
  assert.match(mem.topProcesses(ps, 10), /we\?ird\?name/);
  assert.strictEqual(mem.topProcesses(''), 'No programs listed.');
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /topmem: +\{ cmd: 'ps', +args: \['-eo', 'rss=,pcpu=,comm=', '--sort=-rss'\]/);
});
