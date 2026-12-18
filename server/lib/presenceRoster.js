'use strict';
// Presence roster: who is in the room, on which devices/views, and what they
// are doing right now ("Domino is editing the chyron…").
//
//   presence:update { device, view, activity }  (client, throttled)
//   presence:roster { users: [...], ts }         (server → room, coalesced)

var crypto = require('crypto');

var DEVICES = { phone: 1, tablet: 1, desktop: 1, tv: 1 };
var VIEWS = { participant: 1, stage: 1, control: 1 };
var ACTIVITY_RE = /^(editing:(chyron|ticker|brb|goal|layout|pinned|stageLocked|poll)|typing|managing:queue)$/;
var ACTIVITY_TTL_MS = 8000;
var MIN_UPDATE_GAP_MS = 400;
var MAX_PER_ROOM = 500;
var ROSTER_MAX_USERS = 200;

function create() {
  var rooms = new Map(); // roomId → Map<socketId, info>

  function roomMap(roomId, make) {
    var m = rooms.get(roomId);
    if (!m && make) { m = new Map(); rooms.set(roomId, m); }
    return m || null;
  }

  return {
    ACTIVITY_TTL_MS: ACTIVITY_TTL_MS,

    // base: { userId, name, role } from socket.data (trusted)
    // data: { device, view, activity } from the client (untrusted)
    // Returns true when the roster should be re-broadcast.
    update: function(roomId, socketId, base, data, now) {
      var t = now || Date.now();
      var m = roomMap(roomId, true);
      var prev = m.get(socketId);
      if (!prev && m.size >= MAX_PER_ROOM) return false;
      var d = data || {};
      // Throttle chatter, but never drop a device/view change (the client's
      // first update often lands right after the join-time entry).
      var structural = !prev || (DEVICES[d.device] && d.device !== prev.device) || (VIEWS[d.view] && d.view !== prev.view);
      if (!structural && t - prev.updatedAt < MIN_UPDATE_GAP_MS) return false;
      var activity = typeof d.activity === 'string' && ACTIVITY_RE.test(d.activity) ? d.activity : null;
      var next = {
        userId: String(base.userId || ''),
        name: String(base.name || 'Guest').slice(0, 40),
        role: String(base.role || 'viewer'),
        device: DEVICES[d.device] ? d.device : (prev ? prev.device : 'desktop'),
        view: VIEWS[d.view] ? d.view : (prev ? prev.view : 'participant'),
        activity: activity,
        activityAt: activity ? t : 0,
        updatedAt: t,
        // Opaque per-connection id the UI uses to name one device ("mute this
        // device"); never the socket id.
        key: prev ? prev.key : crypto.randomBytes(5).toString('hex')
      };
      m.set(socketId, next);
      return !prev || prev.activity !== next.activity || prev.device !== next.device ||
        prev.view !== next.view || prev.name !== next.name || prev.role !== next.role;
    },

    remove: function(roomId, socketId) {
      var m = roomMap(roomId, false);
      if (!m) return false;
      var had = m.delete(socketId);
      if (m.size === 0) rooms.delete(roomId);
      return had;
    },

    // One row per user; devices listed so the UI can show "📱 + 📺".
    // Plain audience members are left out (a big room would otherwise send
    // every viewer to every viewer); stage displays and control panels stay.
    roster: function(roomId, now) {
      var t = now || Date.now();
      var m = roomMap(roomId, false);
      var byUser = new Map();
      if (m) {
        m.forEach(function(info) {
          if (info.role === 'viewer' && info.view === 'participant') return;
          var u = byUser.get(info.userId);
          if (!u) {
            if (byUser.size >= ROSTER_MAX_USERS) return;
            u = { userId: info.userId, name: info.name, role: info.role, devices: [], activity: null, activityDevice: null };
            byUser.set(info.userId, u);
          }
          u.devices.push({ device: info.device, view: info.view, key: info.key });
          if (info.activity && t - info.activityAt < ACTIVITY_TTL_MS) { u.activity = info.activity; u.activityDevice = info.device; }
          // Prefer the most privileged role seen across this user's devices.
          if (u.role === 'viewer' && info.role !== 'viewer') u.role = info.role;
        });
      }
      return Array.from(byUser.values());
    },

    // Activities older than the TTL: rooms whose roster needs a refresh.
    expiredRooms: function(now) {
      var t = now || Date.now();
      var out = [];
      rooms.forEach(function(m, roomId) {
        var stale = false;
        m.forEach(function(info) {
          if (info.activity && t - info.activityAt >= ACTIVITY_TTL_MS) { info.activity = null; stale = true; }
        });
        if (stale) out.push(roomId);
      });
      return out;
    },

    keyOf: function(roomId, socketId) {
      var m = roomMap(roomId, false);
      var info = m && m.get(socketId);
      return info ? info.key : null;
    },

    // The socket behind one of a user's devices, or null.
    findSocket: function(roomId, userId, key) {
      var m = roomMap(roomId, false);
      if (!m || !key) return null;
      var found = null;
      m.forEach(function(info, socketId) {
        if (!found && info.key === key && info.userId === String(userId)) found = socketId;
      });
      return found;
    },

    size: function(roomId) { var m = roomMap(roomId, false); return m ? m.size : 0; }
  };
}

module.exports = { create: create };
