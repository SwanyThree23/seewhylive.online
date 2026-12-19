'use strict';
// Followers-only rooms: between open and invite-only. Anyone who follows the
// host gets in; everyone else is asked to follow first.
//
// join-room is synchronous, so the host's followers are loaded into memory
// when the gate is turned on, kept fresh by followed()/unfollowed() from the
// follow endpoints, and reloaded in the background once stale. Everyone
// already in the room when the gate goes on stays admitted, like locking.

var MAX_FOLLOWERS = 100000;

function create(opts) {
  opts = opts || {};
  var load = opts.load;                       // async (hostId) => [followerId]
  var now = opts.now || Date.now;
  var refreshMs = opts.refreshMs || 60000;
  var rooms = new Map();                      // roomId -> entry

  function norm(id) { return String(id || '').toLowerCase(); }

  function reload(entry) {
    if (entry.loading) return entry.loading;
    entry.loading = Promise.resolve()
      .then(function() { return load(entry.hostId); })
      .then(function(ids) {
        var set = new Set();
        (ids || []).forEach(function(id) { if (set.size < MAX_FOLLOWERS) set.add(norm(id)); });
        entry.followers = set;
        entry.loadedAt = now();
        entry.ok = true;
      })
      .catch(function() { entry.loadedAt = now(); })   // keep the last good set
      .finally(function() { entry.loading = null; });
    return entry.loading;
  }

  // Resolves once the follower list is loaded (true) or failed (false).
  function enable(roomId, hostId, presentUserIds) {
    if (!roomId || !hostId || typeof load !== 'function') return Promise.resolve(false);
    var entry = rooms.get(roomId);
    if (!entry || entry.hostId !== norm(hostId)) {
      entry = { hostId: norm(hostId), followers: new Set(), admitted: new Set(), loadedAt: 0, ok: false, loading: null };
      rooms.set(roomId, entry);
    }
    (presentUserIds || []).forEach(function(id) { if (id) entry.admitted.add(norm(id)); });
    return reload(entry).then(function() { return entry.ok; });
  }

  function disable(roomId) { rooms.delete(roomId); }
  function isOn(roomId) { return rooms.has(roomId); }
  function hostOf(roomId) { var e = rooms.get(roomId); return e ? e.hostId : null; }

  // Synchronous: may this user enter now?
  function mayEnter(roomId, userId) {
    var entry = rooms.get(roomId);
    if (!entry) return true;
    var u = norm(userId);
    if (!u || u.indexOf('anon') === 0) return false;
    if (u === entry.hostId) return true;
    if (now() - entry.loadedAt > refreshMs) reload(entry);
    if (entry.admitted.has(u) || entry.followers.has(u)) { entry.admitted.add(u); return true; }
    return false;
  }

  function followed(hostId, followerId) {
    var h = norm(hostId), f = norm(followerId);
    rooms.forEach(function(e) { if (e.hostId === h && e.followers.size < MAX_FOLLOWERS) e.followers.add(f); });
  }
  // Unfollowing doesn't remove someone already inside; it only stops a new entry.
  function unfollowed(hostId, followerId) {
    var h = norm(hostId), f = norm(followerId);
    rooms.forEach(function(e) { if (e.hostId === h) e.followers.delete(f); });
  }

  return { enable: enable, disable: disable, isOn: isOn, hostOf: hostOf, mayEnter: mayEnter, followed: followed, unfollowed: unfollowed, clear: disable };
}

module.exports = { create: create };
