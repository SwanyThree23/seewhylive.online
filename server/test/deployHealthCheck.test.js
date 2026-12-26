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
  const sh = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci-deploy.sh'), 'utf8');
  assert.match(wf, /name: Deploy and check production is up on this commit/);
  assert.match(wf, /bash scripts\/ci-deploy\.sh/);
  // Never reached the server from this runner: a fresh runner tries again.
  assert.match(wf, /deploy-retry:[\s\S]*needs\.deploy\.outputs\.unreached == '1'/);
  // The token goes through env, never on a command line in the log.
  assert.match(wf, /DEPLOY_TOKEN: \$\{\{ secrets\./);
  assert.match(sh, /api\.seewhylive\.online\/api\/health/);
  assert.match(sh, /::error::Production did not come up/);
  assert.match(sh, /exit 1/);
  assert.match(sh, /exit 2/);
  assert.doesNotMatch(sh, /\|\| echo "000"\)/, 'curl already prints 000; appending another gave "000000"');
});
