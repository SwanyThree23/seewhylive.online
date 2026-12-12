'use strict';
// The studio's Guardian tab: the banned list is the host's saved list, UNBAN
// lifts it through the socket, and it offers no platform-only shadow ban.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const g = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/GuardianTab.jsx'), 'utf8');

test('loads the saved ban list', () => { assert.match(g, /fetch\('\/api\/moderation\/bans'/); });
test('unban goes through unban-user with an ack', () => {
  assert.match(g, /socket\.emit\('unban-user', \{ roomId: roomId, userId: u\.userId, username: u\.username \}, function\(r\)/);
});
test('the in-room unban notice removes the entry by name', () => {
  assert.match(g, /String\(u\.username \|\| ''\)\.toLowerCase\(\) !== _un/);
});
test('no shadow ban or dead subscriber-only REST call', () => {
  assert.doesNotMatch(g, /shadow-ban|SHADOW BAN/);
  assert.doesNotMatch(g, /\/api\/moderation\/subscriber-only/);
});
