'use strict';
// Host controls that the server enforces: host mute (a guest cannot unmute
// themselves while the host has them muted) and per-guest mix volume for the
// program feed. State lives on the in-memory room object.

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var WHIP_RE = /^whip-[a-f0-9]{10}$/;
var HOSTISH = new Set(['host', 'cohost', 'owner', 'admin']);

function isTargetId(id) { return typeof id === 'string' && (UUID_RE.test(id) || WHIP_RE.test(id)); }
function isWhipFeed(id) { return typeof id === 'string' && WHIP_RE.test(id); }
function canControl(role) { return HOSTISH.has(role); }

function mutedSet(room) {
  if (!room.hostMuted) room.hostMuted = new Set();
  return room.hostMuted;
}
function isHostMuted(room, guestId) { return !!(room && room.hostMuted && room.hostMuted.has(guestId)); }
function setHostMuted(room, guestId, on) {
  var s = mutedSet(room);
  if (on) s.add(guestId); else s.delete(guestId);
}

// 0..1 in steps of 0.01; anything else is rejected (null).
function clampVolume(v) {
  var n = Number(v);
  if (!isFinite(n)) return null;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}
function setMixVolume(room, guestId, vol) {
  if (!room.mixVolumes) room.mixVolumes = new Map();
  if (vol === 1) room.mixVolumes.delete(guestId); else room.mixVolumes.set(guestId, vol);
}
function mixVolumes(room) {
  var out = {};
  if (room && room.mixVolumes) room.mixVolumes.forEach(function(v, k) { out[k] = v; });
  return out;
}
function forget(room, guestId) {
  if (!room) return;
  if (room.hostMuted) room.hostMuted.delete(guestId);
  if (room.mixVolumes) room.mixVolumes.delete(guestId);
}

module.exports = {
  isTargetId: isTargetId, isWhipFeed: isWhipFeed, canControl: canControl,
  isHostMuted: isHostMuted, setHostMuted: setHostMuted,
  clampVolume: clampVolume, setMixVolume: setMixVolume, mixVolumes: mixVolumes, forget: forget
};
