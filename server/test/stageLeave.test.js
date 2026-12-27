'use strict';
const test = require('node:test');
const assert = require('node:assert');
const sl = require('../lib/stageLeave');

test('leave-stage closes only this device\'s producers and reports which to drop', () => {
  const closed = [];
  const sock = { data: { ownedProducerIds: ['v1', 'a1', 'prog', 'stg'] } };
  const info = { v1: { kind: 'video' }, a1: { kind: 'audio' }, prog: { appData: { source: 'program' } }, stg: { stage: true } };
  const out = sl.closeOwnProducers(sock, { info: (p) => info[p], close: (p) => closed.push(p), isStage: (i) => !!i.stage });
  assert.deepStrictEqual(closed, ['v1', 'a1', 'prog', 'stg'], 'every producer of this socket is closed');
  assert.deepStrictEqual(out, ['v1', 'a1'], 'program and audio-stage producers are not announced here');
  assert.strictEqual(sock.data.ownedProducerIds, null);
  assert.deepStrictEqual(sl.closeOwnProducers({ data: {} }, { info: () => null, close: () => {}, isStage: () => false }), []);
});

test('leave-stage moves this device to the audience; another device of the same person stays on', () => {
  const room = { guests: new Map([['s1', { guestId: 'u1' }], ['s2', { guestId: 'u1' }], ['s3', { guestId: 'u2' }]]), viewers: new Set() };
  const s1 = { id: 's1', data: { role: 'guest' } };
  assert.strictEqual(sl.moveToViewers(room, s1), true, 'u1 is still on stage from s2');
  assert.ok(!room.guests.has('s1')); assert.ok(room.viewers.has('s1')); assert.strictEqual(s1.data.role, 'viewer');
  const s2 = { id: 's2', data: { role: 'guest' } };
  assert.strictEqual(sl.moveToViewers(room, s2), false, 'last device of u1');
  assert.ok(room.guests.has('s3'), 'other people untouched');
});
