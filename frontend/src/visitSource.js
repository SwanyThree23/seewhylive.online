// Reports one visit per room link per browser session, as buckets only:
// where the visitor came from, phone/tablet/computer and a broad region from
// the time zone. No link, IP or identity is sent (server: /api/rooms/:id/visit).

var HOSTS = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'x'], [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook'],
  [/(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/, 'discord'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.org)$/, 'telegram'], [/(^|\.)reddit\.com$/, 'reddit'], [/(^|\.)twitch\.tv$/, 'twitch'],
  [/(^|\.)google\.[a-z.]+$/, 'google'], [/(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com)$/, 'email'],
  [/(^|\.)seewhylive\.online$/, 'seewhy']
];
var NAMED = ['direct', 'seewhy', 'youtube', 'tiktok', 'instagram', 'x', 'facebook', 'discord', 'whatsapp', 'telegram', 'reddit', 'twitch', 'google', 'email', 'qr'];

export function sourceOf(search, referrer) {
  var p = new URLSearchParams(search || '');
  var tag = String(p.get('src') || p.get('utm_source') || '').toLowerCase();
  if (tag === 'twitter') tag = 'x';
  if (tag === 'ig') tag = 'instagram';
  if (tag === 'yt') tag = 'youtube';
  if (NAMED.indexOf(tag) !== -1) return tag;
  if (tag) return 'other';
  var host = '';
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : ''; } catch (e) { host = ''; }
  if (!host) return 'direct';
  // Gmail and friends first: they are also google.*/live.com hosts.
  if (/(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com)$/.test(host)) return 'email';
  for (var i = 0; i < HOSTS.length; i++) if (HOSTS[i][0].test(host)) return HOSTS[i][1];
  return 'other';
}

export function deviceOf(ua, touch, minSide) {
  ua = String(ua || '');
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (touch && minSide >= 600 && /Macintosh/.test(ua))) return 'tablet';
  if (/Mobi|iPhone|Android/i.test(ua)) return 'phone';
  return 'computer';
}

export function regionOf(tz) {
  var z = String(tz || '');
  if (/^America\//.test(z)) return 'americas';
  if (/^Europe\//.test(z)) return 'europe';
  if (/^Africa\//.test(z)) return 'africa';
  if (/^Asia\//.test(z)) return 'asia';
  if (/^(Australia|Pacific)\//.test(z)) return 'oceania';
  return 'other';
}

export function reportVisit(roomId) {
  try {
    if (!roomId || typeof window === 'undefined') return;
    var k = 'sw_visit_' + roomId;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, '1');
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { tz = ''; }
    var body = {
      source: sourceOf(window.location.search, document.referrer),
      device: deviceOf(navigator.userAgent, (navigator.maxTouchPoints || 0) > 1, Math.min(screen.width || 0, screen.height || 0)),
      region: regionOf(tz)
    };
    var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
    var headers = { 'Content-Type': 'application/json' };
    if (tok) headers.Authorization = 'Bearer ' + tok;
    fetch('/api/rooms/' + encodeURIComponent(roomId) + '/visit', { method: 'POST', headers: headers, body: JSON.stringify(body), keepalive: true }).catch(function() {});
  } catch (e) { /* never get in the way of joining */ }
}
