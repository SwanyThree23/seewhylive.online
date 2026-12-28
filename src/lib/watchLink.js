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

// ── Link viewers (GET /api/embed/viewers/<room>, server/lib/linkViewers.js) ──
var TINTS = ['#FF2D78', '#d4af37', '#7FB2FF', '#B98CFF', '#4FD1C5', '#F6AD55'];
export function viewerTint(n) {
  return TINTS[(Math.abs(Number(n) || 0)) % TINTS.length];
}

// 42_000 -> "under a minute", 754_000 -> "12 min", 4_000_000 -> "1 h 6 min"
export function watchingFor(ms) {
  var m = Math.floor((Number(ms) || 0) / 60000);
  if (m < 1) return 'under a minute';
  if (m < 60) return m + ' min';
  var h = Math.floor(m / 60);
  return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
}

var DEVICE_WORDS = { phone: 'on a phone', tablet: 'on a tablet', desktop: 'on a computer', tv: 'on a TV' };
export function viewerLines(v) {
  return [
    'Watching ' + watchingFor(v.watchingMs),
    DEVICE_WORDS[v.device] || DEVICE_WORDS.desktop,
    v.via ? 'embedded on ' + v.via : 'opened the link directly',
  ];
}

export function viewerCountText(n) {
  return n === 1 ? '1 watching' : n + ' watching';
}

// ── Waiting screen editor ──
// ms -> "2026-12-12T18:30" in local time, for <input type="datetime-local">.
export function toLocalInput(ms) {
  if (!ms) return '';
  var d = new Date(ms);
  function two(n) { return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + 'T' + two(d.getHours()) + ':' + two(d.getMinutes());
}
export function fromLocalInput(s) {
  if (!s) return null;
  var t = new Date(s).getTime();
  return isFinite(t) ? t : null;
}
// Scale (w, h) down to fit (maxW, maxH), never up.
export function fitWithin(w, h, maxW, maxH) {
  var k = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

// ── Share to… ──
// X takes a web intent. Instagram and TikTok have no link-sharing intent on
// the web: on phones the system share sheet reaches them; elsewhere we copy
// a caption and open the site so the host can paste it.
export function shareMessage(url, title) {
  return 'I’m live on SeeWhy LIVE' + (title ? ': ' + title : '') + '. Watch here: ' + url;
}
export function shareTargets(url, title) {
  var text = 'I’m live on SeeWhy LIVE' + (title ? ': ' + title : '');
  return [
    { id: 'x', label: 'X', href: 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url) },
    { id: 'whatsapp', label: 'WhatsApp', href: 'https://wa.me/?text=' + encodeURIComponent(shareMessage(url, title)) },
    { id: 'telegram', label: 'Telegram', href: 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text) },
    { id: 'instagram', label: 'Instagram', site: 'https://www.instagram.com/', copy: shareMessage(url, title) },
    { id: 'tiktok', label: 'TikTok', site: 'https://www.tiktok.com/messages', copy: shareMessage(url, title) },
    { id: 'dm', label: 'Copy for DM', copy: shareMessage(url, title) },
  ];
}

// ── Sparkline: numbers -> SVG path in a w×h box (0 at the bottom). ──
export function sparkPath(values, w, h) {
  var v = (values || []).map(function (x) { return Math.max(0, Number(x) || 0); });
  if (v.length < 2) return '';
  var max = Math.max(1, Math.max.apply(null, v));
  var step = w / (v.length - 1);
  return v.map(function (x, i) {
    var px = Math.round(i * step * 10) / 10;
    var py = Math.round((h - 1 - (x / max) * (h - 2)) * 10) / 10;
    return (i ? 'L' : 'M') + px + ' ' + py;
  }).join(' ');
}

// "Sam Rivera" -> "SR", "sam" -> "S", "" -> "?"
export function initials(name) {
  var parts = String(name || '').replace(/[’']s live stream$/i, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// The host's own preview of the watch page: paused, and not counted.
export function previewUrl(url) {
  if (!url) return '';
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'autoplay=0&preview=1';
}
