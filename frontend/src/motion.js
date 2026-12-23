// Small, purposeful motion shared across the app. CSS only. Everything here
// is off for people who ask their device for less motion.
//   shake: a value hit a limit.  flip: a ticket turns into its confirmation.
//   burst: rays behind a checkmark when something is done.  pop: a number changed.
var CSS =
  '@keyframes sw-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}' +
  '@keyframes sw-flip{0%{transform:perspective(900px) rotateY(-90deg);opacity:0}60%{opacity:1}100%{transform:perspective(900px) rotateY(0);opacity:1}}' +
  '@keyframes sw-burst{0%{transform:scale(.2);opacity:.9}100%{transform:scale(1.6);opacity:0}}' +
  '@keyframes sw-check{0%{transform:scale(0)}70%{transform:scale(1.15)}100%{transform:scale(1)}}' +
  '@keyframes sw-pop{0%{transform:translateY(40%);opacity:0}100%{transform:translateY(0);opacity:1}}' +
  '.sw-shake{animation:sw-shake .38s ease-in-out}' +
  '.sw-flip{animation:sw-flip .55s cubic-bezier(.2,.8,.2,1) both;transform-origin:50% 50%;backface-visibility:hidden}' +
  '.sw-pop{display:inline-block;animation:sw-pop .28s ease-out both}' +
  '.sw-okmark{position:relative;display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:var(--gold);color:var(--on-gold);font-size:28px;font-weight:800;animation:sw-check .45s cubic-bezier(.2,.8,.2,1) both}' +
  '.sw-okmark.sm{width:22px;height:22px;font-size:13px}' +
  '.sw-okmark::before{content:"";position:absolute;inset:-14px;border-radius:50%;background:repeating-conic-gradient(rgba(var(--gold-rgb),.55) 0 6deg,transparent 6deg 30deg);animation:sw-burst .7s ease-out .1s both;z-index:-1}' +
  '.sw-okmark.sm::before{inset:-7px}' +
  '@media (prefers-reduced-motion: reduce){.sw-shake,.sw-flip,.sw-pop,.sw-okmark{animation:none!important}.sw-okmark::before{display:none}}';

export function ensureMotion() {
  if (typeof document === 'undefined' || document.getElementById('sw-motion-kit')) return;
  var s = document.createElement('style');
  s.id = 'sw-motion-kit';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}

// Shake an element once (restarts if it's already shaking).
export function shake(el) {
  if (!el || reducedMotion()) return;
  ensureMotion();
  el.classList.remove('sw-shake');
  void el.offsetWidth;   // restart the animation
  el.classList.add('sw-shake');
  setTimeout(function () { el.classList.remove('sw-shake'); }, 420);
}
