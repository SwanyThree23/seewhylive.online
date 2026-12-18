'use strict';
// Joins and leaves per room over the last hour, in 5-minute buckets, for the
// crew's presence strip. Counts only: no names or ids are kept.

var WINDOW_MS = 60 * 60 * 1000;
var BUCKET_MS = 5 * 60 * 1000;
var MAX_EVENTS = 5000; // per room; a flood keeps only the newest

function create() {
  var rooms = new Map(); // roomId → [{ t, k }]  k: 1 join, -1 leave

  function prune(list, now) {
    var cut = now - WINDOW_MS;
    var i = 0;
    while (i < list.length && list[i].t < cut) i++;
    if (i) list.splice(0, i);
  }

  return {
    record: function (roomId, kind, now) {
      if (!roomId || (kind !== 'join' && kind !== 'leave')) return;
      var t = now || Date.now();
      var list = rooms.get(roomId);
      if (!list) { list = []; rooms.set(roomId, list); }
      list.push({ t: t, k: kind === 'join' ? 1 : -1 });
      if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
    },

    // 12 buckets, oldest first: { start, joins, leaves }.
    series: function (roomId, now) {
      var t = now || Date.now();
      var n = WINDOW_MS / BUCKET_MS;
      var end = Math.floor(t / BUCKET_MS) * BUCKET_MS + BUCKET_MS;
      var first = end - n * BUCKET_MS;
      var out = [];
      for (var i = 0; i < n; i++) out.push({ start: first + i * BUCKET_MS, joins: 0, leaves: 0 });
      var list = rooms.get(roomId);
      if (list) {
        prune(list, t);
        list.forEach(function (e) {
          var b = Math.floor((e.t - first) / BUCKET_MS);
          if (b < 0 || b >= n) return;
          if (e.k > 0) out[b].joins++; else out[b].leaves++;
        });
      }
      return out;
    },

    // Drop rooms with nothing in the window (called from a timer).
    sweep: function (now) {
      var t = now || Date.now();
      rooms.forEach(function (list, roomId) { prune(list, t); if (!list.length) rooms.delete(roomId); });
    },

    size: function () { return rooms.size; }
  };
}

module.exports = { create: create, WINDOW_MS: WINDOW_MS, BUCKET_MS: BUCKET_MS };
