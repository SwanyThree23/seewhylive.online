// Display helpers for the Control Room's crew-only platform alert feed
// (GET /api/relay-alerts, server/lib/relayAlerts.js).

export function timeAgo(at, now) {
  var s = Math.max(0, Math.round(((now || Date.now()) - at) / 1000));
  if (s < 45) return 'just now';
  var m = Math.round(s / 60);
  if (m < 60) return m + ' min ago';
  var h = Math.round(m / 60);
  return h + ' h ago';
}

// "3 restarts" / "1 restart" / "stopped" for one platform row.
export function groupNote(g, state) {
  if (!g.restarts) return state === 'stopped' ? 'stopped' : 'reconnecting';
  return g.restarts + (g.restarts === 1 ? ' restart' : ' restarts');
}

// Amber while recovering, grey once stopped, green only for "back on air".
export var TONE = {
  recovering: { color: '#E8A33A', bg: 'rgba(232,163,58,0.08)', border: 'rgba(232,163,58,0.35)', label: 'Reconnecting' },
  stopped: { color: 'rgba(255,255,255,0.65)', bg: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.18)', label: 'Stopped' },
  recovered: { color: '#6DBF7E' }
};

export function feedIsQuiet(feed) {
  return !feed || ((!feed.open || !feed.open.length) && (!feed.recent || !feed.recent.length));
}
