// Reel Maker renderer (browser only): plays a plan from reelEngine onto a
// canvas, for the live preview, and records it to one video when asked.
// Rendering runs in real time, so a 30-second reel takes 30 seconds.

import { FORMATS, segmentAt, motionAt, coverRect, detectBeats, tempoOf } from './reelEngine.js';

function AudioCtx() { return window.AudioContext || window.webkitAudioContext; }

// Decode a music file and find its beats. Returns { buffer, beats, bpm, duration }.
export async function analyseMusic(file) {
  var Ctx = AudioCtx();
  if (!Ctx) throw new Error('This browser can\u2019t read audio files.');
  var ctx = new Ctx();
  try {
    var data = await file.arrayBuffer();
    var buffer = await new Promise(function(res, rej) {
      var p = ctx.decodeAudioData(data, res, rej);
      if (p && p.then) p.then(res, rej);
    });
    var ch0 = buffer.getChannelData(0);
    var mono = ch0;
    if (buffer.numberOfChannels > 1) {
      var ch1 = buffer.getChannelData(1);
      mono = new Float32Array(ch0.length);
      for (var i = 0; i < ch0.length; i++) mono[i] = (ch0[i] + ch1[i]) / 2;
    }
    var beats = detectBeats(mono, buffer.sampleRate);
    return { buffer: buffer, beats: beats, bpm: tempoOf(beats), duration: buffer.duration };
  } finally {
    try { ctx.close(); } catch (e) { void e; }
  }
}

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  var opts = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  for (var i = 0; i < opts.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(opts[i])) return opts[i];
  return '';
}

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

function wrap(ctx, text, maxW) {
  var words = String(text || '').split(/\s+/), lines = [], line = '';
  words.forEach(function(w) {
    var next = line ? line + ' ' + w : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  });
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function drawCard(ctx, fw, fh, text, accent, p, kind) {
  var g = ctx.createLinearGradient(0, 0, fw, fh);
  g.addColorStop(0, '#0d0a08');
  g.addColorStop(1, accent + '55');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, fw, fh);
  var e = 1 - Math.pow(1 - Math.min(1, p / 0.35), 3);
  var size = Math.round(Math.min(fw, fh) * 0.095);
  ctx.save();
  ctx.globalAlpha = kind === 'end' ? e : Math.min(1, e * 1.2);
  ctx.translate(fw / 2, fh / 2 + (1 - e) * size * 0.6);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 ' + size + "px 'Barlow Condensed','Arial Narrow',sans-serif";
  var lines = wrap(ctx, text, fw * 0.82);
  var lh = size * 1.08, y0 = -((lines.length - 1) * lh) / 2;
  lines.forEach(function(l, i) { ctx.fillText(l, 0, y0 + i * lh); });
  ctx.fillStyle = accent;
  var bw = fw * 0.18 * e;
  ctx.fillRect(-bw / 2, y0 + (lines.length - 1) * lh + size * 0.75, bw, Math.max(4, size * 0.08));
  ctx.restore();
}

function drawCaption(ctx, fw, fh, text, accent, p) {
  if (!text) return;
  var size = Math.round(Math.min(fw, fh) * 0.045);
  var a = Math.min(1, p / 0.15) * Math.min(1, (1 - p) / 0.1);
  ctx.save();
  ctx.globalAlpha = Math.max(0, a);
  ctx.font = '700 ' + size + "px 'Barlow Condensed','Arial Narrow',sans-serif";
  var tw = Math.min(ctx.measureText(text).width, fw * 0.8);
  var x = fw * 0.06, y = fh * 0.84;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(x, y - size * 0.9, tw + size * 1.2, size * 1.5);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y - size * 0.9, Math.max(4, size * 0.16), size * 1.5);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + size * 0.5, y - size * 0.15, fw * 0.8);
  ctx.restore();
}

// Starts playing the plan on `canvas`. opts: { plan, blobs: {id: Blob},
//   music: { buffer } | null, record: bool, onProgress(t, total) }.
// Returns { done: Promise<Blob|null>, stop() }.
export function playReel(canvas, opts) {
  var plan = opts.plan, s = plan.settings, fmt = FORMATS[s.format];
  canvas.width = fmt.w; canvas.height = fmt.h;
  var g2d = canvas.getContext('2d');
  var stopped = false, finished = false, raf = 0, recorder = null, chunks = [];
  var Ctx = AudioCtx(), actx = Ctx ? new Ctx() : null;
  var dest = actx && actx.createMediaStreamDestination ? actx.createMediaStreamDestination() : null;
  var master = actx ? actx.createGain() : null;
  if (master) { master.connect(actx.destination); if (dest) master.connect(dest); }
  var urls = [], videos = {};
  var useClipAudio = !(opts.music && opts.music.buffer);

  plan.segments.forEach(function(g) {
    if (g.kind !== 'clip' || videos[g.clipId] || !opts.blobs[g.clipId]) return;
    var v = document.createElement('video');
    var u = URL.createObjectURL(opts.blobs[g.clipId]);
    urls.push(u);
    v.src = u; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.muted = !useClipAudio || !actx;
    if (useClipAudio && actx) {
      try { actx.createMediaElementSource(v).connect(master); } catch (e) { v.muted = true; }
    }
    videos[g.clipId] = v;
  });

  function cleanup() {
    cancelAnimationFrame(raf);
    Object.keys(videos).forEach(function(k) { try { videos[k].pause(); videos[k].removeAttribute('src'); videos[k].load(); } catch (e) { void e; } });
    urls.forEach(function(u) { URL.revokeObjectURL(u); });
    if (actx) try { actx.close(); } catch (e) { void e; }
  }

  var resolveDone;
  var done = new Promise(function(res) { resolveDone = res; });

  var ready = Promise.all(Object.keys(videos).map(function(k) {
    var v = videos[k];
    return new Promise(function(res) {
      if (v.readyState >= 1) return res();
      v.onloadedmetadata = function() { res(); };
      v.onerror = function() { res(); };
      setTimeout(res, 4000);
    });
  }));

  ready.then(async function() {
    if (stopped) return;
    if (actx && actx.state === 'suspended') { try { await actx.resume(); } catch (e) { void e; } }
    if (opts.music && opts.music.buffer && actx) {
      var src = actx.createBufferSource();
      src.buffer = opts.music.buffer;
      var mg = actx.createGain();
      src.connect(mg); mg.connect(master);
      var now = actx.currentTime;
      mg.gain.setValueAtTime(1, now);
      mg.gain.setValueAtTime(1, now + Math.max(0, plan.total - 1));
      mg.gain.linearRampToValueAtTime(0, now + plan.total);
      src.start(now);
    }
    if (opts.record) {
      var vstream = canvas.captureStream(30);
      var tracks = vstream.getVideoTracks();
      if (dest) dest.stream.getAudioTracks().forEach(function(t) { tracks.push(t); });
      var mime = pickMime();
      recorder = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 5000000 } : {});
      recorder.ondataavailable = function(e) { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = function() {
        cleanup();
        resolveDone(!finished ? null : new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] }));
      };
      recorder.start(500);
    }
    var t0 = performance.now(), cur = -1;
    function frame() {
      if (stopped) return;
      var t = (performance.now() - t0) / 1000;
      if (t >= plan.total) { finish(); return; }
      var at = segmentAt(plan, t);
      if (!at) { finish(); return; }
      var g = at.seg;
      if (at.index !== cur) {
        var prev = plan.segments[cur];
        if (prev && prev.kind === 'clip' && videos[prev.clipId] && (!g.clipId || g.clipId !== prev.clipId)) videos[prev.clipId].pause();
        cur = at.index;
        if (g.kind === 'clip' && videos[g.clipId]) {
          var v = videos[g.clipId];
          try { v.currentTime = g.from; } catch (e) { void e; }
          v.playbackRate = s.speed;
          v.play().catch(function() {});
        }
      }
      g2d.fillStyle = '#000';
      g2d.fillRect(0, 0, fmt.w, fmt.h);
      if (g.kind === 'clip') {
        var vid = videos[g.clipId];
        var m = motionAt(s.motion, at.p);
        if (vid && vid.readyState >= 2) {
          var r = coverRect(vid.videoWidth, vid.videoHeight, fmt.w, fmt.h, m.scale, m.dx);
          g2d.drawImage(vid, r.x, r.y, r.w, r.h);
        }
        if (m.flash > 0) { g2d.fillStyle = 'rgba(255,255,255,' + m.flash.toFixed(3) + ')'; g2d.fillRect(0, 0, fmt.w, fmt.h); }
        if (s.captions) drawCaption(g2d, fmt.w, fmt.h, g.title, s.accent, at.p);
      } else {
        drawCard(g2d, fmt.w, fmt.h, g.title, s.accent, at.p, g.kind);
      }
      if (opts.onProgress) opts.onProgress(t, plan.total);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  });

  function finish() {
    if (stopped) return;
    finished = true;
    stopped = true;
    if (opts.onProgress) opts.onProgress(plan.total, plan.total);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else { cleanup(); resolveDone(null); }
  }

  return {
    done: done,
    stop: function() {
      if (stopped) return;
      stopped = true;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      else { cleanup(); resolveDone(null); }
    },
  };
}
