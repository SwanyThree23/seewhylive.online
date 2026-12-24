'use strict';
// Stage queue: viewers wait off-stage, a host approves (or invites and the
// viewer accepts), and the server moves them onto the stage as 'guest'.
//
// Being "on stage" is a server fact: the socket's role becomes 'guest', it
// moves from room.viewers to room.guests, and create-transport then lets it
// open a send transport. The client sees 'role-changed', rejoins with the new
// role and starts publishing. Nothing here trusts a client's say-so.
//
// index.js wires these into the socket handlers; everything it needs is passed
// in `ctx` so the logic can be tested without mediasoup.

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var INVITE_TTL_MS = 60 * 1000;
var MAX_ON_STAGE = 20; // matches MAX_STAGE in frontend LiveRoomPage.jsx

function isUserId(id) { return typeof id === 'string' && UUID_RE.test(id); }

function socketsOf(io, roomId, userId) {
  var out = [];
  io.sockets.sockets.forEach(function(s) {
    if (s.data && s.data.roomId === roomId && s.data.userId === userId) out.push(s);
  });
  return out;
}

function onStageIds(room) {
  var ids = new Set();
  room.guests.forEach(function(g) { ids.add(g.guestId); });
  return ids;
}

function isOnStage(room, userId) { return onStageIds(room).has(userId); }

function isApproved(room, userId) { return !!(room.stageApproved && room.stageApproved.has(userId)); }

// A viewer claiming 'guest' at join must wait for approval while the stage is locked.
function mustWait(room, userId) {
  if (!room || !room.stageLocked) return false;
  return !isApproved(room, userId) && !isOnStage(room, userId);
}

function addInvite(room, userId, now) {
  if (!room.stageInvites) room.stageInvites = new Map();
  room.stageInvites.set(userId, now + INVITE_TTL_MS);
}

function takeInvite(room, userId, now) {
  if (!room.stageInvites) return false;
  var exp = room.stageInvites.get(userId);
  room.stageInvites.delete(userId);
  return typeof exp === 'number' && exp >= now;
}

// Put userId on stage. ctx: { io, addUserSocket, buildGuestList }.
function promote(ctx, roomId, room, userId) {
  if (isOnStage(room, userId)) return { ok: true, already: true };
  if (onStageIds(room).size >= MAX_ON_STAGE) return { ok: false, reason: 'stage_full' };
  // ctx.stageLimit: the host's plan cap (Infinity unless PLAN_ENFORCEMENT=on).
  if (ctx.stageNote) ctx.stageNote(room, onStageIds(room).size + 1); // shadow mode: who would hit the cap
  if (ctx.stageLimit && onStageIds(room).size >= ctx.stageLimit(room)) return { ok: false, reason: 'plan_limit' };
  // ctx.panelLimit: seats in panel mode (lib/panelMode.js), Infinity otherwise.
  if (ctx.panelLimit && onStageIds(room).size >= ctx.panelLimit(room)) return { ok: false, reason: 'panel_full' };
  var sockets = socketsOf(ctx.io, roomId, userId);
  if (sockets.length === 0) return { ok: false, reason: 'not_in_room' };
  // Going on camera is 21+ (ctx.canBroadcast is the age check in index.js).
  if (ctx.canBroadcast && !ctx.canBroadcast(userId)) return { ok: false, reason: 'age_21' };

  if (!room.stageApproved) room.stageApproved = new Set();
  room.stageApproved.add(userId);
  sockets.forEach(function(s) {
    room.viewers.delete(s.id);
    room.guests.set(s.id, { guestId: userId, username: s.data.username || 'Guest', role: 'guest' });
    s.data.role = 'guest';
    ctx.addUserSocket(room, userId, s.id);
  });
  // ctx.emitAboutGuest / ctx.emitRoster (optional) keep backstage guests
  // hidden from sockets that may not see them.
  if (ctx.emitAboutGuest) ctx.emitAboutGuest(roomId, room, userId, 'role-changed', { guestId: userId, role: 'guest' });
  else ctx.io.to(roomId).emit('role-changed', { guestId: userId, role: 'guest' });
  if (ctx.emitRoster) ctx.emitRoster(roomId, room);
  else ctx.io.to(roomId).emit('roster-update', { guests: ctx.buildGuestList(room) });
  if (ctx.afterPromote) ctx.afterPromote(roomId, room, userId);
  return { ok: true };
}

// Take a guest off stage. Only plain guests: hosts and co-hosts keep their seat.
// ctx: { io, buildGuestList, closeProducersOf(userId, roomId) -> [producerId] }.
function demote(ctx, roomId, room, userId) {
  if (room.stageApproved) room.stageApproved.delete(userId);
  var moved = [];
  room.guests.forEach(function(g, sid) {
    if (g.guestId === userId && g.role === 'guest') moved.push(sid);
  });
  if (moved.length === 0) return false;
  moved.forEach(function(sid) {
    room.guests.delete(sid);
    room.viewers.add(sid);
    var s = ctx.io.sockets.sockets.get(sid);
    if (s) s.data.role = 'viewer';
  });
  (ctx.closeProducersOf(userId, roomId) || []).forEach(function(pid) {
    ctx.io.to(roomId).emit('producer-closed', { producerId: pid });
  });
  ctx.io.to(roomId).emit('role-changed', { guestId: userId, role: 'viewer' });
  if (ctx.emitRoster) ctx.emitRoster(roomId, room);
  else ctx.io.to(roomId).emit('roster-update', { guests: ctx.buildGuestList(room) });
  return true;
}

module.exports = {
  INVITE_TTL_MS: INVITE_TTL_MS,
  MAX_ON_STAGE: MAX_ON_STAGE,
  isUserId: isUserId,
  isOnStage: isOnStage,
  mustWait: mustWait,
  addInvite: addInvite,
  takeInvite: takeInvite,
  promote: promote,
  demote: demote,
};
