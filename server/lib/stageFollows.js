'use strict';
// "Followed by the stage": which audience members someone on stage follows,
// so the room can list them first (a middle tier above everyone else).
//
// Only the set of followed audience ids leaves the server, never who follows
// whom. Results are cached per room for ttlMs and keyed by the exact stage
// and audience, so a busy room doesn't query on every roster change.

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var MAX_STAGE = 30;
var MAX_AUDIENCE = 500;

function clean(ids, max) {
  var seen = new Set();
  (ids || []).forEach(function(id) {
    var s = String(id || '');
    if (UUID_RE.test(s) && seen.size < max) seen.add(s.toLowerCase());
  });
  return Array.from(seen).sort();
}

function create(opts) {
  opts = opts || {};
  var query = opts.query;                 // async (stageIds, audienceIds) => [followedId]
  var now = opts.now || Date.now;
  var ttlMs = opts.ttlMs || 15000;
  var cache = new Map();                  // roomId -> { sig, at, ids, pending }

  async function get(roomId, stageIds, audienceIds) {
    var stage = clean(stageIds, MAX_STAGE);
    var stageSet = new Set(stage);
    var audience = clean(audienceIds, MAX_AUDIENCE).filter(function(id) { return !stageSet.has(id); });
    if (!stage.length || !audience.length || typeof query !== 'function') return [];
    var sig = stage.join(',') + '|' + audience.join(',');
    var hit = cache.get(roomId);
    if (hit && hit.sig === sig) {
      if (hit.pending) return hit.pending;
      if (now() - hit.at < ttlMs) return hit.ids;
    }
    var entry = { sig: sig, at: now(), ids: [], pending: null };
    entry.pending = Promise.resolve()
      .then(function() { return query(stage, audience); })
      .then(function(rows) {
        var allowed = new Set(audience);
        entry.ids = clean(rows, MAX_AUDIENCE).filter(function(id) { return allowed.has(id); });
        entry.at = now();
        return entry.ids;
      })
      .catch(function() { entry.ids = []; entry.at = now(); return []; })
      .finally(function() { entry.pending = null; });
    cache.set(roomId, entry);
    return entry.pending;
  }

  function clear(roomId) { cache.delete(roomId); }

  return { get: get, clear: clear };
}

module.exports = { create: create, clean: clean };
