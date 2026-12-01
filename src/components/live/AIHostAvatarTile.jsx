import React, { useEffect, useRef } from 'react';

var GOLD = '#FFB800';
var CRIMSON = '#FF1564';

/**
 * Faceless AI host avatar. A glowing orb whose mouth bars are driven by the
 * AI host's speech (mouthRef from useAIHost), so the avatar lip-syncs to TTS.
 */
export default function AIHostAvatarTile({ mouthRef, speaking, thinking }) {
  var canvasRef = useRef(null);
  var liveRef = useRef({ speaking: speaking, thinking: thinking });
  liveRef.current.speaking = speaking;
  liveRef.current.thinking = thinking;
  var mouth = useRef(mouthRef);
  mouth.current = mouthRef;

  useEffect(function() {
    var canvas = canvasRef.current;
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var box = canvas.parentElement;
    var frame = null;
    var t = 0;

    function resize() {
      if (!box) return;
      var w = box.clientWidth || 300;
      var h = box.clientHeight || 300;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    var observer = null;
    if (window.ResizeObserver && box) {
      observer = new window.ResizeObserver(resize);
      observer.observe(box);
    }

    function paint() {
      frame = requestAnimationFrame(paint);
      t += 0.016;
      var w = box ? box.clientWidth : 0;
      var h = box ? box.clientHeight : 0;
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);

      var cx = w / 2;
      var cy = h / 2;
      var radius = Math.min(w, h) * 0.24;
      var bars = (mouth.current && mouth.current.current) || [];
      var isLive = liveRef.current.speaking;

      // Volumetric glow
      var glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 2.4);
      glow.addColorStop(0, isLive ? 'rgba(255,21,100,0.4)' : 'rgba(255,21,100,0.2)');
      glow.addColorStop(1, 'rgba(255,21,100,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Rotating hairline rings
      for (var r = 0; r < 3; r++) {
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,184,0,' + (0.24 - r * 0.06) + ')';
        ctx.lineWidth = 1;
        ctx.setLineDash([6 + r * 4, 14 + r * 6]);
        ctx.lineDashOffset = (t * (12 + r * 8)) % 360;
        ctx.arc(cx, cy, radius * (1.28 + r * 0.26), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Orb body
      var body = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.35, radius * 0.1, cx, cy, radius);
      body.addColorStop(0, 'rgba(54,28,20,1)');
      body.addColorStop(1, 'rgba(11,7,10,1)');
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,184,0,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Mouth bars
      var count = bars.length || 12;
      var barW = radius * 0.1;
      var gap = radius * 0.055;
      var totalW = count * barW + (count - 1) * gap;
      var startX = cx - totalW / 2;
      for (var i = 0; i < count; i++) {
        var level = bars[i] == null ? 0.08 : bars[i];
        var barH = Math.max(radius * 0.06, radius * 0.62 * level);
        var x = startX + i * (barW + gap);
        var grad = ctx.createLinearGradient(0, cy - radius * 0.35, 0, cy + radius * 0.35);
        grad.addColorStop(0, GOLD);
        grad.addColorStop(1, CRIMSON);
        ctx.fillStyle = grad;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, cy - barH / 2, radius * 0.1, barH, radius * 0.05);
        else ctx.rect(x, cy - barH / 2, radius * 0.1, barH);
        ctx.fill();
      }

      // Listening pulse dot
      ctx.beginPath();
      ctx.fillStyle = isLive ? CRIMSON : GOLD;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.arc(cx, cy + radius * 1.42, radius * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    frame = requestAnimationFrame(paint);

    return function() {
      if (frame) cancelAnimationFrame(frame);
      if (observer) observer.disconnect();
    };
  }, []);

  return (
    <div style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}