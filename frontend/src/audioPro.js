// Audio Pro mode: for music, DJ sets, instruments and good mics.
//
// Normal mic audio is tuned for speech: echo cancellation, noise suppression
// and auto gain on, mono Opus at 48 kbps with DTX (silence sends nothing).
// Audio Pro turns the browser processing off and sends stereo Opus at
// 96-256 kbps with DTX off and FEC on. Echo cancellation is off, so the person
// must wear headphones or the room hears itself.
//
// The setting is per device (localStorage), so it survives reloads.

var KEY = 'sw_audio_pro';
export var BITRATES = [96, 128, 192, 256]; // kbps
export var DEFAULT_KBPS = 128;

function clampKbps(k) {
  k = parseInt(k, 10);
  return BITRATES.indexOf(k) >= 0 ? k : DEFAULT_KBPS;
}

// → { on: bool, kbps: number }
export function load(storage) {
  var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  try {
    var v = JSON.parse((s && s.getItem(KEY)) || 'null');
    if (v && typeof v === 'object') return { on: v.on === true, kbps: clampKbps(v.kbps) };
  } catch (e) {}
  return { on: false, kbps: DEFAULT_KBPS };
}

export function save(pro, storage) {
  var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  var v = { on: !!(pro && pro.on), kbps: clampKbps(pro && pro.kbps) };
  try { if (s) s.setItem(KEY, JSON.stringify(v)); } catch (e) {}
  return v;
}

// getUserMedia audio constraints. `base` holds the speech toggles
// ({ noiseSup, echoCan, autoGain }); Audio Pro overrides them.
export function audioConstraints(base, pro, micId) {
  var c;
  if (pro && pro.on) {
    c = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl:  false,
      channelCount:     { ideal: 2 },
      sampleRate:       { ideal: 48000 },
      sampleSize:       { ideal: 16 }
    };
  } else {
    c = {
      noiseSuppression: base ? base.noiseSup !== false : true,
      echoCancellation: base ? base.echoCan  !== false : true,
      autoGainControl:  base ? base.autoGain !== false : true
    };
  }
  if (micId) c.deviceId = { exact: micId };
  return c;
}

// mediasoup-client produce() options for the mic.
export function micProduceOptions(pro) {
  if (pro && pro.on) {
    var bps = clampKbps(pro.kbps) * 1000;
    return {
      codecOptions: { opusStereo: true, opusDtx: false, opusFec: true, opusMaxPlaybackRate: 48000, opusMaxAverageBitrate: bps, opusPtime: 20 },
      encodings: [{ maxBitrate: bps }],
      appData: { type: 'microphone', audioPro: true }
    };
  }
  return {
    codecOptions: { opusStereo: false, opusDtx: true, opusFec: true, opusMaxPlaybackRate: 48000, opusMaxAverageBitrate: 48000 },
    appData: { type: 'microphone' }
  };
}
