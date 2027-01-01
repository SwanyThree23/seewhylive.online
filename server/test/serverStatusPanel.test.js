'use strict';
// The admin Server status panel (frontend InsForgeTab.jsx): admin-only in the
// menu, and every value comes from /api/health, with no made-up numbers.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const FE = path.join(__dirname, '..', '..', 'frontend', 'src');

test('server status panel is admin-only and shows no made-up values', () => {
  const nav = fs.readFileSync(path.join(FE, 'design', 'navGroups.js'), 'utf8');
  const rows = nav.split('\n').filter((l) => /id: 'forge'/.test(l));
  assert.strictEqual(rows.length, 1);
  assert.match(rows[0], /roles: \['admin'\]/);
  const tab = fs.readFileSync(path.join(FE, 'components', 'InsForgeTab.jsx'), 'utf8');
  ['6420 kbps', '99.9%', 'sonnet-4', 'valid ~79d', 'seewhylive-backend', '2.24.194.112'].forEach((s) => assert.ok(!tab.includes(s), 'still shows ' + s));
  assert.match(tab, /setServices\(servicesFromHealth\(data\)\)/);
  assert.match(tab, /status: 'unknown'/);
  assert.match(tab, /id: 'topmem'/);
});
