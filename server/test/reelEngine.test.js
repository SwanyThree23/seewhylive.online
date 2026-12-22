'use strict';
// frontend/src/reelEngine.js: beat detection, cut plan, motion maths.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/reelEngine.js')).href);

// Clicks every `gap` seconds over quiet noise.
function clickTrack(bpm, secs, sr) {
  const n = Math.floor(secs * sr), out = new Float32Array(n), gap = 60 / bpm;
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02;
  for (let i = 0; i < n; i++) out[i] = rnd();
  for (let t = 0.5; t < secs; t += gap) { const s = Math.floor(t * sr); for (let j = 0; j < 800 && s + j < n; j++) out[s + j] += Math.exp(-j / 150) * (j % 2 ? 0.9 : -0.9); }
  return out;
}

test('finds beats in a 120 BPM click track and reads the tempo', async () => {
  const { detectBeats, tempoOf } = await load();
  const beats = detectBeats(clickTrack(120, 10, 22050), 22050);
  assert.ok(beats.length >= 17 && beats.length <= 21, 'beats: ' + beats.length);
  assert.ok(Math.abs(beats[0] - 0.5) < 0.05, 'first beat ' + beats[0]);
  assert.equal(tempoOf(beats), 120);
});

test('silence has no beats', async () => {
  const { detectBeats, tempoOf } = await load();
  assert.deepEqual(detectBeats(new Float32Array(22050 * 3), 22050), []);
  assert.equal(tempoOf([]), 0);
});

test('plan: title, clips at the chosen length, end card', async () => {
  const { planReel } = await load();
  const p = planReel([{ id: 'a', title: 'A', duration: 20 }, { id: 'b', title: 'B', duration: 20 }], { perClip: 3, title: 'Hi', endCard: 'Bye', titleSecs: 1, endSecs: 1, onBeat: false });
  assert.deepEqual(p.segments.map(s => s.kind), ['title', 'clip', 'clip', 'end']);
  assert.equal(p.segments[1].start, 1);
  assert.equal(p.segments[1].dur, 3);
  assert.equal(p.segments[2].start, 4);
  assert.equal(p.total, 8);
});

test('plan: a short clip never plays past its end, even sped up', async () => {
  const { planReel } = await load();
  const p = planReel([{ id: 'a', duration: 2 }], { perClip: 6, speed: 2 });
  const c = p.segments.find(s => s.kind === 'clip');
  assert.equal(c.dur, 1);
  assert.ok(c.from + c.dur * 2 <= 2 + 1e-9);
});

test('plan: cuts snap to nearby beats', async () => {
  const { planReel } = await load();
  const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7];
  const p = planReel([{ id: 'a', duration: 30 }, { id: 'b', duration: 30 }], { perClip: 2.8, onBeat: true }, beats);
  const clipsSegs = p.segments.filter(s => s.kind === 'clip');
  clipsSegs.forEach(s => assert.ok(beats.includes(Math.round((s.start + s.dur) * 1000) / 1000), 'cut at ' + (s.start + s.dur)));
});

test('plan: stays under the length cap and skips empty clips', async () => {
  const { planReel } = await load();
  const many = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, duration: 10 }));
  many.push({ id: 'zero', duration: 0 });
  const p = planReel(many, { perClip: 5, maxSecs: 20 });
  assert.ok(p.total <= 20 + 1e-9);
  assert.ok(!p.segments.some(s => s.clipId === 'zero'));
});

test('settings are clamped and bad colours fall back', async () => {
  const { settingsOf, DEFAULTS } = await load();
  const s = settingsOf({ perClip: 99, speed: -1, accent: 'red', format: 'nope', motion: 'x' });
  assert.equal(s.perClip, 15);
  assert.equal(s.speed, 1);
  assert.equal(s.accent, DEFAULTS.accent);
  assert.equal(s.format, 'vertical');
  assert.equal(s.motion, 'punch');
});

test('motion and crop maths', async () => {
  const { motionAt, coverRect, segmentAt, planReel } = await load();
  assert.equal(motionAt('still', 0.5).scale, 1);
  assert.ok(motionAt('punch', 1).scale > motionAt('punch', 0).scale);
  assert.ok(motionAt('flash', 0).flash === 1 && motionAt('flash', 0.5).flash === 0);
  assert.ok(motionAt('slide', 0).dx > 0 && motionAt('slide', 1).dx === 0);
  const r = coverRect(1280, 720, 720, 1280, 1, 0);
  assert.ok(r.h >= 1280 && r.w >= 720 && Math.abs(r.x + r.w / 2 - 360) < 1e-6);
  const p = planReel([{ id: 'a', duration: 10 }], { perClip: 4, title: 'T', titleSecs: 1 });
  assert.equal(segmentAt(p, 0.5).seg.kind, 'title');
  assert.equal(segmentAt(p, 2).seg.kind, 'clip');
});

test('typing a title after saving settings without one brings the card back', async () => {
  const { planReel, settingsOf } = await load();
  const saved = settingsOf({ title: '' });              // what gets stored first
  const typed = settingsOf(Object.assign({}, saved, { title: 'Hi' }));
  const p = planReel([{ id: 'a', duration: 10 }], typed);
  assert.equal(p.segments[0].kind, 'title');
  assert.equal(p.segments[0].dur, 1.5);
  const none = planReel([{ id: 'a', duration: 10 }], saved);
  assert.equal(none.segments[0].kind, 'clip');
});
