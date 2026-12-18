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
    latency: q.get('latency') === 'low' ? 'low' : 'normal',
    // The host's own preview in the studio: not counted as a viewer.
    preview: q.get('preview') === '1',
    // Read-only chat panel (toggle button). chat=0 hides it; chat=open starts open.
    chat: q.get('chat') === '0' ? 'off' : (q.get('chat') === 'open' ? 'open' : 'closed')
  };
}

// Commands are accepted from the parent page; when the token is bound to a
// site, only from that site.
export function sameOriginOk(boundOrigin, origin) {
  return !boundOrigin || boundOrigin === origin;
}

// Link-viewer heartbeat (server/lib/linkViewers.js): anonymous by design.
export function deviceKind(ua, touchPoints) {
  ua = String(ua || '');
  if (/smart-?tv|googletv|appletv|crkey|roku|tizen|webos|bravia/i.test(ua)) return 'tv';
  if (/ipad|tablet|kindle|silk|playbook/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1)) return 'tablet';
  if (/android/i.test(ua) && !/mobile/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/i.test(ua)) return 'phone';
  return 'desktop';
}

// The site the player is framed on, or null when the link was opened directly.
export function viaSite(referrer, selfOrigin, framed) {
  if (!framed || !referrer) return null;
  try {
    var o = new URL(referrer).origin;
    return o === selfOrigin ? null : o;
  } catch (e) { return null; }
}

// 16 random hex bytes' worth of id, per tab.
export function newViewerId(cryptoObj) {
  var a = new Uint8Array(12);
  if (cryptoObj && cryptoObj.getRandomValues) cryptoObj.getRandomValues(a);
  else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.prototype.map.call(a, function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}

// Waiting-screen countdown: "Starts in 2d 3h", "Starts in 1:02:03",
// "Starts in 04:05", "Starting soon" once the time has come, "" for none.
export function countdownText(startsAt, now) {
  if (!startsAt) return '';
  var s = Math.floor((startsAt - now) / 1000);
  if (s <= 0) return 'Starting soon';
  function two(n) { return (n < 10 ? '0' : '') + n; }
  var d = Math.floor(s / 86400);
  var h = Math.floor((s % 86400) / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  if (d >= 1) return 'Starts in ' + d + 'd ' + h + 'h';
  if (h >= 1) return 'Starts in ' + h + ':' + two(m) + ':' + two(sec);
  return 'Starts in ' + two(m) + ':' + two(sec);
}

// "Just you so far" / "2 people waiting" / "12 people waiting".
export function lobbyText(count) {
  if (!count || count < 1) return '';
  if (count === 1) return 'Just you so far';
  return count + ' people waiting';
}

// Header line for the embed chat: "🎤 2 on stage · 👁 14 watching".
export function splitText(stage, watching) {
  var parts = [];
  if (stage > 0) parts.push('🎤 ' + stage + ' on stage');
  parts.push('👁 ' + (watching || 0) + ' watching');
  return parts.join(' · ');
}
