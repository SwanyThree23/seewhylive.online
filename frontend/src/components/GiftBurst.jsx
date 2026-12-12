import React, { useEffect, useRef, useState } from 'react';
import { createGiftQueue, onGift, DURATION_MS, burstLabel } from '../giftFx';

// The stage moment when a fan sends a gift. Pointer-events none: it never
// blocks the stage. Reduced motion: a still banner instead of movement.

var CSS = [
  '@keyframes swg-rise{0%{transform:translate(-50%,40%) scale(.6);opacity:0}15%{opacity:1;transform:translate(-50%,0) scale(1.08)}25%{transform:translate(-50%,0) scale(1)}80%{opacity:1}100%{transform:translate(-50%,-60%) scale(1);opacity:0}}',
  '@keyframes swg-pop{0%{transform:translate(-50%,-50%) scale(.3);opacity:0}20%{transform:translate(-50%,-50%) scale(1.25);opacity:1}35%{transform:translate(-50%,-50%) scale(1)}85%{opacity:1}100%{transform:translate(-50%,-50%) scale(1.1);opacity:0}}',
  '@keyframes swg-spark{0%{transform:translate(0,0) scale(.4);opacity:0}15%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1);opacity:0}}',
  '@keyframes swg-fall{0%{transform:translateY(-15%) rotate(0);opacity:0}10%{opacity:1}100%{transform:translateY(115%) rotate(var(--r));opacity:.9}}',
  '@keyframes swg-banner{0%{opacity:0}10%{opacity:1}85%{opacity:1}100%{opacity:0}}',
].join('');

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}

// Deterministic spread so renders don't reshuffle.
function sparks(n, seed) {
  var out = [];
  for (var i = 0; i < n; i++) {
    var a = (i / n) * Math.PI * 2 + seed;
    var r = 90 + ((i * 37) % 60);
    out.push({ dx: Math.round(Math.cos(a) * r) + 'px', dy: Math.round(Math.sin(a) * r) + 'px', d: (i % 5) * 60 });
  }
  return out;
}

export default function GiftBurst() {
  var qRef = useRef(null);
  if (!qRef.current) qRef.current = createGiftQueue();
  var [burst, setBurst] = useState(null);
  var [, setTick] = useState(0); // re-render when a combo bumps the count
  var timer = useRef(null);
  var still = reducedMotion();

  useEffect(function () {
    var q = qRef.current;
    function playNext() {
      var b = q.next(); // null when the queue is empty: nothing playing
      setBurst(b ? Object.assign({}, b) : null);
      if (b) timer.current = setTimeout(playNext, still ? 2600 : DURATION_MS[b.tier]);
    }
    var off = onGift(function (g) {
      var r = q.push(g);
      if (!q.playing()) playNext();
      else if (r === 'combo') { setBurst(Object.assign({}, q.playing())); setTick(function (t) { return t + 1; }); }
    });
    return function () { off(); clearTimeout(timer.current); };
  }, [still]);

  if (!burst) return null;
  var label = burstLabel(burst);
  var dur = (still ? 2600 : DURATION_MS[burst.tier]) + 'ms';
  var size = burst.tier === 'big' ? 'clamp(96px,22vw,180px)' : burst.tier === 'medium' ? 'clamp(72px,15vw,120px)' : 'clamp(52px,10vw,80px)';

  return (
    <div aria-hidden="false" data-testid="gift-burst" data-tier={burst.tier} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30, overflow: 'hidden' }}>
      <style>{CSS}</style>
      <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{label}</div>

      {!still && burst.tier === 'big' && Array.from({ length: 18 }).map(function (_, i) {
        return <span key={burst.key + 'f' + i} style={{ position: 'absolute', top: 0, left: ((i * 53) % 100) + '%', fontSize: 'clamp(22px,4vw,36px)', animation: 'swg-fall ' + (2200 + (i % 4) * 500) + 'ms ' + ((i % 6) * 220) + 'ms ease-in both', '--r': ((i % 2 ? 1 : -1) * (90 + i * 20)) + 'deg' }}>{burst.emoji}</span>;
      })}

      {!still && (
        <div key={burst.key} style={{ position: 'absolute', left: '50%', top: burst.tier === 'small' ? '52%' : '44%', fontSize: size, lineHeight: 1, filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.55))', animation: (burst.tier === 'small' ? 'swg-rise ' : 'swg-pop ') + dur + ' ease-out both' }}>
          {burst.emoji}
          {burst.tier !== 'small' && sparks(burst.tier === 'big' ? 14 : 10, burst.count).map(function (s, i) {
            return <span key={i} style={{ position: 'absolute', left: '40%', top: '40%', width: 8, height: 8, borderRadius: 4, background: i % 2 ? '#d4af37' : '#FF2D78', animation: 'swg-spark 900ms ' + (180 + s.d) + 'ms ease-out both', '--dx': s.dx, '--dy': s.dy }} />;
          })}
        </div>
      )}

      <div key={burst.key + 'l' + burst.count} style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', maxWidth: '90%', padding: '8px 14px', borderRadius: 999, background: 'rgba(14,12,9,.82)', border: '1px solid rgba(212,175,55,.5)', color: '#fff', font: '700 clamp(13px,2.4vw,17px) "Barlow Condensed", system-ui, sans-serif', letterSpacing: '.03em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', animation: 'swg-banner ' + dur + ' ease both' }}>
        <span style={{ color: '#d4af37' }}>{burst.from}</span> sent {burst.emoji} {burst.name}{burst.count > 1 ? <b style={{ color: '#FF2D78' }}> ×{burst.count}</b> : null}
      </div>
    </div>
  );
}
