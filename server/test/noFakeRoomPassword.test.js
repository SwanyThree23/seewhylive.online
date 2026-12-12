'use strict';
// The lock panel used to offer an "Optional password" that was never sent to
// the server, so a host could think a password protected their room. Access to
// a locked room is the invite link (lib/roomInvite.js); keep the fake field out.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
test('live room lock panel offers no password that nothing checks', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/LiveRoomPage.jsx'), 'utf8');
  assert.ok(!/Optional password/.test(src));
  assert.ok(!/privatePwd/.test(src));
  assert.match(src, /Copy invite link/);
});
