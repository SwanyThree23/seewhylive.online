'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const load = () => import(url.pathToFileURL(path.join(SRC, 'cameraLook.js')).href);

test('ten presets and ten manual controls, all presets in range', async () => {
  const m = await load();
  assert.strictEqual(m.PRESETS.length, 10);
  assert.strictEqual(m.CONTROLS.length, 10);
  for (const p of m.PRESETS) assert.deepStrictEqual(m.sanitize(p.controls), p.controls, p.id);
  const ids = m.PRESETS.map((p) => p.id);
  for (const want of ['cinematic', 'warm', 'cool', 'vintage', 'bw']) assert.ok(ids.includes(want), want);
});

test('sanitize clamps, drops unknown keys and survives junk', async () => {
  const m = await load();
  const s = m.sanitize({ brightness: 999, saturation: 'abc', evil: 1, mono: -5 });
  assert.strictEqual(s.brightness, 50);
  assert.strictEqual(s.saturation, 0);
  assert.strictEqual(s.mono, 0);
  assert.ok(!('evil' in s));
  assert.deepStrictEqual(m.sanitize(null), m.neutral());
});

test('neutral look sends the raw camera: no filter, no overlays', async () => {
  const m = await load();
  assert.ok(m.isNeutral(m.neutral()));
  assert.ok(m.isNeutral({}));
  assert.strictEqual(m.lookFilter(m.neutral()), 'none');
  assert.deepStrictEqual(m.overlayPlan(m.neutral()), []);
  assert.ok(!m.isNeutral({ grain: 1 }));
});

test('lookFilter maps controls to a CSS filter', async () => {
  const m = await load();
  assert.strictEqual(m.lookFilter({ brightness: 20 }), 'brightness(1.2)');
  assert.strictEqual(m.lookFilter({ mono: 100 }), 'grayscale(1)');
  assert.strictEqual(m.lookFilter({ saturation: -50 }), 'saturate(0.5)');
  assert.match(m.lookFilter({ temperature: 25 }), /sepia\(0\.1\)/);
  assert.match(m.lookFilter({ tint: 10 }), /hue-rotate\(10deg\)/);
});

test('overlayPlan: warm/cool wash, fade, vignette, grain', async () => {
  const m = await load();
  const warm = m.overlayPlan({ temperature: 40 })[0];
  assert.strictEqual(warm.kind, 'wash');
  assert.strictEqual(warm.color, '255,150,60');
  assert.strictEqual(m.overlayPlan({ temperature: -40 })[0].color, '60,140,255');
  const kinds = m.overlayPlan({ fade: 10, vignette: 50, grain: 20 }).map((o) => o.kind);
  assert.deepStrictEqual(kinds, ['wash', 'vignette', 'grain']);
});

test('presetFor finds the preset, or says custom', async () => {
  const m = await load();
  for (const p of m.PRESETS) assert.strictEqual(m.presetFor(p.controls), p.id);
  assert.strictEqual(m.presetFor({ brightness: 7 }), 'custom');
});

test('live room wiring: Look button, blur keeps the look, swap without restart', () => {
  const src = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(src, /import CameraLookPanel from '\.\/CameraLookPanel\.jsx'/);
  assert.match(src, /icon="✨"/);
  assert.match(src, /createLookPipeline\(/);
  assert.match(src, /rtcManager\.replaceTrack\('video', lookPipeRef\.current\.track\)/);
  // the blur canvas applies the look so the two stack
  assert.match(src, /var _lf = lookFilter\(cameraLookRef\.current\)/);
  assert.match(src, /drawOverlays\(ctx, canvas\.width, canvas\.height, cameraLookRef\.current/);
  // viewers never get the button
  assert.match(src, /role !== 'viewer' && \(\s*<IconBtn\s*icon="✨"/);
});
