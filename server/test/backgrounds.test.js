'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');
const roomState = require('../lib/roomState');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const imp = (f) => import(url.pathToFileURL(path.join(SRC, f)).href);
const HOST = { role: 'host', name: 'Ana' };

test('library: 60 unique backgrounds, every id accepted by the server', async () => {
  const b = await imp('backgrounds.js');
  assert.strictEqual(b.BACKGROUNDS.length, 60);
  assert.strictEqual(new Set(b.BACKGROUNDS.map((x) => x.id)).size, 60);
  const rs = roomState.create();
  for (const x of b.BACKGROUNDS) assert.ok(rs.patch('r', 'stageBg', x.id, undefined, HOST).ok, x.id);
  assert.strictEqual(rs.patch('r', 'stageBg', 'url(javascript:1)', undefined, HOST).error, 'invalid');
  assert.strictEqual(rs.patch('r', 'stageBg', 'ocean-glow', undefined, { role: 'viewer' }).error, 'forbidden');
  assert.ok(rs.patch('r', 'stageBg', null, undefined, HOST).ok);
  assert.strictEqual(rs.get('r', 'stageBg').value, null);
  assert.strictEqual(b.bgById('nope'), null);
});

test('categories and search', async () => {
  const b = await imp('backgrounds.js');
  const count = (c) => b.BACKGROUNDS.filter((x) => b.inCategory(x, c)).length;
  assert.strictEqual(count('all'), 60);
  assert.strictEqual(count('light'), 10);
  assert.strictEqual(count('dark'), 50);
  assert.strictEqual(count('pattern'), 24);
  assert.strictEqual(count('glow'), 12);
  assert.deepStrictEqual(b.search(b.BACKGROUNDS, 'ocean dots').map((x) => x.id), ['ocean-dots']);
  assert.strictEqual(b.search(b.BACKGROUNDS, 'GLOW').length, 12);
});

test('styleFor always returns a full style; none clears it', async () => {
  const b = await imp('backgrounds.js');
  for (const x of b.BACKGROUNDS) {
    const s = b.styleFor(x);
    assert.ok(s.backgroundImage && s.backgroundSize && s.backgroundColor, x.id);
    assert.ok(!/url\(/.test(s.backgroundImage), 'no images');
  }
  assert.deepStrictEqual(b.styleFor(null), { backgroundImage: 'none', backgroundSize: 'auto', backgroundColor: '' });
});

test('paint draws every background onto a canvas', async () => {
  const b = await imp('backgrounds.js');
  for (const x of b.BACKGROUNDS) {
    let fills = 0;
    const grad = { addColorStop() {} };
    const ctx = { save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { fills++; }, arc() {}, fill() { fills++; },
      fillRect() { fills++; }, createLinearGradient: () => grad, createRadialGradient: () => grad, set fillStyle(v) {}, set strokeStyle(v) {}, set lineWidth(v) {} };
    assert.strictEqual(b.paint(ctx, x, 320, 180), true);
    assert.ok(fills > 0, x.id);
  }
  assert.strictEqual(b.paint({}, null, 1, 1), false);
});

test('scenes: a background can be set, cleared, or left alone', async () => {
  const sc = await imp('scenes.js');
  const keep = sc.sanitizeScene({ name: 'A', layout: 'grid' });
  assert.ok(!('bg' in keep));
  assert.ok(!sc.sceneChanges(keep, {}).some((c) => c.key === 'stageBg'), 'keep = not touched');
  const set = sc.sanitizeScene({ name: 'B', bg: 'ocean-glow' });
  assert.deepStrictEqual(sc.sceneChanges(set, {}).pop(), { key: 'stageBg', value: 'ocean-glow' });
  const none = sc.sanitizeScene({ name: 'C', bg: null });
  assert.deepStrictEqual(sc.sceneChanges(none, {}).pop(), { key: 'stageBg', value: null });
  assert.ok(!('bg' in sc.sanitizeScene({ bg: 'made-up' })), 'unknown ids are dropped');
  const keys = { stageBg: { value: 'ocean-glow' } };
  assert.ok(sc.sceneMatches(set, keys, 'grid'));
  assert.ok(sc.sceneMatches(keep, keys, 'grid'), 'a keep scene matches whatever background is on');
  assert.ok(!sc.sceneMatches(none, keys, 'grid'));
  assert.strictEqual(sc.captureScene(keys, 'grid', 'x').bg, 'ocean-glow');
  assert.match(sc.describe(set), /Ocean Glow/);
});

test('wiring: room-wide stage background and program feed', () => {
  const room = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /roomSync\.patch\('stageBg', id\)/);
  assert.match(room, /getBackground: function\(\)/);
  assert.ok(!/setStageBg/.test(room), 'no host-only background left');
  const mix = fs.readFileSync(path.join(SRC, 'programMixer.js'), 'utf8');
  assert.match(mix, /paintBackground\(off\.getContext\('2d'\), bg, W, H\)/);
});
