'use strict';
// Show plan (rundown): the segments of a live show with a running timer,
// shared by the room's host and co-hosts. In memory: it ends with the room.
var MAX_ITEMS = 20, TITLE_MAX = 60, MIN_MIN = 1, MAX_MIN = 180;

function clean(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
}
function cleanItems(raw) {
  if (!Array.isArray(raw)) return null;
  var out = [];
  for (var i = 0; i < raw.length && out.length < MAX_ITEMS; i++) {
    var it = raw[i] || {};
    var t = clean(it.t);
    if (!t) continue;
    var m = Math.round(Number(it.min));
    if (!isFinite(m)) m = 5;
    out.push({ t: t, min: Math.max(MIN_MIN, Math.min(MAX_MIN, m)) });
  }
  return out;
}

function create(opts) {
  var now = (opts && opts.now) || Date.now;
  var plans = new Map();
  function state(roomId) {
    var p = plans.get(roomId);
    return p ? { items: p.items, cur: p.cur, startedAt: p.startedAt, now: now() } : { items: [], cur: -1, startedAt: 0, now: now() };
  }
  return {
    get: state,
    // Replace the segments. A running plan keeps its place when it still fits.
    set: function(roomId, raw) {
      var items = cleanItems(raw);
      if (!items) return null;
      if (!items.length) { plans.delete(roomId); return state(roomId); }
      var p = plans.get(roomId);
      var cur = p && p.cur < items.length ? p.cur : -1;
      plans.set(roomId, { items: items, cur: cur, startedAt: cur >= 0 ? p.startedAt : 0 });
      return state(roomId);
    },
    // Start segment idx (restarts its timer); -1 stops the plan.
    go: function(roomId, idx) {
      var p = plans.get(roomId);
      if (!p) return null;
      var i = Math.floor(Number(idx));
      if (!isFinite(i) || i < -1 || i >= p.items.length) return null;
      p.cur = i; p.startedAt = i >= 0 ? now() : 0;
      return state(roomId);
    },
    next: function(roomId) {
      var p = plans.get(roomId);
      if (!p) return null;
      return this.go(roomId, p.cur + 1 < p.items.length ? p.cur + 1 : -1);
    },
    forget: function(roomId) { plans.delete(roomId); }
  };
}
module.exports = { create: create, cleanItems: cleanItems, MAX_ITEMS: MAX_ITEMS, TITLE_MAX: TITLE_MAX, MAX_MIN: MAX_MIN };
