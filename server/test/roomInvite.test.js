'use strict';
// Locked rooms: invite key for new people, earlier members keep their way in.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const roomInvite = require('../lib/roomInvite');

test('invite keys and admitted members', () => {
  const inv = roomInvite.create();
  inv.admit('r', 'early');
  const k = inv.lock('r');
  assert.match(k, /^[A-Za-z0-9_-]{16}$/);
  assert.strictEqual(inv.mayEnter('r', 'early', ''), true, 'was already in the room');
  assert.strictEqual(inv.mayEnter('r', 'new', ''), false);
  assert.strictEqual(inv.mayEnter('r', 'new', 'x'.repeat(16)), false);
  assert.strictEqual(inv.mayEnter('r', 'new', k), true);
  assert.strictEqual(inv.mayEnter('other', 'new', k), false, 'keys are per room');
  const k2 = inv.lock('r');
  assert.notStrictEqual(k2, k);
  assert.strictEqual(inv.mayEnter('r', 'fresh', k), false, 're-locking retires the old link');
  inv.forget('r');
  assert.strictEqual(inv.mayEnter('r', 'early', ''), false, 'room ended');
});

test('join-room enforces it before joining the socket room', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const gate = src.indexOf('!roomInvite.mayEnter(roomId, guestId, data.invite)');
  assert.ok(gate > 0);
  assert.ok(gate < src.indexOf('    socket.join(roomId);\n'), 'before socket.join');
  assert.match(src, /roomPrivateMap\.has\(roomId\) && role !== 'host' && role !== 'cohost' && !_operator && _acctRole !== 'guest' &&/);
  assert.match(src, /roomInvite\.forget\(roomId\);/);
});

test('frontend invite link helpers', async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'roomInvite.js')).href);
  assert.strictEqual(m.inviteLink('abcDEF123_-xyzzz', 'https://seewhylive.online'), 'https://seewhylive.online/?invite=abcDEF123_-xyzzz');
  assert.strictEqual(m.inviteLink('bad key!', 'https://x'), '');
  assert.strictEqual(m.inviteFromUrl('?invite=abcDEF123_-xyzzz&x=1'), 'abcDEF123_-xyzzz');
  assert.strictEqual(m.inviteFromUrl('?invite=<script>'), '');
});
