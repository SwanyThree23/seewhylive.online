'use strict';
// Invite keys for locked (private) rooms, and who is already admitted.
// In memory, like the private flag itself: both end with the room.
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
    forget: function(roomId) { keys.delete(roomId); admitted.delete(roomId); }
  };
}

module.exports = { create: create };
