/* Light / dark appearance. index.html applies the saved choice before first paint;
   this module changes it at runtime and keeps every open tab in step. */
import { useEffect, useState } from 'react';

var KEY = 'sw_theme';
var META = { light: '#FBF7F0', dark: '#2B241C' };

export function getTheme() {
  try {
    var v = localStorage.getItem(KEY);
    if (v) return v === 'dark' ? 'dark' : 'light';
  } catch (e) {}
  // Nothing saved: index.html picked one (the store app follows the system theme).
  try {
    var h = document.documentElement;
    if (h.getAttribute('data-app') === 'store' && h.getAttribute('data-theme') === 'dark') return 'dark';
  } catch (e) {}
  return 'light';
}

function apply(t) {
  document.documentElement.setAttribute('data-theme', t);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', META[t]);
  window.dispatchEvent(new CustomEvent('sw-theme', { detail: t }));
}

export function setTheme(t) {
  t = t === 'dark' ? 'dark' : 'light';
  try { localStorage.setItem(KEY, t); } catch (e) {}
  apply(t);
}

export function useTheme() {
  var [t, setT] = useState(getTheme);
  useEffect(function () {
    function onLocal(e) { setT(e.detail); }
    function onStorage(e) { if (e.key === KEY) { var v = getTheme(); apply(v); setT(v); } }
    window.addEventListener('sw-theme', onLocal);
    window.addEventListener('storage', onStorage);
    return function () { window.removeEventListener('sw-theme', onLocal); window.removeEventListener('storage', onStorage); };
  }, []);
  return [t, setTheme];
}
