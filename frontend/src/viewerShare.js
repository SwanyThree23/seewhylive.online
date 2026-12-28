// Viewer-room share sheet: the same targets as the host's Go Live share row
// (src/lib/watchLink.js shareTargets), worded for a viewer inviting friends.
// The places themselves (X, WhatsApp, Telegram, Signal, Facebook, Messenger
// and more) and how each opens are in shareCatalog.js, shared by both apps.
import { buildShareTargets } from './shareCatalog.js';

// host: the host's name (or '' when unknown). isHost: the sharer is the host.
function lead(title, host, isHost) {
  var who = isHost ? "I'm" : host ? host + ' is' : "I'm watching";
  return who + ' live on SeeWhy LIVE' + (title ? ': ' + title : '');
}

export function viewerShareMessage(url, title, host, isHost) {
  return lead(title, host, isHost) + '. ' + (isHost ? 'Watch here: ' : 'Join me: ') + url;
}

export function viewerShareTargets(url, title, host, isHost) {
  return buildShareTargets({ url: url, text: lead(title, host, isHost), message: viewerShareMessage(url, title, host, isHost), subject: lead(title, host, isHost) });
}

export function roomQrFileName(roomId) {
  var id = String(roomId || 'room').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12) || 'room';
  return 'seewhy-room-' + id + '-qr.png';
}

// What a tap on a target does lives with the list (shareCatalog.js).
export { targetAction, visibleTargets, copiedNote, isPhoneUA } from './shareCatalog.js';
