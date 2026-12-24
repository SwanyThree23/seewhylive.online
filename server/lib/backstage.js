'use strict';
// Backstage: guests who are connected with camera and mic but not on air.
// Only host-role sockets and other backstage guests can see or hear them;
// viewers, on-air guests, the program mix and the RTMP/HLS bridge can't.
// State: room.backstage (Set of guestIds). Enforcement is in index.js
// (new-producer routing, join producer lists, consume, roster).

var HOSTISH = new Set(['host', 'cohost', 'owner', 'admin']);

function isBackstage(room, guestId) { return !!(room && room.backstage && room.backstage.has(guestId)); }
function set(room, guestId, on) {
  if (!room.backstage) room.backstage = new Set();
  if (on) room.backstage.add(guestId); else room.backstage.delete(guestId);
}
function any(room) { return !!(room && room.backstage && room.backstage.size); }

// Can this socket see backstage? Host roles, and guests who are backstage.
function inAudience(room, sid) {
  if (!room || !room.guests) return false;
  var g = room.guests.get(sid);
  if (!g) return false;
  return HOSTISH.has(g.role) || isBackstage(room, g.guestId);
}

// Pre-show: a hosted room that isn't live yet. Until the host taps GO LIVE,
// viewers can't see or hear the stage; people on it (a rehearsal) and the
// host's own other devices (a TV board, a phone remote) can.
function preshow(room) { return !!(room && room.hostUserId && !room.isLive); }
function onStage(room, sid) {
  var g = room && room.guests && room.guests.get(sid);
  if (!g) return false;
  return g.role !== 'viewer' || (!!room.hostUserId && g.guestId === room.hostUserId);
}
// May this socket receive this guest's camera and mic right now?
function canReceive(room, sid, producerGuestId) {
  if (preshow(room) && !onStage(room, sid)) return false;
  if (isBackstage(room, producerGuestId) && !inAudience(room, sid)) return false;
  return true;
}

// Producers (from mediasoup.getRoomProducers) this socket may know about.
function visibleProducers(room, sid, list) {
  if (preshow(room) && !onStage(room, sid)) return [];
  if (!any(room) || inAudience(room, sid)) return list;
  return list.filter(function(p) { return !isBackstage(room, p.guestId); });
}

// Roster for a socket: backstage guests are left out unless it's in the audience.
function rosterFor(room, sid, full) {
  if (!any(room) || inAudience(room, sid)) return full;
  return full.filter(function(g) { return !g.backstage; });
}

// Pending "invite to backstage" flags (consumed on accept).
function markInvite(room, guestId) { if (!room.backstageInvites) room.backstageInvites = new Set(); room.backstageInvites.add(guestId); }
function takeInvite(room, guestId) {
  if (!room.backstageInvites || !room.backstageInvites.has(guestId)) return false;
  room.backstageInvites.delete(guestId);
  return true;
}
function forget(room, guestId) {
  if (!room) return;
  if (room.backstage) room.backstage.delete(guestId);
  if (room.backstageInvites) room.backstageInvites.delete(guestId);
}

module.exports = {
  isBackstage: isBackstage, set: set, any: any, inAudience: inAudience,
  visibleProducers: visibleProducers, rosterFor: rosterFor, preshow: preshow, onStage: onStage, canReceive: canReceive,
  markInvite: markInvite, takeInvite: takeInvite, forget: forget
};
