// Locked rooms: new people join with the room's invite key (?invite=).
var KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function inviteFromUrl(search) {
  try {
    var k = new URLSearchParams(search != null ? search : window.location.search).get('invite');
    return k && KEY_RE.test(k) ? k : '';
  } catch (e) { return ''; }
}

export function inviteLink(key, origin) {
  if (!key || !KEY_RE.test(key)) return '';
  var o = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://seewhylive.online');
  return o + '/?invite=' + encodeURIComponent(key);
}
