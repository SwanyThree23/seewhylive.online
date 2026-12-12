'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../src/lib/agencyBoard.js')).href);

test('sparkPath: scales to the box, needs two points', async () => {
  const { sparkPath } = await load();
  assert.strictEqual(sparkPath([], 100, 20), '');
  assert.strictEqual(sparkPath([5], 100, 20), '');
  const d = sparkPath([0, 10], 100, 20);
  assert.strictEqual(d, 'M0.0 18.0 L100.0 2.0');
  assert.strictEqual(sparkPath([0, 0], 10, 10), 'M0.0 8.0 L10.0 8.0', 'all zero stays on the floor');
});

test('labels', async () => {
  const { watchingLabel, lastLiveLabel, accessMessage } = await load();
  assert.strictEqual(watchingLabel(0), 'No one watching yet');
  assert.strictEqual(watchingLabel(1234), '1,234 watching');
  const now = Date.UTC(2026, 11, 12);
  assert.strictEqual(lastLiveLabel(null, now), 'No broadcasts in 30 days');
  assert.strictEqual(lastLiveLabel(now - 3600e3, now), 'Live today');
  assert.strictEqual(lastLiveLabel(now - 86400e3, now), 'Live yesterday');
  assert.strictEqual(lastLiveLabel(now - 5 * 86400e3, now), 'Live 5d ago');
  assert.match(accessMessage(403), /owner or admins/);
  assert.strictEqual(accessMessage(200), '');
});
