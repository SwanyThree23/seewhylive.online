'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const load = () => import(url.pathToFileURL(path.join(SRC, 'musicBed.js')).href);

test('formatTime and timeLeft', async () => {
  const m = await load();
  assert.strictEqual(m.formatTime(0), '0:00');
  assert.strictEqual(m.formatTime(75.9), '1:15');
  assert.strictEqual(m.formatTime(3725), '1:02:05');
  assert.strictEqual(m.formatTime(NaN), '--:--');
  assert.strictEqual(m.formatTime(-1), '--:--');
  assert.strictEqual(m.timeLeft(10, 75), '-1:05');
  assert.strictEqual(m.timeLeft(80, 75), '-0:00');
  assert.strictEqual(m.timeLeft(10, Infinity), '--:--');
  assert.strictEqual(m.timeLeft(10, 0), '--:--');
});

test('progress and seekTo stay inside the track', async () => {
  const m = await load();
  assert.strictEqual(m.progress(30, 120), 0.25);
  assert.strictEqual(m.progress(500, 120), 1);
  assert.strictEqual(m.progress(5, 0), 0);
  assert.strictEqual(m.seekTo(50, 200, 120), 30);
  assert.strictEqual(m.seekTo(-20, 200, 120), 0);
  assert.strictEqual(m.seekTo(999, 200, 120), 120);
  assert.strictEqual(m.seekTo(50, 0, 120), 0);
});

test('next/prev and repeat modes', async () => {
  const m = await load();
  assert.strictEqual(m.nextIndex(3, 0, 'off'), 1);
  assert.strictEqual(m.nextIndex(3, 2, 'off'), null);
  assert.strictEqual(m.nextIndex(3, 2, 'all'), 0);
  assert.strictEqual(m.nextIndex(3, 1, 'one'), 1);
  assert.strictEqual(m.nextIndex(0, 0, 'all'), null);
  assert.strictEqual(m.prevIndex(3, 2, 10), 2, 'restart when well into the track');
  assert.strictEqual(m.prevIndex(3, 2, 1), 1);
  assert.strictEqual(m.prevIndex(3, 0, 1), 0);
  assert.deepStrictEqual(['off', 'all', 'one'].map(m.nextRepeat), ['all', 'one', 'off']);
});

test('acceptFiles: audio only, size cap, playlist cap', async () => {
  const m = await load();
  const f = (name, type, size) => ({ name, type, size: size || 1000 });
  const r = m.acceptFiles([f('a.mp3', 'audio/mpeg'), f('b.flac', ''), f('c.png', 'image/png'), f('d.wav', 'audio/wav', m.MAX_BYTES + 1)], 0);
  assert.deepStrictEqual(r.ok.map((x) => x.name), ['a.mp3', 'b.flac']);
  assert.deepStrictEqual(r.skipped.map((x) => x.why), ['not an audio file', 'over 200 MB']);
  const full = m.acceptFiles([f('x.mp3', 'audio/mpeg'), f('y.mp3', 'audio/mpeg')], m.MAX_TRACKS - 1);
  assert.strictEqual(full.ok.length, 1);
  assert.match(full.skipped[0].why, /full/);
});

test('titleOf and gainFor', async () => {
  const m = await load();
  assert.strictEqual(m.titleOf('02 - my_song.mp3'), '02 - my song');
  assert.strictEqual(m.titleOf(''), 'Untitled');
  assert.strictEqual(m.gainFor(0), 0);
  assert.strictEqual(m.gainFor(100), 1);
  assert.strictEqual(m.gainFor(50), 0.25);
  assert.strictEqual(m.gainFor(500), 1);
});

test('live room wiring: music is the last audio stage', () => {
  const src = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(src, /import MusicBedPanel from '\.\/MusicBedPanel\.jsx'/);
  assert.match(src, /icon="🎵"/);
  // every audio swap goes through sendAudio except the helper and the mixer's own swap
  const direct = src.match(/rtcManager\.replaceTrack\('audio'/g) || [];
  assert.strictEqual(direct.length, 2);
  // NS, voice changer and screen audio read the voice, never the music mix
  assert.match(src, /createVoiceFx\(voiceTrack\(\)\)/);
  assert.match(src, /var liveTrack = voiceTrack\(\)/);
  assert.match(src, /micTrackRef\.current = voiceTrack\(\)/);
  // the hook is declared after the ref it is given
  assert.ok(src.indexOf('var musicMixRef') < src.indexOf('useMusicBed({'));
});
