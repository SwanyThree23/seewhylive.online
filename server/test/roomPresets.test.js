'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('room presets: changes needed and which preset is active', async () => {
  const p = await import('../../frontend/src/roomPresets.js');
  const byId = Object.fromEntries(p.PRESETS.map((x) => [x.id, x]));
  const room = { stageLocked: false, privateMode: false, slowMode: 0, chatPaused: false, followersOnly: false, subscriberOnly: false };
  assert.strictEqual(p.activePreset(room), 'hangout');
  assert.deepStrictEqual(p.presetChanges(byId.talk, room), [{ key: 'stageLocked', value: true }, { key: 'slowMode', value: 5 }]);
  const talk = Object.assign({}, room, { stageLocked: true, slowMode: 5 });
  assert.strictEqual(p.activePreset(talk), 'talk', 'talk show ignores followers-only');
  assert.deepStrictEqual(p.presetChanges(byId.talk, talk), []);
  assert.deepStrictEqual(p.presetChanges(byId.big, talk).map((c) => c.key), ['slowMode', 'followersOnly']);
  assert.strictEqual(p.activePreset(Object.assign({}, room, { slowMode: 30 })), null, 'custom mix');
  assert.deepStrictEqual(p.presetChanges(byId.private, Object.assign({}, room, { chatPaused: true })), [{ key: 'privateMode', value: true }, { key: 'chatPaused', value: false }]);
  for (const x of p.PRESETS) for (const v of Object.values(x.set)) if (typeof v === 'number') assert.ok(p.SLOW_STEPS.includes(v), 'slow mode values are ones the server accepts');
});
