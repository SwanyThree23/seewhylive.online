'use strict';
// The one-time .env writer is gone: with the deploy token it could add any
// variable (a newline in the value) and restart the server.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('no HTTP route writes .env', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.doesNotMatch(src, /set-env-var/);
  assert.doesNotMatch(src, /writeFileSync\([^)]*envFile/);
});

test('HLS cleanup does not shell out', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.doesNotMatch(src, /exec\(\s*'rm -rf/);
});
