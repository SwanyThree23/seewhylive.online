'use strict';
// Reconnect grace: when someone on stage drops (Wi-Fi blip, phone switching
// networks, laptop lid), hold their seat for a short while instead of
// treating it as leaving. The roster shows them as "reconnecting", the room is
// not torn down while a seat is held, and when they rejoin (the client does so
// by itself) they slot straight back in: no re-approval, no "left / joined".
//
// Only abrupt disconnects count. Leaving on purpose (closing the socket,
// "Leave room") or being removed by the server is not held.

var ABRUPT = { 'transport close': 1, 'transport error': 1, 'ping timeout': 1, 'parse error': 1 };
var DEFAULT_GRACE_MS = 30 * 1000;

function isAbrupt(reason) { return !!ABRUPT[String(reason || '')]; }

// opts: { graceMs, onExpire(roomId, room, userId, entry), setTimeout, clearTimeout, now }
function create(opts) {
  opts = opts || {};
  var graceMs = opts.graceMs > 0 ? opts.graceMs : DEFAULT_GRACE_MS;
  var st = opts.setTimeout || setTimeout;
  var ct = opts.clearTimeout || clearTimeout;
  var now = opts.now || Date.now;

  // entry: { username, role, since, until }
  function hold(roomId, room, userId, info) {
    if (!room || !userId) return null;
    if (!room.reconnecting) room.reconnecting = new Map();
    var prev = room.reconnecting.get(userId);
    if (prev && prev.timer) ct(prev.timer);
    var t = now();
    var ms = info && info.graceMs > 0 ? info.graceMs : graceMs; // longer after a server restart
    var entry = { username: (info && info.username) || 'Guest', role: (info && info.role) || 'guest', since: t, until: t + ms };
    entry.timer = st(function() {
      var cur = room.reconnecting && room.reconnecting.get(userId);
      if (cur !== entry) return;
      room.reconnecting.delete(userId);
      if (opts.onExpire) opts.onExpire(roomId, room, userId, entry);
    }, ms);
    if (entry.timer && entry.timer.unref) entry.timer.unref();
    room.reconnecting.set(userId, entry);
    return entry;
  }

  // The user is back (or left for good): stop holding. → the entry, or null.
  function take(room, userId) {
    var e = room && room.reconnecting && room.reconnecting.get(userId);
    if (!e) return null;
    if (e.timer) ct(e.timer);
    room.reconnecting.delete(userId);
    return e;
  }

  function isHeld(room, userId) { return !!(room && room.reconnecting && room.reconnecting.has(userId)); }
  function any(room) { return !!(room && room.reconnecting && room.reconnecting.size); }

  // [{ userId, username, role, since, until }]
  function list(room) {
    var out = [];
    if (room && room.reconnecting) room.reconnecting.forEach(function(e, id) { out.push({ userId: id, username: e.username, role: e.role, since: e.since, until: e.until }); });
    return out;
  }

  function forget(room) {
    if (!room || !room.reconnecting) return;
    room.reconnecting.forEach(function(e) { if (e.timer) ct(e.timer); });
    room.reconnecting.clear();
  }

  return { graceMs: graceMs, hold: hold, take: take, isHeld: isHeld, any: any, list: list, forget: forget };
}

module.exports = { create: create, isAbrupt: isAbrupt, DEFAULT_GRACE_MS: DEFAULT_GRACE_MS };
