'use strict';
// The door of a locked (invite-only) room, and the names on stage tiles.
//
// - Knocks: someone refused at a locked room can knock. The host and co-hosts
//   see who is waiting and let them in (they are then admitted, see
//   lib/roomInvite.js) or say not now.
// - Guest list: the crew adds people by @handle before they arrive. Anyone on
//   it walks straight in. Taking someone off the list closes the door to them
//   again (people already inside stay).
// - Tile names: a label the crew puts under a guest's name on their stage tile
//   ("Economist, LSE"). Everyone in the room sees it.
//
// In memory, like the private flag itself: all of it ends with the room.

var MAX_KNOCKS = 30;          // waiting at once, per room
var KNOCK_TTL_MS = 10 * 60 * 1000;
var KNOCK_GAP_MS = 15 * 1000; // per person, between knocks
var MAX_GUESTS = 100;         // on a room's guest list
var MAX_LABEL = 40;

function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\x00-\x1F\x7F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function create(opts) {
  var now = (opts && opts.now) || Date.now;
  var knocks = new Map();   // roomId -> Map<userId, { userId, name, ts }>
  var lastKnock = new Map(); // roomId:userId -> ts
  var guests = new Map();   // roomId -> Map<userId, { userId, handle }>
  var labels = new Map();   // roomId -> Map<guestId, label>

  function fresh(roomId) {
    var m = knocks.get(roomId);
    if (!m) return null;
    var t = now();
    m.forEach(function(k, uid) { if (t - k.ts > KNOCK_TTL_MS) m.delete(uid); });
    return m;
  }

  return {
    // Returns { ok } or { error }. The caller has already checked the room is locked.
    knock: function(roomId, userId, name) {
      if (!roomId || !userId) return { error: 'Sign in or pick a name first' };
      var nm = clean(name, 32);
      if (!nm) return { error: 'Pick a name first' };
      var key = roomId + ':' + userId, t = now();
      if (t - (lastKnock.get(key) || 0) < KNOCK_GAP_MS) return { error: 'You just knocked. The host has been told.' };
      var m = fresh(roomId) || new Map();
      if (!m.has(userId) && m.size >= MAX_KNOCKS) return { error: 'Lots of people are waiting. Try again in a minute.' };
      lastKnock.set(key, t);
      if (lastKnock.size > 5000) lastKnock.clear();
      m.set(userId, { userId: String(userId), name: nm, ts: t });
      knocks.set(roomId, m);
      return { ok: true };
    },
    // Who is waiting, oldest first.
    waiting: function(roomId) {
      var m = fresh(roomId);
      if (!m) return [];
      return Array.from(m.values()).sort(function(a, b) { return a.ts - b.ts; });
    },
    // Takes a knock off the list. Returns the knock, or null if it wasn't there.
    answer: function(roomId, userId) {
      var m = fresh(roomId);
      if (!m || !m.has(String(userId))) return null;
      var k = m.get(String(userId));
      m.delete(String(userId));
      return k;
    },

    addGuest: function(roomId, userId, handle) {
      if (!roomId || !userId) return { error: 'No one with that name' };
      var m = guests.get(roomId) || new Map();
      if (!m.has(userId) && m.size >= MAX_GUESTS) return { error: 'The guest list is full (' + MAX_GUESTS + ')' };
      m.set(String(userId), { userId: String(userId), handle: clean(handle, 32) });
      guests.set(roomId, m);
      return { ok: true };
    },
    removeGuest: function(roomId, userId) {
      var m = guests.get(roomId);
      return !!(m && m.delete(String(userId)));
    },
    isGuest: function(roomId, userId) {
      var m = guests.get(roomId);
      return !!(userId && m && m.has(String(userId)));
    },
    guestList: function(roomId) {
      var m = guests.get(roomId);
      return m ? Array.from(m.values()) : [];
    },

    // label '' removes it. Returns the room's labels as a plain object.
    setLabel: function(roomId, guestId, label) {
      if (!roomId || !guestId) return null;
      var m = labels.get(roomId) || new Map();
      var l = clean(label, MAX_LABEL);
      if (l) m.set(String(guestId), l); else m.delete(String(guestId));
      if (m.size > 200) return null;
      labels.set(roomId, m);
      return this.labels(roomId);
    },
    labels: function(roomId) {
      var out = {}, m = labels.get(roomId);
      if (m) m.forEach(function(v, k) { out[k] = v; });
      return out;
    },

    forget: function(roomId) {
      knocks.delete(roomId); guests.delete(roomId); labels.delete(roomId);
      lastKnock.forEach(function(_, k) { if (k.indexOf(roomId + ':') === 0) lastKnock.delete(k); });
    },
    // Unlocking clears the waiting line and the guest list (the room is open).
    unlock: function(roomId) { knocks.delete(roomId); guests.delete(roomId); },
    MAX_LABEL: MAX_LABEL
  };
}

module.exports = { create: create, clean: clean };
