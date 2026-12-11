// Pure helpers for the watch-link share row (WatchLinkShare.jsx).
// Expiring links are signed audience tokens from POST /api/embed/token
// (server/index.js); "never" is the plain /embed/<room> link.

export var EXPIRY_OPTIONS = [
  { id: '24h', label: '24 hours', hours: 24 },
  { id: '7d', label: '7 days', hours: 168 },
  { id: 'never', label: 'Never', hours: null },
];

export function expiryHours(id) {
  var o = EXPIRY_OPTIONS.find(function (x) { return x.id === id; });
  return o ? o.hours : null;
}

function escAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// A responsive 16:9 iframe for site embeds.
export function iframeSnippet(url, title) {
  return '<iframe src="' + escAttr(url) + '" title="' + escAttr(title || 'SeeWhy LIVE stream') + '"' +
    ' width="640" height="360" style="border:0;width:100%;height:auto;aspect-ratio:16/9"' +
    ' allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
}

export function qrFileName(roomId) {
  var short = String(roomId || 'stream').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'stream';
  return 'seewhy-live-' + short + '-qr.png';
}

// "Expires Dec 12, 10:15" for a link that expires; "" for one that doesn't.
export function expiryNote(expiresAt, locale) {
  if (!expiresAt) return '';
  try {
    return 'Expires ' + new Date(expiresAt).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return 'Expires ' + new Date(expiresAt).toISOString();
  }
}
