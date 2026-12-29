import { useEffect, useRef } from 'react';

// 🎵 Voice visualizer for a stage tile whose camera is off: moves with that
// person's real sound (the tile's own analyser), in the style they picked.
// With "reduce motion" on, it is a calm level meter that updates a few times
// a second instead of animating every frame.
export var VIZ_STYLES = [
  ['ring', '◎ Ring'], ['bars', '▮▮ Bars'], ['wave', '〰 Wave'],
  ['radial', '✺ Radial'], ['grid', '▦ Grid'], ['glow', '● Glow'],
];
var KEY = 'sw_viz';
export function myViz() { try { var v = localStorage.getItem(KEY); return VIZ_STYLES.some(function(x) { return x[0] === v; }) ? v : 'ring'; } catch (e) { return 'ring'; } }
export function saveViz(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

// Pure drawing, so the same picture can be checked without a microphone.
// freq: 0..255 per bin; level: 0..1; t: seconds.
export function drawViz(ctx, w, h, style, freq, level, color, t) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color; ctx.strokeStyle = color;
  var cx = w / 2, cy = h / 2, r0 = Math.min(w, h) * 0.24, n = freq.length;
  var bin = function(i, count) { return (freq[Math.floor(i * n / count)] || 0) / 255; };
  if (style === 'bars') {
    var B = 16, gap = 2, bw = (w * 0.8 - gap * (B - 1)) / B, x0 = w * 0.1;
    for (var i = 0; i < B; i++) {
      var bh = Math.max(3, bin(i, B) * h * 0.7);
      ctx.globalAlpha = 0.85; roundRect(ctx, x0 + i * (bw + gap), h * 0.85 - bh, bw, bh, Math.min(4, bw / 2)); ctx.fill();
    }
  } else if (style === 'wave') {
    ctx.lineWidth = 2; ctx.globalAlpha = 0.9; ctx.beginPath();
    for (var x = 0; x <= w; x += 3) {
      var k = x / w, a = bin(k * 0.6, 1) * 0.6 + level * 0.6;
      var y = cy + Math.sin(k * Math.PI * 4 + t * 4) * a * h * 0.3 * Math.sin(k * Math.PI);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (style === 'radial') {
    var R = 32; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.globalAlpha = 0.85;
    for (var j = 0; j < R; j++) {
      var ang = j / R * Math.PI * 2 - Math.PI / 2, len = 4 + bin(j % (R / 2), R / 2) * r0 * 0.9;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * (r0 + 3), cy + Math.sin(ang) * (r0 + 3));
      ctx.lineTo(cx + Math.cos(ang) * (r0 + 3 + len), cy + Math.sin(ang) * (r0 + 3 + len)); ctx.stroke();
    }
  } else if (style === 'grid') {
    var C = 8, Rw = 5, cw = w * 0.8 / C, ch = h * 0.6 / Rw;
    for (var c = 0; c < C; c++) {
      var lit = Math.round(bin(c, C) * Rw);
      for (var rr = 0; rr < Rw; rr++) {
        ctx.globalAlpha = rr < lit ? 0.9 : 0.12;
        roundRect(ctx, w * 0.1 + c * cw + 1, h * 0.8 - (rr + 1) * ch + 1, cw - 2, ch - 2, 2); ctx.fill();
      }
    }
  } else if (style === 'glow') {
    var g = ctx.createRadialGradient(cx, cy, r0 * 0.5, cx, cy, r0 * (1.3 + level * 1.6));
    g.addColorStop(0, color); g.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.25 + level * 0.6; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  } else { // ring
    ctx.lineWidth = 2;
    for (var q = 0; q < 3; q++) {
      ctx.globalAlpha = Math.max(0, 0.7 - q * 0.22) * (0.3 + level);
      ctx.beginPath(); ctx.arc(cx, cy, r0 + 4 + q * 7 + level * r0 * 0.6 * (q + 1) / 3, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export default function VoiceViz(props) {
  var ref = useRef(null);
  var styleRef = useRef(props.style); styleRef.current = props.style;
  var mutedRef = useRef(props.muted); mutedRef.current = props.muted;
  useEffect(function() {
    var cv = ref.current; if (!cv) return;
    var ctx = cv.getContext('2d'); if (!ctx) return;
    var color = getComputedStyle(cv).color || '#c9a227';
    var calm = reduced(), raf = 0, timer = 0, freq = new Uint8Array(64), time = new Uint8Array(256);
    var frame = function() {
      var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var an = props.analyserRef && props.analyserRef.current, level = 0;
      if (an && !mutedRef.current) {
        if (freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount);
        if (time.length !== an.fftSize) time = new Uint8Array(an.fftSize);
        an.getByteFrequencyData(freq); an.getByteTimeDomainData(time);
        var s = 0; for (var i = 0; i < time.length; i++) { var v = (time[i] - 128) / 128; s += v * v; }
        level = Math.min(1, Math.sqrt(s / time.length) * 6);
      } else freq.fill(0);
      // Reduce motion: one plain level bar, no movement in between.
      drawViz(ctx, w, h, calm ? 'bars' : styleRef.current, freq, level, color, performance.now() / 1000);
    };
    if (calm) timer = setInterval(frame, 250);
    else { var loop = function() { frame(); raf = requestAnimationFrame(loop); }; loop(); }
    return function() { cancelAnimationFrame(raf); clearInterval(timer); };
  }, []);
  return <canvas ref={ref} data-testid="voice-viz" data-style={props.style} aria-hidden="true"
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', color: props.color, pointerEvents: 'none' }} />;
}
