'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rs = require('../lib/roomSend');
const ap = require('../lib/autopilot');

test('room links and codes', () => {
  assert.strictEqual(rs.parseTarget('abc_123'), 'abc_123');
  assert.strictEqual(rs.parseTarget(' https://seewhylive.online/?room=Xy-9 '), 'Xy-9');
  assert.strictEqual(rs.parseTarget('https://seewhylive.online/r/room42'), 'room42');
  assert.strictEqual(rs.parseTarget('javascript:alert(1)'), null);
  assert.strictEqual(rs.parseTarget('https://evil.example/?room=a b'), null);
  assert.strictEqual(rs.parseTarget(''), null);
});

test('only public live rooms with a host; not itself; once a minute', () => {
  let t = 0; const sent = [];
  const live = [{ roomId: 'friend', isLive: true, hasHost: true, title: 'Late jam', hostName: 'Kai' }, { roomId: 'idle', isLive: false, hasHost: true }];
  const s = rs.create({ now: () => t, liveRooms: () => live, emit: (from, m) => sent.push([from, m]) });
  assert.match(s.send('mine', 'mine').error, /this room/);
  assert.match(s.send('mine', 'idle').error, /isn’t live/);
  assert.match(s.send('mine', 'secret-private-room').error, /isn’t live/, 'private rooms are not in the public list');
  assert.ok(s.check('mine', 'friend').ok);
  assert.strictEqual(sent.length, 0, 'a check sends nothing');
  const ok = s.send('mine', 'https://seewhylive.online/?room=friend', 'Hana');
  assert.deepStrictEqual(sent, [['mine', { to: 'friend', title: 'Late jam', hostName: 'Kai', by: 'Hana', seconds: 10 }]]);
  assert.ok(ok.ok);
  assert.match(s.send('mine', 'friend').error, /a minute/);
  t += rs.COOLDOWN_MS; assert.ok(s.send('mine', 'friend').ok);
});

test('Autopilot: send to room is checked and works after the show', () => {
  assert.match(ap.cleanRule({ trigger: { type: 'live_end' }, action: { type: 'send_to_room', to: 'not a link' } }).error, /link or code/);
  assert.deepStrictEqual(ap.cleanRule({ trigger: { type: 'live_end' }, action: { type: 'send_to_room', to: 'https://seewhylive.online/?room=friend' } }).action, { type: 'send_to_room', to: 'https://seewhylive.online/?room=friend' });
});
