// Moment feed events for clip insights (server/lib/clipInsights.js).
// Views count after the moment has been on screen and playing for 3 seconds.
export var VIEW_AFTER_MS = 3000;

function token() {
  try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; }
}

// A random per-browser id so guests' views can be told apart without
// storing anything personal. Never sent anywhere except the events call.
export function anonId() {
  try {
    var id = localStorage.getItem('sw_anon_id');
    if (id && /^[A-Za-z0-9_-]{8,64}$/.test(id)) return id;
    var bytes = new Uint8Array(12);
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(bytes) : bytes.forEach(function(_, i) { bytes[i] = Math.floor(Math.random() * 256); });
    id = Array.prototype.map.call(bytes, function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    localStorage.setItem('sw_anon_id', id);
    return id;
  } catch (e) { return ''; }
}

function headers() {
  var h = { 'Content-Type': 'application/json' };
  var t = token();
  if (t) h.Authorization = 'Bearer ' + t;
  return h;
}

export function signedIn() { return !!token(); }

export function sendClipEvent(markerId, kind) {
  if (!markerId) return Promise.resolve(null);
  return fetch('/api/moments/' + encodeURIComponent(markerId) + '/event', {
    method: 'POST', headers: headers(), body: JSON.stringify({ kind: kind, anonId: anonId() }), keepalive: true
  }).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
}

export function setClipLike(markerId, on) {
  return fetch('/api/moments/' + encodeURIComponent(markerId) + '/like', {
    method: 'POST', headers: headers(), body: JSON.stringify({ on: !!on })
  }).then(function(r) { return r.json().then(function(d) { return r.ok ? d : Promise.reject(new Error(d.error || 'failed')); }); });
}

export function fetchClipLikes(ids) {
  if (!ids || !ids.length) return Promise.resolve({});
  return fetch('/api/moments/likes?ids=' + ids.slice(0, 50).map(encodeURIComponent).join(','), { headers: headers() })
    .then(function(r) { return r.ok ? r.json() : { likes: {} }; })
    .then(function(d) { return d.likes || {}; })
    .catch(function() { return {}; });
}

// "1.2K" style counts for the feed's buttons.
export function shortCount(n) {
  n = Number(n) || 0;
  if (n < 1000) return String(n);
  if (n < 10000) return (Math.floor(n / 100) / 10).toString().replace(/\.0$/, '') + 'K';
  if (n < 1e6) return Math.floor(n / 1000) + 'K';
  return (Math.floor(n / 1e5) / 10).toString().replace(/\.0$/, '') + 'M';
}

// Insights helpers (components/ClipInsights.jsx).
export function money(cents) {
  var c = Math.max(0, Math.round(Number(cents) || 0));
  return '$' + (c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function clipName(c) {
  if (!c) return 'Moment';
  if (c.label) return c.label;
  var mm = Math.floor((c.offset || 0) / 60), ss = (c.offset || 0) % 60;
  var at = (mm >= 60 ? Math.floor(mm / 60) + ':' + ('0' + (mm % 60)).slice(-2) : String(mm)) + ':' + ('0' + ss).slice(-2);
  return 'Moment at ' + at;
}

// Replay opens per 100 views: how often a clip pulls people into the full replay.
export function pullRate(c) {
  if (!c || !c.views) return null;
  return Math.round(100 * Math.min(c.opens || 0, c.views) / c.views);
}
