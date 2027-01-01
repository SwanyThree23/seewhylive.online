'use strict';
// Normal creators sign in with account role 'viewer' (email code) or 'standard'
// (password). 'host' is a ROOM role, never an account role, so creator actions
// on their own things must not require it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { isAccount } = require('../middleware/auth');

test('isAccount: real signed-in accounts yes; guest links and anon no', () => {
  assert.strictEqual(isAccount({ user: { id: 'u1', role: 'viewer' } }), true);
  assert.strictEqual(isAccount({ user: { id: 'u1', role: 'standard' } }), true);
  assert.strictEqual(isAccount({ user: { userId: 'u1', role: 'owner' } }), true);
  assert.strictEqual(isAccount({ user: { id: 'inv-1', role: 'guest' } }), false);
  assert.strictEqual(isAccount({ user: { id: 'anon', role: 'viewer' } }), false);
  assert.strictEqual(isAccount({}), false);
});

test('email sign-in gives normal accounts the viewer role (so gates must not need host)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'emailLogin.js'), 'utf8');
  assert.match(src, /t === 'standard' \? 'viewer' : t/);
});

test('creator routes no longer require an account role of host', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const rts = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  const gate = (src, route) => {
    const i = src.indexOf(route); assert.ok(i > 0, route);
    const body = src.slice(i, i + 600);
    assert.ok(body.includes('!_isAccount(req)'), route + ' uses isAccount');
    assert.ok(!/req\.user\.role !== 'host'/.test(body), route + ' has no host role gate');
  };
  ["app.post('/api/schedule'", "app.delete('/api/schedule/:id'", "app.put('/api/schedule/:id'", "app.get('/api/schedule/:id/rsvps'", "app.get('/api/clips/:roomId'"].forEach((r) => gate(idx, r));
  ["router.get('/aura/usage'", "router.post('/aura/mode'", "router.post('/aura/trigger'", "router.patch('/streams/:id'", "router.post('/stream-sync'",
    "router.post('/subscriptions/tiers'", "router.patch('/subscriptions/tiers/:id'", "router.delete('/subscriptions/tiers/:id'", "router.post('/loyalty/rewards'", "router.get('/moderation/logs'"].forEach((r) => gate(rts, r));
  // Ownership is still checked where the route takes someone else's id.
  assert.match(idx, /roomRow\.host_id !== req\.user\.id/);
  assert.match(idx, /ev\.creator_id !== req\.user\.id/);
  assert.match(idx, /DELETE FROM schedules WHERE id = \? AND creator_id = \?/);
});
