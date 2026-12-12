'use strict';
// Message requests: addressed by username, pinned to account ids.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
const route = (sig) => { const i = src.indexOf(sig); assert.ok(i > 0, sig); return src.slice(i, src.indexOf('\n});', i)); };

test('a request stores both account ids', () => {
  assert.match(src, /ALTER TABLE dm_requests ADD COLUMN from_id/);
  assert.match(src, /ALTER TABLE dm_requests ADD COLUMN to_id/);
  assert.match(route("app.post('/api/dm/requests', requireAuth"), /from_id, to_id\) VALUES[^\n]*\n[^\n]*userId, toUserId\)/);
});

test('list, accept and decline match the recipient by account id', () => {
  assert.match(src, /var _DM_REQ_MINE = '\(to_id = \? OR \(to_id IS NULL AND to_user = \?\)\)'/);
  for (const sig of ["app.get('/api/dm/requests'", "app.post('/api/dm/requests/:id/accept'", "app.post('/api/dm/requests/:id/decline'"]) {
    const r = route(sig);
    assert.match(r, /_DM_REQ_MINE/, sig);
    assert.doesNotMatch(r, /to_user = \? AND status/, sig);
  }
});

test('accept opens the thread with the sender account, and respects blocks', () => {
  const r = route("app.post('/api/dm/requests/:id/accept'");
  assert.match(r, /var fromUserId = dmReq\.from_id;/);
  assert.doesNotMatch(r, /: dmReq\.from_user;/, 'never a username as a user id');
  assert.match(r, /FROM user_blocks WHERE/);
  assert.ok(r.indexOf('user_blocks') < r.indexOf('INSERT OR IGNORE INTO dm_threads'), 'block check before the thread');
});

test('recipients are found by their workspace username', () => {
  assert.match(src, /lower\(username\) = lower\(\$1\)/);
  assert.match(src, /AND tenant_id = \$2 AND deleted_at IS NULL/);
  assert.match(route("app.post('/api/dm/requests', requireAuth"), /_dmUserIdByName\(toUser, req\.tenantId\)/);
});

test('saving DM privacy works for someone without a profile row yet', () => {
  assert.match(route("app.post('/api/dm/privacy'"), /INSERT INTO user_profiles \(user_id, dm_privacy, created_at, updated_at\)/);
});
