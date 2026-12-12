// Camera look: preset filters and manual controls for your own camera.
// Applied in the browser on your outgoing video (each person sets their
// own), by drawing the camera through a canvas with a CSS filter plus a few
// overlays (warmth, vignette, grain). Changing the look only changes how the
// next frame is drawn: the stream itself never restarts.

export var CONTROLS = [
  { id: 'brightness', label: 'Brightness', min: -50, max: 50, def: 0 },
  { id: 'contrast',   label: 'Contrast',   min: -50, max: 50, def: 0 },
  { id: 'saturation', label: 'Saturation', min: -100, max: 100, def: 0 },
  { id: 'exposure',   label: 'Exposure',   min: -50, max: 50, def: 0 },
  { id: 'temperature', label: 'Warmth',    min: -50, max: 50, def: 0 },
  { id: 'tint',       label: 'Tint',       min: -30, max: 30, def: 0 },
  { id: 'fade',       label: 'Fade',       min: 0, max: 50, def: 0 },
  { id: 'vignette',   label: 'Vignette',   min: 0, max: 80, def: 0 },
  { id: 'grain',      label: 'Grain',      min: 0, max: 50, def: 0 },
  { id: 'mono',       label: 'Black & white', min: 0, max: 100, def: 0 }
];

export function neutral() {
  var o = {};
  CONTROLS.forEach(function (c) { o[c.id] = c.def; });
  return o;
}

function look(over) { return Object.assign(neutral(), over); }

export var PRESETS = [
  { id: 'none',      label: 'Natural',     controls: neutral() },
  { id: 'warm',      label: 'Warm',        controls: look({ temperature: 28, saturation: 8, brightness: 3 }) },
  { id: 'cool',      label: 'Cool',        controls: look({ temperature: -28, contrast: 6 }) },
  { id: 'cinematic', label: 'Cinematic',   controls: look({ contrast: 18, saturation: -18, temperature: 8, vignette: 45, fade: 6 }) },
  { id: 'vintage',   label: 'Vintage',     controls: look({ temperature: 22, saturation: -30, fade: 28, grain: 22, vignette: 30 }) },
  { id: 'bw',        label: 'B&W',         controls: look({ mono: 100, contrast: 14 }) },
  { id: 'vivid',     label: 'Vivid',       controls: look({ saturation: 40, contrast: 12, brightness: 2 }) },
  { id: 'soft',      label: 'Soft glow',   controls: look({ brightness: 8, contrast: -12, fade: 12, temperature: 10 }) },
  { id: 'noir',      label: 'Noir',        controls: look({ mono: 100, contrast: 35, exposure: -10, vignette: 60, grain: 15 }) },
  { id: 'golden',    label: 'Golden', controls: look({ temperature: 40, saturation: 15, exposure: 6, vignette: 20 }) }
];

function clampNum(v, lo, hi) { var n = Number(v); if (!isFinite(n)) n = 0; return Math.max(lo, Math.min(hi, n)); }

// Keep only known controls, within range.
export function sanitize(c) {
  var out = neutral();
  CONTROLS.forEach(function (d) { if (c && c[d.id] != null) out[d.id] = clampNum(c[d.id], d.min, d.max); });
  return out;
}

export function isNeutral(c) {
  var s = sanitize(c);
  return CONTROLS.every(function (d) { return s[d.id] === d.def; });
}

export function presetFor(c) {
  var s = sanitize(c);
  var hit = PRESETS.filter(function (p) { return CONTROLS.every(function (d) { return p.controls[d.id] === s[d.id]; }); })[0];
  return hit ? hit.id : 'custom';
}

function r2(n) { return Math.round(n * 100) / 100; }

// The canvas/CSS filter for the controls (warmth, vignette and grain are
// overlays, see drawOverlays).
export function lookFilter(c) {
  var s = sanitize(c);
  var parts = [];
  var bright = 1 + s.brightness / 100 + s.exposure / 70;
  var contrast = 1 + s.contrast / 100 - s.fade / 200;
  var sat = 1 + s.saturation / 100;
  if (bright !== 1) parts.push('brightness(' + r2(bright) + ')');
  if (contrast !== 1) parts.push('contrast(' + r2(contrast) + ')');
  if (sat !== 1) parts.push('saturate(' + r2(sat) + ')');
  if (s.temperature > 0) parts.push('sepia(' + r2(s.temperature / 250) + ')');
  if (s.tint) parts.push('hue-rotate(' + Math.round(s.tint) + 'deg)');
  if (s.mono) parts.push('grayscale(' + r2(s.mono / 100) + ')');
  return parts.length ? parts.join(' ') : 'none';
}

// Overlay recipe for a frame: what drawOverlays paints.
export function overlayPlan(c) {
  var s = sanitize(c);
  var plan = [];
  if (s.temperature) {
    plan.push({ kind: 'wash', color: s.temperature > 0 ? '255,150,60' : '60,140,255', alpha: r2(Math.abs(s.temperature) / 400), mode: 'soft-light' });
  }
  if (s.fade) plan.push({ kind: 'wash', color: '235,225,215', alpha: r2(s.fade / 300), mode: 'screen' });
  if (s.vignette) plan.push({ kind: 'vignette', alpha: r2(s.vignette / 100) });
  if (s.grain) plan.push({ kind: 'grain', alpha: r2(s.grain / 400) });
  return plan;
}

var grainTile = null;
function grain(ctx) {
  if (!grainTile && typeof document !== 'undefined') {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 128;
    var g = grainTile.getContext('2d');
    var img = g.createImageData(128, 128);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  return grainTile ? ctx.createPattern(grainTile, 'repeat') : null;
}

export function drawOverlays(ctx, w, h, c, frame) {
  overlayPlan(c).forEach(function (o) {
    ctx.save();
    ctx.filter = 'none';
    if (o.kind === 'wash') {
      ctx.globalCompositeOperation = o.mode;
      ctx.fillStyle = 'rgba(' + o.color + ',' + o.alpha + ')';
      ctx.fillRect(0, 0, w, h);
    } else if (o.kind === 'vignette') {
      var g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,' + o.alpha + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (o.kind === 'grain') {
      var p = grain(ctx);
      if (p) {
        ctx.globalAlpha = o.alpha;
        ctx.globalCompositeOperation = 'overlay';
        ctx.translate((frame * 37) % 128, (frame * 53) % 128);
        ctx.fillStyle = p;
        ctx.fillRect(-128, -128, w + 256, h + 256);
      }
    }
    ctx.restore();
  });
}

// getTrack() → the current raw camera track (it can change on a device
// switch); getControls() → the current look. Returns { track, stop }.
export function createLookPipeline(getTrack, getControls, opts) {
  var fps = (opts && opts.fps) || 30;
  var video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.autoplay = true;
  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext('2d');
  var bound = null;
  var frame = 0;
  var stopped = false;
  function bind() {
    var t = getTrack();
    if (t && t !== bound) {
      bound = t;
      video.srcObject = new MediaStream([t]);
      video.play().catch(function () {});
      var st = t.getSettings ? t.getSettings() : {};
      canvas.width = st.width || 1280;
      canvas.height = st.height || 720;
    }
  }
  bind();
  // A timer, not requestAnimationFrame: rAF stops in background tabs, which
  // would freeze your camera for viewers when you switch tabs.
  var timer = setInterval(function () {
    if (stopped) return;
    if (frame % fps === 0) bind();
    frame += 1;
    if (video.readyState < 2) return;
    var c = getControls();
    ctx.filter = lookFilter(c);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    drawOverlays(ctx, canvas.width, canvas.height, c, frame);
  }, Math.round(1000 / fps));
  var stream = canvas.captureStream(fps);
  return {
    track: stream.getVideoTracks()[0],
    stop: function () {
      stopped = true;
      clearInterval(timer);
      stream.getTracks().forEach(function (t) { t.stop(); });
      video.srcObject = null;
    }
  };
}

var STORE = 'sw_camera_look';
export function loadLook() {
  try { return sanitize(JSON.parse(localStorage.getItem(STORE) || 'null')); } catch (e) { return neutral(); }
}
export function saveLook(c) {
  try { localStorage.setItem(STORE, JSON.stringify(sanitize(c))); } catch (e) { /* private mode */ }
}
