'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const cp = require('../lib/chatPhotos');

const JPEG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46]), Buffer.alloc(100, 1)]);
const rig = () => { let t = 1e12; const c = cp.create({ db: new Database(':memory:'), now: () => t }); return { c, tick: (ms) => { t += ms; } }; };
const nobody = () => false;

test('a waiting photo is seen only by its sender and the room\'s hosts', () => {
  const { c } = rig();
  const r = c.submit('room1', 'viewer', 'Sam', JPEG);
  assert.ok(r.ok); assert.match(r.photo.id, /^[a-f0-9]{32}$/); assert.strictEqual(r.photo.status, 'pending');
  assert.strictEqual(c.read(r.photo.id, null, nobody), null, 'signed out: nothing');
  assert.strictEqual(c.read(r.photo.id, 'stranger', nobody), null, 'another viewer: nothing');
  assert.ok(c.read(r.photo.id, 'viewer', nobody), 'the sender sees their own');
  assert.ok(c.read(r.photo.id, 'host', (room) => room === 'room1'), 'the room\'s host sees it');
  assert.strictEqual(c.read(r.photo.id, 'otherhost', (room) => room === 'room2'), null, 'another room\'s host: nothing');
});

test('approving shows it to everyone; turning it down deletes it', () => {
  const { c } = rig();
  const a = c.submit('room1', 'v1', 'Sam', JPEG).photo;
  const b = c.submit('room1', 'v2', 'Ana', JPEG).photo;
  assert.deepStrictEqual(c.queue('room1').map((p) => p.id), [a.id, b.id]);
  assert.strictEqual(c.decide('room1', a.id, true, 'host').photo.status, 'approved');
  assert.ok(c.read(a.id, null, nobody), 'shown: anyone with the link');
  assert.strictEqual(c.decide('room1', b.id, false, 'host').photo.status, 'declined');
  assert.strictEqual(c.get(b.id), undefined, 'declined photo is gone');
  assert.strictEqual(c.read(b.id, 'v2', nobody), null);
  assert.deepStrictEqual(c.queue('room1'), []);
});

test('a host can only decide photos in their own room, and only once', () => {
  const { c } = rig();
  const p = c.submit('room1', 'v1', 'Sam', JPEG).photo;
  assert.strictEqual(c.decide('room2', p.id, true, 'otherhost').error, 'not_found');
  assert.strictEqual(c.read(p.id, null, nobody), null, 'still hidden');
  assert.ok(c.decide('room1', p.id, true, 'host').ok);
  assert.strictEqual(c.decide('room1', p.id, false, 'host').error, 'already');
  assert.strictEqual(c.decide('room1', '../../x', true, 'host').error, 'not_found');
});

test('limits: real photos only, 2 MB, 3 waiting per person', () => {
  const { c } = rig();
  assert.strictEqual(c.submit('r', 'v', 'S', Buffer.from('<svg onload=alert(1)>')).ok, false);
  assert.strictEqual(c.submit('r', 'v', 'S', Buffer.concat([JPEG, Buffer.alloc(cp.MAX_BYTES)])).ok, false);
  for (let i = 0; i < cp.PENDING_PER_USER; i++) assert.ok(c.submit('r', 'v', 'S', JPEG).ok);
  assert.match(c.submit('r', 'v', 'S', JPEG).error, /waiting/);
  assert.ok(c.submit('r', 'other', 'O', JPEG).ok, 'someone else can still send');
});

test('old photos are swept after 7 days; account delete removes a person\'s photos', () => {
  const { c, tick } = rig();
  const old = c.submit('r', 'v', 'S', JPEG).photo; c.decide('r', old.id, true, 'h');
  tick(cp.KEEP_MS + 1);
  const fresh = c.submit('r', 'v2', 'T', JPEG).photo;
  assert.strictEqual(c.sweep(), 1);
  assert.strictEqual(c.get(old.id), undefined); assert.ok(c.get(fresh.id));
  c.purgeUser('v2'); assert.strictEqual(c.get(fresh.id), undefined);
});
