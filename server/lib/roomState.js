'use strict';
// Versioned, per-key room state for multi-device sync (docs/MULTIPLAYER_ARCHITECTURE.md, Phase 2).
//
// Each key carries its own version so two producers editing different keys
// never conflict; two editing the SAME key from a stale base do, and the loser
// gets the current value back to roll its optimistic update back.
//
//   state:get                        → ack { ok, v, keys: { k: { value, v, by, at } } }
//   state:patch { key, value, baseV } → ack { ok, v, entry } | { ok:false, error, entry }
//   state:changed { key, entry, v }   ← broadcast to the room
//
// Legacy events (chyron-update, ticker-start, ...) write through with touch(),
// so old and new clients see the same state.

var MAX_ROOMS = 5000;

function str(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : null; }

// Validators return the stored value, or undefined to refuse. null clears.
var KEYS = {
  chyron: function(v) {
    if (v === null) return null;
    if (!v || typeof v !== 'object') return undefined;
    var text = str(v.text, 120);
    if (!text) return null;
    var sub = str(v.subtitle, 120);
    var type = str(v.type, 20);
    var color = typeof v.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v.color) ? v.color : null;
    return { text: text, subtitle: sub || '', type: type || 'lower-third', color: color || '#C9A84C' };
  },
  ticker: function(v) {
    if (v === null) return null;
    var text = str(v && typeof v === 'object' ? v.text : v, 200);
    return text ? { text: text } : null;
  },
  brb: function(v) {
    if (v === null || v === false) return null;
    var msg = str(v && typeof v === 'object' ? v.msg : (v === true ? '' : v), 100);
    return { msg: msg || '' };
  },
  goal: function(v) {
    if (v === null) return null;
    if (!v || typeof v !== 'object') return undefined;
    var TYPES = ['viewers', 'revenue', 'duration', 'gifts', 'loves'];
    var type = TYPES.indexOf(String(v.type)) >= 0 ? String(v.type) : 'viewers';
    var target = Math.floor(Number(v.target));
    if (!Number.isFinite(target) || target <= 0) return undefined;
    return { type: type, target: Math.min(target, 10000000), label: str(v.label, 80) || null };
  },
  layout: function(v) {
    var L = ['grid', 'featured', 'split'];
    return L.indexOf(v) >= 0 ? v : undefined;
  },
  pinned: function(v) {
    if (v === null) return null;
    var id = str(v, 64);
    return id && /^[\w-]{1,64}$/.test(id) ? id : undefined;
  },
  stageLocked: function(v) { return typeof v === 'boolean' ? v : undefined; },
  // Stage background from the frontend's generated library (an id like
  // 'ocean-glow') or an AI background ('ai-' + 16 hex); null = none.
  stageBg: function(v) {
    if (v === null) return null;
    return typeof v === 'string' && (/^[a-z]{2,16}-[a-z]{2,16}$/.test(v) || /^ai-[a-f0-9]{16}$/.test(v)) ? v : undefined;
  },
  // Guest Destinations: may panelists push the show to their own channels?
  // null (unset) = allowed; false = host switched it off.
  coStream: function(v) { return typeof v === 'boolean' ? v : undefined; }
};

var EDIT_ROLES = { host: 1, owner: 1, admin: 1, cohost: 1 };

function create() {
  var rooms = new Map();

  function bucket(roomId, make) {
    var b = rooms.get(roomId);
    if (!b && make) {
      if (rooms.size >= MAX_ROOMS) {
        // Evict the least recently touched room.
        var oldestId = null, oldestAt = Infinity;
        rooms.forEach(function(rb, id) { if (rb.at < oldestAt) { oldestAt = rb.at; oldestId = id; } });
        if (oldestId) rooms.delete(oldestId);
      }
      b = { v: 0, at: Date.now(), keys: {} };
      rooms.set(roomId, b);
    }
    return b || null;
  }

  function entryOf(b, key) {
    var e = b && b.keys[key];
    return e ? { value: e.value, v: e.v, by: e.by, at: e.at } : { value: null, v: 0, by: null, at: 0 };
  }

  function write(b, key, value, by, now) {
    b.v += 1;
    b.at = now;
    b.keys[key] = { value: value, v: b.v, by: by || null, at: now };
    return entryOf(b, key);
  }

  return {
    KEYS: Object.keys(KEYS),

    snapshot: function(roomId) {
      var b = bucket(roomId, false);
      var keys = {};
      Object.keys(KEYS).forEach(function(k) { keys[k] = entryOf(b, k); });
      return { v: b ? b.v : 0, keys: keys };
    },

    get: function(roomId, key) { return entryOf(bucket(roomId, false), key); },

    // actor: { role, name }
    patch: function(roomId, key, value, baseV, actor, now) {
      if (!Object.prototype.hasOwnProperty.call(KEYS, key)) return { ok: false, error: 'unknown-key' };
      var b = bucket(roomId, true);
      if (!actor || !EDIT_ROLES[actor.role]) return { ok: false, error: 'forbidden', entry: entryOf(b, key) };
      var clean = KEYS[key](value);
      if (clean === undefined) return { ok: false, error: 'invalid', entry: entryOf(b, key) };
      var cur = entryOf(b, key);
      if (typeof baseV === 'number' && baseV !== cur.v) return { ok: false, error: 'conflict', entry: cur };
      var entry = write(b, key, clean, actor.name || null, now || Date.now());
      return { ok: true, v: b.v, entry: entry };
    },

    // Several keys at once (a scene switch): all checked first, then all
    // written, so a scene never half-applies. Last write wins (no baseV).
    patchMany: function(roomId, changes, actor, now) {
      if (!Array.isArray(changes) || !changes.length || changes.length > 8) return { ok: false, error: 'bad-request' };
      var b = bucket(roomId, true);
      if (!actor || !EDIT_ROLES[actor.role]) return { ok: false, error: 'forbidden' };
      var seen = {};
      var clean = [];
      for (var i = 0; i < changes.length; i++) {
        var c = changes[i] || {};
        if (typeof c.key !== 'string' || !Object.prototype.hasOwnProperty.call(KEYS, c.key)) return { ok: false, error: 'unknown-key', key: c.key };
        if (seen[c.key]) return { ok: false, error: 'duplicate-key', key: c.key };
        seen[c.key] = 1;
        var v = KEYS[c.key](c.value);
        if (v === undefined) return { ok: false, error: 'invalid', key: c.key };
        clean.push({ key: c.key, value: v });
      }
      var t = now || Date.now();
      var entries = clean.map(function(c) { return { key: c.key, entry: write(b, c.key, c.value, actor.name || null, t) }; });
      return { ok: true, v: b.v, entries: entries };
    },

    // Write-through from legacy socket events (already permission-checked).
    touch: function(roomId, key, value, by, now) {
      if (!Object.prototype.hasOwnProperty.call(KEYS, key)) return null;
      var clean = KEYS[key](value);
      if (clean === undefined) return null;
      var b = bucket(roomId, true);
      var entry = write(b, key, clean, by, now || Date.now());
      return { v: b.v, entry: entry };
    },

    drop: function(roomId) { rooms.delete(roomId); },
    size: function() { return rooms.size; }
  };
}

module.exports = { create: create, EDIT_ROLES: EDIT_ROLES };
