// Sends browser errors to our own server (POST /api/errors, server/lib/errorTracker.js).
// At most 8 a page load, the same error once, nothing while offline. The
// server scrubs keys, emails and query strings; we also send only the path
// of the page, never its query string or hash.
var sent = 0;
var seen = {};
var RELEASE = (typeof __APP_RELEASE__ !== 'undefined' && __APP_RELEASE__) || '';

function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }

export function reportError(err, kind) {
  try {
    if (sent >= 8 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    var message = String((err && (err.message || err.reason)) || err || '').slice(0, 300);
    if (!message) return;
    // Noise we can't act on: extensions, cross-origin scripts, cancelled loads.
    if (/^Script error\.?$|ResizeObserver loop|chrome-extension:|moz-extension:|AbortError|The user aborted/i.test(message)) return;
    var key = message + '|' + kind;
    if (seen[key]) return;
    seen[key] = 1;
    sent++;
    var body = JSON.stringify({ message: message, stack: String((err && err.stack) || '').slice(0, 2000), kind: kind || 'Error',
      where: window.location.pathname, release: RELEASE });
    var t = token();
    fetch('/api/errors', { method: 'POST', keepalive: true, headers: Object.assign({ 'Content-Type': 'application/json' }, t ? { Authorization: 'Bearer ' + t } : {}), body: body }).catch(function() {});
  } catch (e) { /* never break the page over a report */ }
}

export function installErrorReporter() {
  if (typeof window === 'undefined' || window.__swErrInstalled) return;
  window.__swErrInstalled = true;
  window.addEventListener('error', function(e) {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) return; // a failed image/script load
    reportError(e.error || { message: e.message, stack: e.filename ? 'at ' + e.filename + ':' + e.lineno + ':' + e.colno : '' }, 'window.error');
  });
  window.addEventListener('unhandledrejection', function(e) {
    var r = e && e.reason;
    reportError(r instanceof Error ? r : { message: typeof r === 'string' ? r : 'Unhandled promise rejection' }, 'unhandledrejection');
  });
}
