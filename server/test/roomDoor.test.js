'use strict';
// Locked room door: knocks, the guest list and tile names.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const roomDoor = require('../lib/roomDoor');

test('knocks: wait in line, answered once, rate limited, expire', () => {
  let t = 1000000;
  const d = roomDoor.create({ now: () => t });
  assert.ok(d.knock('r', 'u1', 'Ana <b>').ok);
  assert.match(d.knock('r', 'u1', 'Ana').error, /just knocked/);
  t += 1000; assert.ok(d.knock('r', 'u2', 'Ben').ok);
  assert.ok(d.knock('r', 'u3', '   ').error, 'needs a name');
  assert.ok(d.knock('r', null, 'X').error, 'needs a person');
  const w = d.waiting('r');
  assert.deepStrictEqual(w.map((k) => k.name), ['Ana b', 'Ben'], 'oldest first, markup stripped');
  assert.strictEqual(d.waiting('other').length, 0, 'per room');
  assert.strictEqual(d.answer('r', 'u1').name, 'Ana b');
  assert.strictEqual(d.answer('r', 'u1'), null, 'answered once');
  t += 11 * 60 * 1000;
  assert.strictEqual(d.waiting('r').length, 0, 'old knocks expire');
  assert.ok(d.knock('r', 'u1', 'Ana').ok, 'may knock again later');
});

test('knocks: a full line refuses newcomers', () => {
  const d = roomDoor.create();
  for (let i = 0; i < 30; i++) assert.ok(d.knock('r', 'u' + i, 'P' + i).ok);
  assert.match(d.knock('r', 'late', 'Late').error, /Lots of people/);
});

test('guest list and tile labels', () => {
  const d = roomDoor.create();
  assert.ok(d.addGuest('r', 'g1', 'maya').ok);
  assert.strictEqual(d.isGuest('r', 'g1'), true);
  assert.strictEqual(d.isGuest('r', 'g2'), false);
  assert.strictEqual(d.isGuest('other', 'g1'), false);
  assert.deepStrictEqual(d.guestList('r'), [{ userId: 'g1', handle: 'maya' }]);
  assert.strictEqual(d.removeGuest('r', 'g1'), true);
  assert.strictEqual(d.isGuest('r', 'g1'), false);

  assert.deepStrictEqual(d.setLabel('r', 'g1', '  Economist,\n LSE  '), { g1: 'Economist, LSE' });
  assert.strictEqual(d.setLabel('r', 'g2', 'x'.repeat(80)).g2.length, 40);
  assert.deepStrictEqual(Object.keys(d.setLabel('r', 'g1', '')), ['g2'], 'empty removes');

  d.knock('r', 'k', 'K'); d.addGuest('r', 'g3', 'z');
  d.unlock('r');
  assert.strictEqual(d.waiting('r').length, 0);
  assert.strictEqual(d.guestList('r').length, 0);
  assert.ok(d.labels('r').g2, 'labels survive unlocking');
  d.forget('r');
  assert.deepStrictEqual(d.labels('r'), {});
});

test('server wiring: crew only, knock only where refused, cleaned up with the room', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /!roomInvite\.mayEnter\(roomId, guestId, data\.invite\) && !roomDoor\.isGuest\(roomId, guestId\)/);
  assert.match(src, /socket\.data\.knockRoom = roomId;/);
  const knock = src.slice(src.indexOf("socket.on('room-knock',"), src.indexOf("socket.on('room-knock-answer',"));
  assert.match(knock, /var roomId = socket\.data\.knockRoom/, 'a socket knocks only on the room that refused it');
  for (const ev of ['room-knock-answer', 'room-guest-add', 'room-guest-remove', 'room-door-get', 'tile-label']) {
    const i = src.indexOf("socket.on('" + ev + "',");
    assert.ok(i > 0, ev);
    assert.match(src.slice(i, i + 400), /socket\.data\.role !== 'host' && socket\.data\.role !== 'cohost'/, ev + ' is crew only');
  }
  assert.match(src, /roomDoor\.forget\(roomId\);/);
  // The guest list never sends knockers' socket ids to anyone.
  assert.doesNotMatch(src.slice(src.indexOf('function _doorState'), src.indexOf('function _sendDoor')), /_knockSockets/);
  // Opening the room tells everyone at the door, knocked or not.
  const unlock = src.slice(src.indexOf("socket.on('room-private',"), src.indexOf("socket.on('room-knock',"));
  assert.match(unlock, /_ds\.data\.knockRoom === roomId && _ds\.data\.roomId !== roomId/);
});
