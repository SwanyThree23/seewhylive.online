// Picks the replay to feature on Discover after a broadcast ends, and the
// small formatting the card needs. Pure, so it can be tested in Node.

export var FRESH_HOURS = 72;

function toMs(v) {
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  var t = Date.parse(v || '');
  return isNaN(t) ? 0 : t;
}

// The newest public replay that can play and is under FRESH_HOURS old.
export function pickJustEnded(vods, nowMs) {
  var now = nowMs || Date.now();
  var list = (vods || []).filter(function(v) {
    var at = toMs(v && v.created_at);
    return v && v.playback_url && /^https:\/\//.test(v.playback_url) && v.stream_id && v.duration_seconds > 0 &&
      at > 0 && at <= now + 60000 && now - at <= FRESH_HOURS * 3600000;
  });
  list.sort(function(a, b) { return toMs(b.created_at) - toMs(a.created_at); });
  return list[0] || null;
}

// The window the server matches the broadcast against (unix seconds).
export function windowOf(vod) {
  var from = Math.floor(toMs(vod.created_at) / 1000);
  return { from: from, to: from + Math.max(1, Math.floor(vod.duration_seconds)) };
}

export function fmtLength(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  var two = function(n) { return (n < 10 ? '0' : '') + n; };
  return h ? h + ':' + two(m) + ':' + two(s) : m + ':' + two(s);
}

export function fmtCount(n) {
  n = n || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

// "Tonight", "Yesterday" or "Sat 12 Dec".
export function whenText(createdAt, nowMs) {
  var d = new Date(toMs(createdAt)); var now = new Date(nowMs || Date.now());
  var day = function(x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
  var diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function replayLink(origin, vod) {
  return origin + '/?vod=' + encodeURIComponent(vod.id);
}
