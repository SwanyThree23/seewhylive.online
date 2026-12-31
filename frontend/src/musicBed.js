// Background music: play your own audio files into the room, under your
// voice. The music is mixed into your outgoing mic audio (so viewers, guests
// and every restream hear it), always as the last stage after noise
// suppression or the voice changer. Files stay on your device: nothing is
// uploaded.

export var MAX_TRACKS = 50;
export var MAX_BYTES = 200 * 1024 * 1024; // per file
export var REPEAT = ['off', 'all', 'one'];

function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

// 75 → "1:15", 3725 → "1:02:05". Unknown/NaN → "--:--".
export function formatTime(sec) {
  if (sec == null || !isFinite(Number(sec)) || Number(sec) < 0) return '--:--';
  var s = Math.floor(Number(sec));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  var mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(r).padStart(2, '0');
}

// "-1:05" for time left; "--:--" while the length is unknown (streams, or
// metadata not loaded yet).
export function timeLeft(current, duration) {
  var d = num(duration);
  if (!d) return '--:--';
  return '-' + formatTime(Math.max(0, d - num(current)));
}

export function progress(current, duration) {
  var d = num(duration);
  return d ? Math.max(0, Math.min(1, num(current) / d)) : 0;
}

// Where a click/drag at x (px) on a bar of width w lands, in seconds.
export function seekTo(x, width, duration) {
  var d = num(duration), w = num(width);
  if (!d || !w) return 0;
  return Math.max(0, Math.min(d, (Number(x) / w) * d));
}

// What plays after track i ends. null = stop.
export function nextIndex(count, i, repeat) {
  if (!count) return null;
  if (repeat === 'one') return i;
  if (i + 1 < count) return i + 1;
  return repeat === 'all' ? 0 : null;
}

// The "previous" button: restart the track if more than 3 s in, else go back.
export function prevIndex(count, i, current) {
  if (!count) return null;
  if (num(current) > 3 || i <= 0) return Math.max(0, i);
  return i - 1;
}

export function nextRepeat(r) {
  var i = REPEAT.indexOf(r);
  return REPEAT[(i + 1) % REPEAT.length];
}

// Tidy a file name into a track title: "02 - my_song.mp3" → "02 - my song".
export function titleOf(name) {
  var t = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (t || 'Untitled').slice(0, 80);
}

// Which picked files we accept, and why the rest were skipped.
export function acceptFiles(files, already) {
  var ok = [], skipped = [];
  var room = MAX_TRACKS - (already || 0);
  Array.prototype.forEach.call(files || [], function (f) {
    var type = String(f.type || '');
    var audio = type.indexOf('audio/') === 0 || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i.test(f.name || '');
    if (!audio) skipped.push({ name: f.name, why: 'not an audio file' });
    else if (f.size > MAX_BYTES) skipped.push({ name: f.name, why: 'over 200 MB' });
    else if (ok.length >= room) skipped.push({ name: f.name, why: 'playlist is full (' + MAX_TRACKS + ' tracks)' });
    else ok.push(f);
  });
  return { ok: ok, skipped: skipped };
}

// Slider 0–100 → gain. Perceptual (squared) so the low end isn't all jump.
export function gainFor(volume) {
  var v = Math.max(0, Math.min(100, Number(volume) || 0)) / 100;
  return Math.round(v * v * 1000) / 1000;
}

// The mixer: voice (inputTrack) + an <audio> element → one outgoing track.
// setInput swaps the voice without touching the music. The host hears the
// music through `monitor` (never their own voice, which would echo).
export function createMusicMixer(inputTrack, audioEl, opts) {
  var Ctx = window.AudioContext || window.webkitAudioContext;
  var ctx = new Ctx();
  var dest = ctx.createMediaStreamDestination();
  // Limiter on the way out: voice + music + a sound must never clip.
  var out = ctx.createDynamicsCompressor();
  out.threshold.value = -3; out.knee.value = 0; out.ratio.value = 20;
  out.attack.value = 0.002; out.release.value = 0.1;
  out.connect(dest);
  var musicSrc = ctx.createMediaElementSource(audioEl);
  var musicGain = ctx.createGain();
  var monitorGain = ctx.createGain();
  musicSrc.connect(musicGain); musicGain.connect(out);
  musicSrc.connect(monitorGain); monitorGain.connect(ctx.destination);
  // Sound effects bus (the Sounds pad): out to the room and your headphones.
  var sfxGain = ctx.createGain();
  sfxGain.connect(out); sfxGain.connect(monitorGain);
  sfxGain.gain.value = gainFor(opts && opts.sfxVolume != null ? opts.sfxVolume : 70);
  // Preview bus: your own speakers/headphones only, never the room's mix.
  var previewGain = ctx.createGain();
  previewGain.connect(ctx.destination);
  previewGain.gain.value = sfxGain.gain.value;
  var playingSfx = [];
  musicGain.gain.value = gainFor(opts && opts.volume != null ? opts.volume : 35);
  monitorGain.gain.value = opts && opts.monitor === false ? 0 : gainFor(opts && opts.monitorVolume != null ? opts.monitorVolume : 50);
  var voiceSrc = null;
  var api = {
    input: null,
    track: dest.stream.getAudioTracks()[0],
    setInput: function (t) {
      if (voiceSrc) { try { voiceSrc.disconnect(); } catch (e) { /* gone */ } voiceSrc = null; }
      api.input = t || null;
      if (t) { voiceSrc = ctx.createMediaStreamSource(new MediaStream([t])); voiceSrc.connect(out); }
    },
    setVolume: function (v) { musicGain.gain.setTargetAtTime(gainFor(v), ctx.currentTime, 0.05); },
    setMonitor: function (v) { monitorGain.gain.setTargetAtTime(gainFor(v), ctx.currentTime, 0.05); },
    // draw(ctx, out) renders a built-in sound into the effects bus.
    playSynth: function (draw) { draw(ctx, sfxGain); },
    decode: function (arrayBuffer) {
      return new Promise(function (res, rej) {
        var p = ctx.decodeAudioData(arrayBuffer, res, rej);
        if (p && p.then) p.then(res, rej);
      });
    },
    playBuffer: function (buffer) {
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(sfxGain);
      playingSfx.push(src);
      src.onended = function () { playingSfx = playingSfx.filter(function (x) { return x !== src; }); };
      src.start();
      return src;
    },
    // The same two, heard only by you (Sounds pad preview).
    previewSynth: function (draw) { draw(ctx, previewGain); },
    previewBuffer: function (buffer) {
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(previewGain);
      playingSfx.push(src);
      src.onended = function () { playingSfx = playingSfx.filter(function (x) { return x !== src; }); };
      src.start();
      return src;
    },
    stopSounds: function () { playingSfx.forEach(function (x) { try { x.stop(); } catch (e) { /* ended */ } }); playingSfx = []; },
    setSfxVolume: function (v) { sfxGain.gain.setTargetAtTime(gainFor(v), ctx.currentTime, 0.05); previewGain.gain.setTargetAtTime(gainFor(v), ctx.currentTime, 0.05); },
    resume: function () { return ctx.state === 'suspended' ? ctx.resume() : Promise.resolve(); },
    close: function () {
      try { if (voiceSrc) voiceSrc.disconnect(); musicSrc.disconnect(); } catch (e) { /* closing */ }
      try { api.track.stop(); } catch (e) { /* closing */ }
      try { ctx.close(); } catch (e) { /* closing */ }
    }
  };
  api.setInput(inputTrack);
  return api;
}

var STORE = 'sw_music_bed';
export function loadPrefs() {
  try {
    var p = JSON.parse(localStorage.getItem(STORE) || '{}') || {};
    return {
      volume: p.volume == null ? 35 : Math.max(0, Math.min(100, Number(p.volume) || 0)),
      monitorVolume: p.monitorVolume == null ? 50 : Math.max(0, Math.min(100, Number(p.monitorVolume) || 0)),
      repeat: REPEAT.indexOf(p.repeat) >= 0 ? p.repeat : 'all'
    };
  } catch (e) { return { volume: 35, monitorVolume: 50, repeat: 'all' }; }
}
export function savePrefs(p) {
  try { localStorage.setItem(STORE, JSON.stringify({ volume: p.volume, monitorVolume: p.monitorVolume, repeat: p.repeat })); } catch (e) { /* private mode */ }
}
