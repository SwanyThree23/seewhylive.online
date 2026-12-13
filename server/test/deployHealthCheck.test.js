'use strict';
// A deploy is only green when production answers on the new commit, so a
// server that is down or crash-looping can't hide behind a passing run.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('/api/health reports the running commit', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /execFileSync\('git', \['rev-parse', 'HEAD'\]/);
  assert.match(src, /commit: _RUNNING_COMMIT \|\| null,/);
});

test('the deploy workflow fails when production is not on the commit', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'deploy.yml'), 'utf8');
  assert.match(wf, /name: Check production is up on this commit/);
  assert.match(wf, /api\.seewhylive\.online\/api\/health/);
  assert.match(wf, /::error::Production did not come up/);
  assert.match(wf, /exit 1/);
  assert.doesNotMatch(wf, /\|\| echo "000"\)/, 'curl already prints 000; appending another gave "000000"');
});
