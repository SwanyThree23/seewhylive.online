// Store app detection. The native-look changes (floating tab bar, per-tab
// history, back header, transitions, overscroll, selection, larger type and
// tap targets, bottom-sheet pickers) apply ONLY inside the store app. The
// website in desktop and phone browsers stays exactly as it is.
//
// Inside the app: Capacitor injects window.Capacitor before the page runs,
// and the app appends "SeeWhyApp" to its user agent (capacitor.config:
// appendUserAgent). For QA in a browser, ?app=store turns it on for that tab
// only (sessionStorage), ?app=web turns it off.
//
// index.html runs the same check before first paint and sets
// <html data-app="store">; every store-only CSS rule is scoped to it.

export function detectStoreApp(win) {
  var w = win || (typeof window !== 'undefined' ? window : null);
  if (!w) return false;
  try {
    var cap = w.Capacitor;
    if (cap && (typeof cap.isNativePlatform !== 'function' || cap.isNativePlatform())) return true;
  } catch (e) {}
  try { if (/\bSeeWhyApp\b/.test(String((w.navigator && w.navigator.userAgent) || ''))) return true; } catch (e) {}
  try {
    var m = /[?&]app=(store|web)\b/.exec(String((w.location && w.location.search) || ''));
    if (m) { w.sessionStorage.setItem('sw_app_preview', m[1]); }
    return w.sessionStorage.getItem('sw_app_preview') === 'store';
  } catch (e) { return false; }
}

var _cached = null;
export function isStoreApp() {
  if (_cached === null) {
    _cached = typeof document !== 'undefined' && document.documentElement.getAttribute('data-app') === 'store'
      ? true : detectStoreApp();
  }
  return _cached;
}
