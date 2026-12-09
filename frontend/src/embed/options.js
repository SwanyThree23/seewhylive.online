// Pure helpers for the embed player (kept separate so they can be tested
// without a browser).

var ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;

// loc: window.location-like { pathname, search }.
export function parseOptions(loc) {
  var parts = String(loc.pathname || '').split('/');
  // /embed/<roomId>  (also /embed.html?room=<id> for local dev)
  var q = new URLSearchParams(loc.search || '');
  var roomId = parts[1] === 'embed' && parts[2] ? decodeURIComponent(parts[2]) : (q.get('room') || '');
  if (!ROOM_RE.test(roomId)) roomId = '';
  var autoplay = q.get('autoplay') !== '0';
  return {
    roomId: roomId,
    token: (q.get('t') || '').replace(/[^A-Za-z0-9._-]/g, ''),
    autoplay: autoplay,
    // Autoplay with sound is usually refused, so muted is the default.
    muted: q.get('muted') !== '0',
    controls: q.get('controls') !== '0',
    latency: q.get('latency') === 'low' ? 'low' : 'normal'
  };
}

// Commands are accepted from the parent page; when the token is bound to a
// site, only from that site.
export function sameOriginOk(boundOrigin, origin) {
  return !boundOrigin || boundOrigin === origin;
}
