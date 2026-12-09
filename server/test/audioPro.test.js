'use strict';
// frontend/src/audioPro.js: Audio Pro mic settings (ESM, no browser APIs).
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var load = function() { return import(path.join(__dirname, '..', '..', 'frontend', 'src', 'audioPro.js')); };
function mem() { var m = {}; return { getItem: function(k) { return k in m ? m[k] : null; }, setItem: function(k, v) { m[k] = String(v); }, _m: m }; }

test('load/save: defaults, round trip, clamps unknown bitrates', async function() {
  var ap = await load();
  var s = mem();
  assert.deepStrictEqual(ap.load(s), { on: false, kbps: 128 });
  assert.deepStrictEqual(ap.save({ on: true, kbps: 256 }, s), { on: true, kbps: 256 });
  assert.deepStrictEqual(ap.load(s), { on: true, kbps: 256 });
  ap.save({ on: true, kbps: 9999 }, s);
  assert.strictEqual(ap.load(s).kbps, 128);
  s.setItem('sw_audio_pro', '{not json');
  assert.deepStrictEqual(ap.load(s), { on: false, kbps: 128 });
  s.setItem('sw_audio_pro', JSON.stringify({ on: 'yes', kbps: '192' }));
  assert.deepStrictEqual(ap.load(s), { on: false, kbps: 192 });
});

test('audio constraints: Pro turns processing off and asks for stereo 48 kHz', async function() {
  var ap = await load();
  var pro = ap.audioConstraints({ noiseSup: true, echoCan: true, autoGain: true }, { on: true, kbps: 192 }, 'mic1');
  assert.strictEqual(pro.echoCancellation, false);
  assert.strictEqual(pro.noiseSuppression, false);
  assert.strictEqual(pro.autoGainControl, false);
  assert.deepStrictEqual(pro.channelCount, { ideal: 2 });
  assert.deepStrictEqual(pro.sampleRate, { ideal: 48000 });
  assert.deepStrictEqual(pro.deviceId, { exact: 'mic1' });
  var speech = ap.audioConstraints({ noiseSup: false, echoCan: true }, { on: false }, '');
  assert.deepStrictEqual(speech, { noiseSuppression: false, echoCancellation: true, autoGainControl: true });
  assert.deepStrictEqual(ap.audioConstraints(null, null), { noiseSuppression: true, echoCancellation: true, autoGainControl: true });
});

test('produce options: Pro is stereo, no DTX, bitrate-capped; speech unchanged', async function() {
  var ap = await load();
  var pro = ap.micProduceOptions({ on: true, kbps: 256 });
  assert.deepStrictEqual(pro.codecOptions, { opusStereo: true, opusDtx: false, opusFec: true, opusMaxPlaybackRate: 48000, opusMaxAverageBitrate: 256000, opusPtime: 20 });
  assert.deepStrictEqual(pro.encodings, [{ maxBitrate: 256000 }]);
  assert.strictEqual(pro.appData.audioPro, true);
  var speech = ap.micProduceOptions(undefined);
  assert.strictEqual(speech.codecOptions.opusStereo, false);
  assert.strictEqual(speech.codecOptions.opusDtx, true);
  assert.strictEqual(speech.codecOptions.opusMaxAverageBitrate, 48000);
  assert.strictEqual(speech.encodings, undefined);
  assert.strictEqual(speech.appData.audioPro, undefined);
});
