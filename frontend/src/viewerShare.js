// Viewer-room share sheet: the same targets as the host's Go Live share row
// (src/lib/watchLink.js shareTargets), worded for a viewer inviting friends.
// X, WhatsApp and Telegram take a web link (wa.me opens the app on phones, WhatsApp Web elsewhere). Instagram and TikTok have no web link-sharing
// intent: on phones the system share sheet reaches them; elsewhere we copy
// a caption and open the site so it can be pasted.

// host: the host's name (or '' when unknown). isHost: the sharer is the host.
function lead(title, host, isHost) {
  var who = isHost ? "I'm" : host ? host + ' is' : "I'm watching";
  return who + ' live on SeeWhy LIVE' + (title ? ': ' + title : '');
}

export function viewerShareMessage(url, title, host, isHost) {
  return lead(title, host, isHost) + '. ' + (isHost ? 'Watch here: ' : 'Join me: ') + url;
}

export function viewerShareTargets(url, title, host, isHost) {
  var copy = viewerShareMessage(url, title, host, isHost);
  return [
    { id: 'x', label: 'X', href: 'https://x.com/intent/post?text=' + encodeURIComponent(lead(title, host, isHost)) + '&url=' + encodeURIComponent(url) },
    { id: 'whatsapp', label: 'WhatsApp', href: 'https://wa.me/?text=' + encodeURIComponent(copy) },
    { id: 'telegram', label: 'Telegram', href: 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(lead(title, host, isHost)) },
    { id: 'instagram', label: 'Instagram', site: 'https://www.instagram.com/', copy: copy },
    { id: 'tiktok', label: 'TikTok', site: 'https://www.tiktok.com/messages', copy: copy },
    { id: 'dm', label: 'Copy for DM', copy: copy }
  ];
}

export function isPhoneUA(ua) {
  return /mobi|android|iphone|ipad/i.test(String(ua || ''));
}

export function roomQrFileName(roomId) {
  var id = String(roomId || 'room').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12) || 'room';
  return 'seewhy-room-' + id + '-qr.png';
}

// What a tap on a target does, so the component stays a thin shell:
// 'open' (web intent), 'native' (system share sheet), 'copy-open', 'copy'.
export function targetAction(t, opts) {
  if (t.href) return 'open';
  if (t.site && opts && opts.canNativeShare && opts.isPhone) return 'native';
  return t.site ? 'copy-open' : 'copy';
}
