import { paint as paintBackground } from './backgrounds.js';
// Program feed mixer (Phase 3 · Guest Destinations).
//
// The host's browser composites the whole stage (every visible video tile,
// the chyron, ticker and BRB card) onto a 1280×720 canvas and mixes every
// audible participant plus the local mic through WebAudio. The result is
// produced to the SFU with appData.source = 'program'; the server's RTMP
// bridge prefers it over the host camera, so platform fanouts AND every
// guest's own destinations carry the full show instead of one webcam.

var W = 1280;
var H = 720;
var FPS = 30;
var GOLD = '#C9A84C';
var BG = '#0E0C09';
var TEXT = '#F0E8D4';
var RED = '#FF1A3C';
var MUTED = '#8A7A62';

// Background tabs throttle window timers to ~1/s; a worker clock keeps the
// composite at full rate while the host is on another tab.
var createTicker = function(fn, ms) {
  var worker = null;
  var url = null;
  try {
    url = URL.createObjectURL(new Blob(['var t=null;onmessage=function(e){clearInterval(t);if(e.data>0)t=setInterval(function(){postMessage(0)},e.data)}'], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = fn;
    worker.postMessage(ms);
    return function() { worker.postMessage(0); worker.terminate(); URL.revokeObjectURL(url); };
  } catch (e) {
    if (url) URL.revokeObjectURL(url);
    var id = setInterval(fn, ms);
    return function() { clearInterval(id); };
  }
};

var isVisible = function(el) {
  if (!el || !el.isConnected) return false;
  if (el.readyState < 2 || !el.videoWidth || !el.videoHeight) return false;
  if (el.closest && el.closest('[data-no-program]')) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 24 || r.height < 24) return false;
  var cs = window.getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05;
};

// Cover-fit src into the destination rect.
var drawCover = function(ctx, v, x, y, w, h, mirror) {
  var sr = v.videoWidth / v.videoHeight;
  var dr = w / h;
  var sw = v.videoWidth, sh = v.videoHeight, sx = 0, sy = 0;
  if (sr > dr) { sw = sh * dr; sx = (v.videoWidth - sw) / 2; }
  else { sh = sw / dr; sy = (v.videoHeight - sh) / 2; }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (mirror) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h); }
  else ctx.drawImage(v, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
};

var tileRects = function(n, layout) {
  var gap = 8;
  var rects = [];
  if (n <= 0) return rects;
  if (n === 1) return [{ x: 0, y: 0, w: W, h: H }];
  if (layout === 'featured') {
    var bigW = Math.round(W * 0.75);
    rects.push({ x: 0, y: 0, w: bigW - gap / 2, h: H });
    var side = n - 1;
    var th = Math.min(H / side, (W - bigW) * 9 / 16 + 40);
    for (var i = 0; i < side; i++) rects.push({ x: bigW + gap / 2, y: i * th + (i ? gap / 2 : 0), w: W - bigW - gap / 2, h: th - gap / 2 });
    return rects;
  }
  if (layout === 'split' && n === 2) return [{ x: 0, y: 0, w: W / 2 - gap / 2, h: H }, { x: W / 2 + gap / 2, y: 0, w: W / 2 - gap / 2, h: H }];
  var cols = Math.ceil(Math.sqrt(n));
  var rows = Math.ceil(n / cols);
  var cw = (W - gap * (cols - 1)) / cols;
  var ch = (H - gap * (rows - 1)) / rows;
  for (var k = 0; k < n; k++) {
    var r = Math.floor(k / cols);
    var c = k % cols;
    // Centre a short last row.
    var inRow = r === rows - 1 ? n - r * cols : cols;
    var off = (cols - inRow) * (cw + gap) / 2;
    rects.push({ x: off + c * (cw + gap), y: r * (ch + gap), w: cw, h: ch });
  }
  return rects;
};

var tileName = function(v) {
  var host = v.closest && v.closest('[data-name]');
  return host ? String(host.getAttribute('data-name') || '').slice(0, 28) : '';
};

var drawLabel = function(ctx, text, x, y) {
  if (!text) return;
  ctx.font = '600 20px "Barlow Condensed", Arial, sans-serif';
  var w = ctx.measureText(text).width + 20;
  ctx.fillStyle = 'rgba(14,12,9,.72)';
  ctx.fillRect(x + 10, y - 40, w, 30);
  ctx.fillStyle = TEXT;
  ctx.fillText(text, x + 20, y - 18);
};

var drawOverlays = function(ctx, ov, frame) {
  if (ov.brb) {
    ctx.fillStyle = 'rgba(14,12,9,.92)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = '72px "Bebas Neue", Impact, sans-serif';
    ctx.fillText('BE RIGHT BACK', W / 2, H / 2);
    if (ov.brb.msg) {
      ctx.fillStyle = TEXT;
      ctx.font = '28px "Barlow Condensed", Arial, sans-serif';
      ctx.fillText(String(ov.brb.msg).slice(0, 80), W / 2, H / 2 + 50);
    }
    ctx.textAlign = 'left';
  }
  var bottom = H;
  if (ov.ticker && ov.ticker.text) {
    var th = 40;
    bottom = H - th;
    ctx.fillStyle = 'rgba(14,12,9,.88)';
    ctx.fillRect(0, bottom, W, th);
    ctx.fillStyle = RED;
    ctx.fillRect(0, bottom, 96, th);
    ctx.fillStyle = '#fff';
    ctx.font = '24px "Bebas Neue", Impact, sans-serif';
    ctx.fillText('LIVE', 24, bottom + 29);
    ctx.save();
    ctx.beginPath(); ctx.rect(100, bottom, W - 100, th); ctx.clip();
    ctx.fillStyle = TEXT;
    ctx.font = '22px "Barlow Condensed", Arial, sans-serif';
    var txt = String(ov.ticker.text).slice(0, 300) + '   •   ';
    var tw = ctx.measureText(txt).width || 1;
    var x = W - ((frame * 3) % (tw + W - 100));
    ctx.fillText(txt, x, bottom + 28);
    ctx.fillText(txt, x + tw, bottom + 28);
    ctx.restore();
  }
  if (ov.chyron && ov.chyron.text) {
    var color = /^#[0-9a-f]{3,8}$/i.test(ov.chyron.color || '') ? ov.chyron.color : GOLD;
    var cy = bottom - 120;
    ctx.font = '700 36px "Barlow Condensed", Arial, sans-serif';
    var main = String(ov.chyron.text).slice(0, 70);
    var sub = ov.chyron.subtitle ? String(ov.chyron.subtitle).slice(0, 90) : '';
    var cw = Math.max(ctx.measureText(main).width, sub ? ctx.measureText(sub).width * 0.7 : 0) + 56;
    ctx.fillStyle = 'rgba(14,12,9,.88)';
    ctx.fillRect(40, cy, cw, sub ? 92 : 60);
    ctx.fillStyle = color;
    ctx.fillRect(40, cy, 8, sub ? 92 : 60);
    ctx.fillStyle = TEXT;
    ctx.fillText(main, 64, cy + 44);
    if (sub) {
      ctx.fillStyle = MUTED;
      ctx.font = '24px "Barlow Condensed", Arial, sans-serif';
      ctx.fillText(sub, 64, cy + 78);
    }
  }
};

// opts: { getRoot() → Element, getOverlays() → { chyron, ticker, brb },
//         getLayout() → 'grid'|'featured'|'split', getMicTrack() → MediaStreamTrack|null,
//         getGain(guestId) → 0..1 (per-guest level in the mix; tiles carry data-guest-id),
//         getBackground() → a backgrounds.js spec or null }
var createProgramMixer = function(opts) {
  var canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  var ctx = canvas.getContext('2d', { alpha: false });
  var ac = null;
  var dest = null;
  var sources = {};      // trackId → { node, track }
  var stopTick = null;
  var scanTimer = null;
  var frame = 0;
  var stream = null;
  var lastTiles = 0;
  var bgCache = null;

  var draw = function() {
    frame += 1;
    var root = opts.getRoot ? opts.getRoot() : null;
    var vids = root ? Array.prototype.filter.call(root.querySelectorAll('video'), isVisible) : [];
    // Pinned / featured tile first, then DOM order (matches what the host sees).
    vids.sort(function(a, b) {
      var pa = a.closest && a.closest('[data-featured="true"]') ? 0 : 1;
      var pb = b.closest && b.closest('[data-featured="true"]') ? 0 : 1;
      return pa - pb;
    });
    vids = vids.slice(0, 9);
    lastTiles = vids.length;
    var bg = opts.getBackground ? opts.getBackground() : null;
    if (bg) {
      // Painted once per background, then copied each frame.
      if (!bgCache || bgCache.id !== bg.id) {
        var off = document.createElement('canvas');
        off.width = W; off.height = H;
        // An image background may still be loading: retry next frame.
        bgCache = paintBackground(off.getContext('2d'), bg, W, H) ? { id: bg.id, canvas: off } : null;
      }
    }
    if (bgCache && bg && bgCache.id === bg.id) {
      ctx.drawImage(bgCache.canvas, 0, 0);
    } else {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
    }
    var rects = tileRects(vids.length, opts.getLayout ? opts.getLayout() : 'grid');
    vids.forEach(function(v, i) {
      var r = rects[i];
      // Raw frames, never the self-view mirror: viewers see the true image.
      try { drawCover(ctx, v, r.x, r.y, r.w, r.h, false); } catch (e) { /* detached — skip this frame */ }
      if (vids.length > 1) drawLabel(ctx, tileName(v), r.x, r.y + r.h);
    });
    if (!vids.length) {
      ctx.textAlign = 'center';
      ctx.fillStyle = GOLD;
      ctx.font = '64px "Bebas Neue", Impact, sans-serif';
      ctx.fillText('SEEWHY LIVE', W / 2, H / 2);
      ctx.fillStyle = MUTED;
      ctx.font = '24px "Barlow Condensed", Arial, sans-serif';
      ctx.fillText('Starting soon', W / 2, H / 2 + 44);
      ctx.textAlign = 'left';
    }
    drawOverlays(ctx, (opts.getOverlays && opts.getOverlays()) || {}, frame);
  };

  // Each source goes through its own gain so the host can set per-guest levels.
  var addTrack = function(track, gid) {
    if (!track || track.kind !== 'audio' || track.readyState !== 'live') return;
    var src = sources[track.id];
    if (!src) {
      try {
        var node = ac.createMediaStreamSource(new MediaStream([track]));
        var gain = ac.createGain();
        node.connect(gain);
        gain.connect(dest);
        src = sources[track.id] = { node: node, gain: gain, track: track };
      } catch (e) { return; /* track not usable by WebAudio */ }
    }
    var g = gid && opts.getGain ? Number(opts.getGain(gid)) : 1;
    if (!isFinite(g)) g = 1;
    g = Math.max(0, Math.min(1, g));
    if (src.gain.gain.value !== g) src.gain.gain.setTargetAtTime(g, ac.currentTime, 0.05);
  };

  // Rescan once a second: guests join/leave, tracks get replaced.
  var scanAudio = function() {
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(function() {});
    var seen = {};
    var mic = opts.getMicTrack ? opts.getMicTrack() : null;
    if (mic && mic.enabled) { addTrack(mic); seen[mic.id] = 1; }
    Array.prototype.forEach.call(document.querySelectorAll('audio, video'), function(el) {
      var so = el.srcObject;
      if (!so || !so.getAudioTracks || el.closest('[data-no-program]')) return;
      var tile = el.closest('[data-guest-id]');
      var gid = tile ? tile.getAttribute('data-guest-id') : null;
      // Local preview carries our own mic: it is mixed once via getMicTrack.
      so.getAudioTracks().forEach(function(t) {
        if (mic && t.id === mic.id) return;
        if (t.readyState === 'live' && t.enabled) { addTrack(t, gid); seen[t.id] = 1; }
      });
    });
    Object.keys(sources).forEach(function(id) {
      if (seen[id]) return;
      try { sources[id].node.disconnect(); sources[id].gain.disconnect(); } catch (e) {}
      delete sources[id];
    });
  };

  return {
    start: function() {
      if (stream) return stream;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      ac = Ctx ? new Ctx({ sampleRate: 48000 }) : null;
      dest = ac ? ac.createMediaStreamDestination() : null;
      if (ac) {
        // Keep the mix alive with no speakers: a silent constant source.
        var silent = ac.createGain();
        silent.gain.value = 0;
        var osc = ac.createOscillator();
        osc.connect(silent); silent.connect(dest); osc.start();
      }
      draw();
      stopTick = createTicker(draw, Math.round(1000 / FPS));
      scanAudio();
      scanTimer = setInterval(scanAudio, 1000);
      var vt = canvas.captureStream(FPS).getVideoTracks()[0];
      var at = dest ? dest.stream.getAudioTracks()[0] : null;
      try { vt.contentHint = 'motion'; } catch (e) {}
      stream = new MediaStream(at ? [vt, at] : [vt]);
      return stream;
    },
    stop: function() {
      if (stopTick) { stopTick(); stopTick = null; }
      if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
      Object.keys(sources).forEach(function(id) { try { sources[id].node.disconnect(); sources[id].gain.disconnect(); } catch (e) {} });
      sources = {};
      if (stream) stream.getTracks().forEach(function(t) { t.stop(); });
      stream = null;
      if (ac) { ac.close().catch(function() {}); ac = null; dest = null; }
    },
    stats: function() { return { tiles: lastTiles, audioSources: Object.keys(sources).length, running: !!stream }; }
  };
};

export { createProgramMixer, tileRects };
