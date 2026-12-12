// Saved destinations (server/rtmpFanoutRoutes.js /api/rtmp/destinations):
// presets, and what the settings page says about each stored key.

export var PLATFORMS = [
  { id: 'youtube', name: 'YouTube', server: 'rtmp://a.rtmp.youtube.com/live2', keyPage: 'https://studio.youtube.com/' },
  { id: 'twitch', name: 'Twitch', server: 'rtmp://live.twitch.tv/app', keyPage: 'https://dashboard.twitch.tv/settings/stream' },
  { id: 'facebook', name: 'Facebook', server: 'rtmps://live-api-s.facebook.com:443/rtmp/', keyPage: 'https://www.facebook.com/live/producer' },
  { id: 'kick', name: 'Kick', server: '', keyPage: 'https://kick.com/dashboard/settings/stream' },
  { id: 'custom', name: 'Other (RTMP)', server: '', keyPage: null },
];

export function platformOf(id) {
  return PLATFORMS.find(function (p) { return p.id === id; }) || PLATFORMS[PLATFORMS.length - 1];
}

// Mirrors the server's cleanStreamKey: '' when fine, else what to fix.
export function keyProblem(v) {
  var k = String(v || '').trim();
  if (!k) return 'Paste the stream key from your platform.';
  if (/\s/.test(k)) return 'Stream keys have no spaces. Check you copied only the key.';
  if (k.length < 4) return 'That looks too short for a stream key.';
  if (k.length > 500) return 'That looks too long for a stream key.';
  return '';
}

export function serverProblem(v) {
  var u = String(v || '').trim();
  if (!u) return 'Add the server URL from your platform.';
  if (!/^rtmps?:\/\//i.test(u)) return 'The server URL starts with rtmp:// or rtmps://';
  try { new URL(u); } catch (e) { return 'That server URL isn’t valid.'; }
  return '';
}

// -> { text, tone: 'ok' | 'warn' }
export function keyStatus(d) {
  if (!d || !d.has_key) return { text: 'No stream key yet', tone: 'warn' };
  if (d.key_ok === false) return { text: 'Key needs re-entering', tone: 'warn' };
  return { text: 'Key ' + (d.key_hint || '••••'), tone: 'ok' };
}

// Ready to go out when you go live?
export function isReady(d) {
  return !!(d && d.is_enabled && d.has_key && d.key_ok !== false && d.rtmp_url);
}
