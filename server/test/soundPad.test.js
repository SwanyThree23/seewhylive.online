'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const imp = (f) => import(url.pathToFileURL(path.join(SRC, f)).href);

test('fifteen built-in sounds', async () => {
  const fx = await imp('utils/soundFx.js');
  assert.strictEqual(fx.SOUNDS.length, 15);
  assert.strictEqual(new Set(fx.SOUNDS.map((s) => s.id)).size, 15);
});

function fakeCtx() {
  const made = [];
  const node = (kind) => {
    const n = { kind, to: [], connect(x) { n.to.push(x); }, start() { n.started = true; }, stop() {},
      gain: { value: 1, setValueAtTime(v) { n.level = v; }, exponentialRampToValueAtTime() {} },
      frequency: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } };
    made.push(n); return n;
  };
  return { made, sampleRate: 8000, currentTime: 0,
    createOscillator: () => node('osc'), createGain: () => node('gain'), createBiquadFilter: () => node('filter'),
    createBufferSource: () => node('buf'), createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) };
}

test('renderSound draws every built-in into the given output, never the speakers', async () => {
  const fx = await imp('utils/soundFx.js');
  for (const s of fx.SOUNDS) {
    const ctx = fakeCtx();
    const out = { kind: 'out' };
    fx.renderSound(ctx, out, s, 1);
    const toOut = ctx.made.filter((n) => n.to.includes(out));
    assert.ok(toOut.length > 0, s.id + ' reaches the output');
    assert.ok(ctx.made.some((n) => n.started), s.id + ' starts');
  }
});

test('acceptSounds: short audio clips only, pad cap', async () => {
  const m = await imp('soundPad.js');
  const f = (name, type, size) => ({ name, type, size: size || 1000 });
  const r = m.acceptSounds([f('yay.mp3', 'audio/mpeg'), f('song.mp3', 'audio/mpeg', m.MAX_SOUND_BYTES + 1), f('a.txt', 'text/plain')], 0);
  assert.deepStrictEqual(r.ok.map((x) => x.name), ['yay.mp3']);
  assert.match(r.skipped[0].why, /use Music for songs/);
  assert.strictEqual(r.skipped[1].why, 'not an audio file');
  assert.strictEqual(m.acceptSounds([f('x.wav', 'audio/wav')], m.MAX_SOUNDS).ok.length, 0);
});

test('keyIndex, labelOf, niceLabel', async () => {
  const m = await imp('soundPad.js');
  assert.deepStrictEqual(['1', '9', '0', 'a', '10'].map(m.keyIndex), [0, 8, 9, -1, -1]);
  assert.strictEqual(m.labelOf('crowd_cheer_long_version_final_v2.wav').length, m.MAX_LABEL);
  assert.strictEqual(m.niceLabel('AIR HORN'), 'Air Horn');
  assert.strictEqual(m.niceLabel('LOL'), 'LOL');
});

test('live room: Sounds opens the pad, which plays through the shared mixer', () => {
  const room = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /import SoundPadPanel from '\.\/SoundPadPanel\.jsx'/);
  assert.match(room, /<SoundPadPanel music=\{music\}/);
  const pad = fs.readFileSync(path.join(SRC, 'components', 'SoundPadPanel.jsx'), 'utf8');
  assert.match(pad, /music\.ensure\(\)/);
  assert.match(pad, /renderSound\(ctx, out, sfx, 1\)/);
  assert.ok(!/socket/.test(pad), 'the pad does not broadcast: the audio mix carries it');
});
