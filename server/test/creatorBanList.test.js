'use strict';
// Bans: a host's ban is saved to their list (creator_bans), which join-room
// checks, and unbanning must lift it there, not only announce it in the room.
// Creators mostly have the 'standard' account role, so the REST ban list is
// open to any signed-in account (it only ever edits the caller's own list).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const idx = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
const routes = fs.readFileSync(path.join(__dirname, '../routes.js'), 'utf8');
const handler = (src, ev) => { const i = src.indexOf("socket.on('" + ev + "'"); return src.slice(i, src.indexOf('socket.on(', i + 10)); };

test('unban-user lifts the saved ban', () => {
  const h = handler(idx, 'unban-user');
  assert.match(h, /moderation\.unbanUser\(/);
  assert.match(h, /done\(\{ ok: true/);
});

test('ban-user answers whether the ban was saved', () => {
  const h = handler(idx, 'ban-user');
  assert.match(h, /moderation\.banUser\(/);
  assert.match(h, /done\(\{ ok: true, userId: bannedId, saved: _banSaved \}\)/);
});

test('REST ban and unban are open to creator accounts, and refuse self-bans', () => {
  for (const r of ["router.post('/moderation/ban'", "router.delete('/moderation/ban/:userId'"]) {
    const i = routes.indexOf(r);
    assert.ok(i > 0, r);
    assert.doesNotMatch(routes.slice(i, i + 400), /req\.user\.role !== 'host'/);
  }
  assert.match(routes, /You cannot ban yourself/);
});

test('the studio ban uses the socket ack, not the REST route', () => {
  const g = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/GuardianTab.jsx'), 'utf8');
  assert.doesNotMatch(g, /fetch\('\/api\/moderation\/ban'/);
  assert.match(g, /socket\.emit\('ban-user', \{[^}]*\}, function\(r\)/);
});
