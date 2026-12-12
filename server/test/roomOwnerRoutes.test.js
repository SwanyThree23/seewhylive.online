'use strict';
// Room settings, announcements, join requests and clip downloads belong to the
// room's host (rooms.host_id), not to anyone whose account role says "host".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
const route = (sig) => { const i = src.indexOf(sig); assert.ok(i > 0, sig); return src.slice(i, src.indexOf('\n});', i)); };

test('each route checks whose room it is', () => {
  for (const sig of ["app.put('/api/room-settings/:roomId'", "app.post('/api/community'", "app.patch('/api/rooms/:roomId/join-requests/:requestId'"]) {
    const r = route(sig);
    assert.match(r, /_callerHostsRoom\(req, roomId\)/, sig);
    assert.doesNotMatch(r, /req\.user\.role !== 'host'/, sig + ': no account-role gate');
  }
  const clip = route("app.get('/api/clips/download/:clipId'");
  assert.match(clip, /FROM clip_renders WHERE clip_id = \?/);
  assert.match(clip, /_callerHostsRoom\(req, _clipRow\.room_id\)/);
  assert.doesNotMatch(clip, /req\.user\.role !== 'host'/);
});

test('the helper: the room host, or a site operator', () => {
  const i = src.indexOf('function _callerHostsRoom(req, roomId) {');
  const body = src.slice(i, src.indexOf('\n}\n', i));
  assert.match(body, /requireAuth\.isSiteOperator\(req\)/);
  assert.match(body, /SELECT host_id FROM rooms WHERE room_id = \?/);
  assert.match(body, /r\.host_id === uid/);
});

test('clip renders record who made them', () => {
  assert.match(src, /CREATE TABLE IF NOT EXISTS clip_renders/);
  assert.match(src, /INSERT OR IGNORE INTO clip_renders \(clip_id, room_id, user_id, created_at\)/);
});
