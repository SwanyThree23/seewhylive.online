// Pure helpers for the tip jar page (/tipjar/<username>), testable without a browser.

var NAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

// loc: window.location-like { pathname, search }.
export function parseTipJar(loc) {
  var parts = String(loc.pathname || '').split('/');
  var q = new URLSearchParams(loc.search || '');
  var username = parts[1] === 'tipjar' && parts[2] ? decodeURIComponent(parts[2]) : (q.get('u') || '');
  if (!NAME_RE.test(username)) username = '';
  var session = q.get('tip_session') || '';
  return {
    username: username,
    // Light page for light sites; dark is the default.
    theme: q.get('theme') === 'light' ? 'light' : 'dark',
    // Preset amounts in dollars, checked again by the server: "3,5,10".
    amounts: (q.get('amounts') || '').replace(/[^0-9.,]/g, '').slice(0, 40),
    // compact=1: amounts and the button only (no note fields), for short frames.
    compact: q.get('compact') === '1',
    session: SESSION_RE.test(session) ? session : '',
    cancelled: q.get('tip') === 'cancel'
  };
}

export function dollars(cents) {
  var d = cents / 100;
  return '$' + (d % 1 ? d.toFixed(2) : String(d));
}

// "$4.50" / "4.5" → 450, or 0 when it isn't a usable amount.
export function centsFrom(text, min, max) {
  var n = Number(String(text || '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n)) return 0;
  var c = Math.round(n * 100);
  return c >= min && c <= max ? c : 0;
}
