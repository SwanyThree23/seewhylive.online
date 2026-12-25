'use strict';
// Invite keys for locked (private) rooms, and who is already admitted.
// In memory, like the private flag itself: both end with the room (and are
// carried over a server restart by lib/roomSnapshot.js).
var crypto = require('crypto');

function create() {
  var keys = new Map();      // roomId -> key
  var admitted = new Map();  // roomId -> Set<userId>
  var MAX_ADMITTED = 5000;

  function safeEqual(a, b) {
    var ba = Buffer.from(String(a || '')), bb = Buffer.from(String(b || ''));
    return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  }

  return {
    // A fresh key each time the room is locked (old links stop working).
    lock: function(roomId) { var k = crypto.randomBytes(12).toString('base64url'); keys.set(roomId, k); return k; },
    unlock: function(roomId) { keys.delete(roomId); },
    key: function(roomId) { return keys.get(roomId) || null; },
    admit: function(roomId, userId) {
      if (!userId) return;
      var set = admitted.get(roomId);
      if (!set) { set = new Set(); admitted.set(roomId, set); }
      if (set.size < MAX_ADMITTED) set.add(String(userId));
    },
    mayEnter: function(roomId, userId, invite) {
      var set = admitted.get(roomId);
      if (userId && set && set.has(String(userId))) return true;
      return safeEqual(invite, keys.get(roomId));
    },
    forget: function(roomId) { keys.delete(roomId); admitted.delete(roomId); },
    // Carried over a restart (lib/roomSnapshot.js): the link keeps working and
    // admitted people stay admitted.
    dump: function(roomId) {
      var k = keys.get(roomId), set = admitted.get(roomId);
      if (!k && !(set && set.size)) return null;
      return { key: k || null, admitted: set ? Array.from(set) : [] };
    },
    load: function(roomId, d) {
      if (!d) return;
      if (typeof d.key === 'string' && d.key) keys.set(roomId, d.key);
      if (Array.isArray(d.admitted)) d.admitted.slice(0, MAX_ADMITTED).forEach(function(u) { if (u) { var set = admitted.get(roomId); if (!set) { set = new Set(); admitted.set(roomId, set); } set.add(String(u)); } });
    }
  };
}

module.exports = { create: create };
