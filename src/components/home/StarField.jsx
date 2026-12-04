import React, { useEffect, useRef } from 'react';

export default function StarField({ count = 120 }) {
  var canvasRef = useRef(null);

  useEffect(function() {
    var canvas = canvasRef.current;
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var raf;

    var resize = function() {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    var stars = Array.from({ length: count }, function() { return ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.4 + 0.2,
      speed: Math.random() * 0.00012 + 0.00003,
      opacity: Math.random() * 0.7 + 0.2,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: Math.random() * 0.02 + 0.005,
    }); });

    var draw = function() {
      var { width: w, height: h } = canvas;
      ctx.clearRect(0, 0, w, h);

      stars.forEach(function(s) {
        s.pulse += s.pulseSpeed;
        var opacity = s.opacity * (0.6 + 0.4 * Math.sin(s.pulse));
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${opacity})`;
        ctx.fill();

        // Gold stars (rare)
        if (s.r > 1.2) {
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.r * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,184,0,${opacity * 0.15})`;
          ctx.fill();
        }
      });

      raf = requestAnimationFrame(draw);
    };
    draw();

    return function() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [count]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ opacity: 0.8 }}
    />
  );
}