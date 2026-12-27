'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('RTMP tab: the WHEP watch link points at a real room for every host', async () => {
  const { whepRoom } = await import('../../src/lib/whepRoom.js');
  assert.strictEqual(whepRoom('room-123', { room_id: 'own-room' }), 'room-123', 'live room wins');
  assert.strictEqual(whepRoom(null, { room_id: 'own-room' }), 'own-room', 'not live: the host\'s own room');
  assert.strictEqual(whepRoom('main', { room_id: 'own-room' }), 'own-room', '"main" is not a room');
  assert.strictEqual(whepRoom('', { watch_path: '/embed/abc_DEF-9' }), 'abc_DEF-9', 'older servers: from the watch path');
  assert.strictEqual(whepRoom('', { watch_path: '/embed/../x' }), '');
  assert.strictEqual(whepRoom(null, null), '', 'nothing known yet: no link');
});

test('ingest credentials name the room the key publishes into', () => {
  const lib = require('../lib/personalIngest');
  assert.match(require('fs').readFileSync(require.resolve('../lib/personalIngest'), 'utf8'), /room_id: room,/);
  assert.ok(lib.create);
});
