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
