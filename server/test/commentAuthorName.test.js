'use strict';
// Stream comments are signed with the poster's own account username; a name
// sent by the client is ignored (anyone could post as the host).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
test('POST /streams/:id/comments takes the name from the account, not the body', () => {
  const src = fs.readFileSync(path.join(__dirname, '../routes.js'), 'utf8');
  const i = src.indexOf("router.post('/streams/:id/comments'");
  const body = src.slice(i, src.indexOf('router.get(', i));
  assert.doesNotMatch(body, /req\.body\.username/);
  assert.match(body, /SELECT username FROM users WHERE id = \$1 AND tenant_id = \$2/);
});
