// Reel Maker engine: turns saved clips into one short video.
//
// Everything a reel looks like comes from a plain settings object (length,
// speed, colours, motion, title), so a reel can be changed and rendered
// again without editing anything by hand. This file is pure: beat
// detection, the cut plan and the motion maths. Drawing and recording live
// in reelRender.js.

export var FORMATS = {
  vertical: { id: 'vertical', label: '9:16', w: 720, h: 1280 },
  wide:     { id: 'wide',     label: '16:9', w: 1280, h: 720 },
  square:   { id: 'square',   label: '1:1',  w: 1080, h: 1080 },
};

// Motion styles, applied per segment. p runs 0 to 1 across the segment.
export var MOTIONS = {
  still: { id: 'still', label: 'Still' },
  punch: { id: 'punch', label: 'Slow push' },
  slide: { id: 'slide', label: 'Slide in' },
  flash: { id: 'flash', label: 'Flash cut' },
};

export var DEFAULTS = {
  format: 'vertical',
  perClip: 4,          // seconds of each clip
  speed: 1,            // playback rate
  motion: 'punch',
  accent: '#D4AF37',
  title: '',
  endCard: '',
  titleSecs: 1.5,
  endSecs: 1.5,
  captions: true,      // clip title as a lower third
  onBeat: true,        // snap cuts to the music's beats
  maxSecs: 60,
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function easeOut(p) { return 1 - Math.pow(1 - p, 3); }

export function settingsOf(s) {
  var o = Object.assign({}, DEFAULTS, s || {});
  if (!FORMATS[o.format]) o.format = DEFAULTS.format;
  if (!MOTIONS[o.motion]) o.motion = DEFAULTS.motion;
  o.perClip = clamp(Number(o.perClip) || DEFAULTS.perClip, 1, 15);
  o.speed = Number(o.speed) > 0 ? clamp(Number(o.speed), 0.25, 3) : 1;
  // Card lengths are kept even while the text is empty; planReel skips an
  // empty card, so typing a title later brings it back at its length.
  o.titleSecs = isFinite(Number(o.titleSecs)) && o.titleSecs !== '' ? clamp(Number(o.titleSecs), 0, 5) : DEFAULTS.titleSecs;
  o.endSecs = isFinite(Number(o.endSecs)) && o.endSecs !== '' ? clamp(Number(o.endSecs), 0, 5) : DEFAULTS.endSecs;
  o.maxSecs = clamp(Number(o.maxSecs) || 60, 5, 180);
  if (!/^#[0-9a-f]{6}$/i.test(String(o.accent))) o.accent = DEFAULTS.accent;
  return o;
}

// Beat times (seconds) from mono samples: spectral-free energy flux with an
// adaptive threshold. Good enough to land cuts on kicks and snares.
export function detectBeats(samples, sampleRate, opts) {
  opts = opts || {};
  var hop = opts.hop || 512;
  var minGap = opts.minGap || 0.25;           // seconds between beats
  var n = Math.floor(samples.length / hop);
  if (!n || !sampleRate) return [];
  var energy = new Float32Array(n);
  for (var i = 0; i < n; i++) {
    var sum = 0, off = i * hop;
    for (var j = 0; j < hop; j++) { var x = samples[off + j] || 0; sum += x * x; }
    energy[i] = Math.sqrt(sum / hop);
  }
  var flux = new Float32Array(n);
  for (var k = 1; k < n; k++) flux[k] = Math.max(0, energy[k] - energy[k - 1]);
  var win = Math.max(4, Math.round((opts.window || 0.5) * sampleRate / hop));
  var beats = [], last = -Infinity, peak = 0;
  for (var a = 0; a < n; a++) peak = Math.max(peak, flux[a]);
  if (peak <= 0) return [];
  for (var t = 1; t < n - 1; t++) {
    var lo = Math.max(0, t - win), hi = Math.min(n, t + win), m = 0;
    for (var q = lo; q < hi; q++) m += flux[q];
    m /= (hi - lo);
    var thr = m * (opts.sensitivity || 1.5) + peak * 0.05;
    if (flux[t] > thr && flux[t] >= flux[t - 1] && flux[t] >= flux[t + 1]) {
      var sec = t * hop / sampleRate;
      if (sec - last >= minGap) { beats.push(Math.round(sec * 1000) / 1000); last = sec; }
    }
  }
  return beats;
}

// Beats per minute from beat times (median gap), or 0.
export function tempoOf(beats) {
  if (!beats || beats.length < 3) return 0;
  var gaps = [];
  for (var i = 1; i < beats.length; i++) gaps.push(beats[i] - beats[i - 1]);
  gaps.sort(function(a, b) { return a - b; });
  var med = gaps[Math.floor(gaps.length / 2)];
  if (!med) return 0;
  // Average the gaps near the median: smooths out the analysis step size.
  var near = gaps.filter(function(x) { return Math.abs(x - med) <= med * 0.15; });
  var g = near.reduce(function(a, x) { return a + x; }, 0) / near.length;
  var bpm = 60 / g;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}

function nearest(beats, t, within) {
  var best = null, bd = Infinity;
  for (var i = 0; i < beats.length; i++) {
    var d = Math.abs(beats[i] - t);
    if (d < bd) { bd = d; best = beats[i]; }
  }
  return best !== null && bd <= within ? best : null;
}

// The cut list. clips: [{ id, title, duration }] (seconds).
// Returns { total, segments: [{ kind:'title'|'clip'|'end', start, dur,
//   clipId, title, from }] } with start/dur in reel seconds and `from` the
// point in the source clip to start at.
export function planReel(clips, settings, beats) {
  var s = settingsOf(settings);
  var segs = [], t = 0;
  var titleSecs = s.title ? s.titleSecs : 0, endSecs = s.endCard ? s.endSecs : 0;
  if (titleSecs) { segs.push({ kind: 'title', start: 0, dur: titleSecs, title: s.title }); t = titleSecs; }
  var usable = (clips || []).filter(function(c) { return c && c.id && (Number(c.duration) || 0) > 0; });
  var budget = s.maxSecs - endSecs;
  var snap = s.onBeat && beats && beats.length ? beats : null;
  for (var i = 0; i < usable.length && t < budget - 0.05; i++) {
    var c = usable[i];
    // Reel time this clip can fill: its own length played at `speed`.
    var avail = c.duration / s.speed;
    var want = Math.min(s.perClip, avail, budget - t);
    var end = t + want;
    if (snap) {
      var b = nearest(snap, end, Math.min(0.6, want / 2));
      if (b !== null && b > t + 0.4 && b - t <= avail && b <= budget) end = b;
    }
    var dur = Math.round((end - t) * 1000) / 1000;
    if (dur <= 0.05) continue;
    // Start a little in so the segment shows the middle of the clip.
    var srcLen = dur * s.speed;
    var from = Math.max(0, Math.min(c.duration - srcLen, (c.duration - srcLen) / 3));
    segs.push({ kind: 'clip', start: Math.round(t * 1000) / 1000, dur: dur, clipId: c.id, title: c.title || '', from: Math.round(from * 1000) / 1000 });
    t = end;
  }
  if (endSecs) { segs.push({ kind: 'end', start: Math.round(t * 1000) / 1000, dur: endSecs, title: s.endCard }); t += endSecs; }
  return { total: Math.round(t * 1000) / 1000, segments: segs, settings: s };
}

// Which segment is on screen at reel time t, and how far through it (0-1).
export function segmentAt(plan, t) {
  var segs = plan.segments;
  for (var i = 0; i < segs.length; i++) {
    var g = segs[i];
    if (t >= g.start && t < g.start + g.dur) return { seg: g, index: i, p: (t - g.start) / g.dur };
  }
  return segs.length ? { seg: segs[segs.length - 1], index: segs.length - 1, p: 1 } : null;
}

// Frame transform for a motion style: scale, x offset (fraction of width),
// and a white flash amount (0-1).
export function motionAt(motion, p) {
  p = clamp(p, 0, 1);
  if (motion === 'punch') return { scale: 1 + 0.08 * p, dx: 0, flash: 0 };
  if (motion === 'slide') { var e = easeOut(clamp(p / 0.25, 0, 1)); return { scale: 1.02, dx: (1 - e) * 0.25, flash: 0 }; }
  if (motion === 'flash') return { scale: 1 + 0.03 * p, dx: 0, flash: p < 0.12 ? 1 - p / 0.12 : 0 };
  return { scale: 1, dx: 0, flash: 0 };
}

// "Cover" crop of a source into the frame, before motion.
export function coverRect(sw, sh, fw, fh, scale, dx) {
  if (!sw || !sh) return { x: 0, y: 0, w: fw, h: fh };
  var r = Math.max(fw / sw, fh / sh) * (scale || 1);
  var w = sw * r, h = sh * r;
  return { x: (fw - w) / 2 + (dx || 0) * fw, y: (fh - h) / 2, w: w, h: h };
}
