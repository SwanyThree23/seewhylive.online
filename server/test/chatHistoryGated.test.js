'use strict';
// /api/chat/history: gated rooms' chat is for people who may watch them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('chat history checks the room before reading it', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const i = src.indexOf("app.get('/api/chat/history'");
  assert.ok(i > 0);
  const body = src.slice(i, src.indexOf('\n});', i));
  const gate = body.indexOf('_isRoomGated(roomId) || _chWasPrivate');
  assert.ok(gate > 0, 'gated or ended-private rooms are checked');
  assert.match(body, /!_userMayWatch\(roomId, _chUid\) && !requireAuth\.isSiteOperator\(req\)/);
  assert.match(body, /SELECT was_private FROM room_threads WHERE room_id = \?/);
  assert.ok(gate < body.indexOf('FROM chat_history'), 'before the messages are read');
});
