'use strict';
// A paid or subscriber-only room's chat must not turn public when the stream
// ends: its thread and chat history read room_threads.was_private, which has to
// be set as soon as the room is gated (not only for private rooms, and not only
// at end-broadcast).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');

test('_markRoomGated makes was_private sticky in room_threads', () => {
  const fn = src.slice(src.indexOf('function _markRoomGated'), src.indexOf('function _isRoomGated'));
  assert.match(fn, /INSERT INTO room_threads/);
  assert.match(fn, /DO UPDATE SET was_private = 1/);
  assert.match(fn, /everPrivate = true/);
});

for (const ev of ['room-private', 'room-paywall', 'subscriber-only-changed']) {
  test(ev + ' marks the room gated when turned on', () => {
    const i = src.indexOf("socket.on('" + ev + "'");
    assert.ok(i > 0);
    const body = src.slice(i, src.indexOf('socket.on(', i + 10));
    assert.match(body, /_markRoomGated\(/);
  });
}

test('the public thread still refuses rooms that were gated', () => {
  const i = src.indexOf("app.get('/api/rooms/:roomId/thread'");
  assert.match(src.slice(i, i + 800), /was_private\) return res\.status\(404\)/);
});
