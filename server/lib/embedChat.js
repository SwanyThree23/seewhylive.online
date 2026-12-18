'use strict';
// Read-only chat for the embeddable player (/embed/<room>): the latest
// messages plus a stage / audience split for the panel header. Same watch gate
// as the player itself. Usernames are the public chat names; nothing else
// about a sender is sent. One cached answer per room for a few seconds, so a
// big embed audience polling every few seconds costs one query.

var CACHE_MS = 3000;
var LIMIT = 30;

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  var cache = new Map(); // roomId -> { at, messages }

  function recent(roomId) {
    var c = cache.get(roomId);
    var t = now();
    if (c && t - c.at < CACHE_MS) return c.messages;
    var rows = [];
    try {
      rows = db.prepare('SELECT id, username, message, ts FROM chat_history WHERE room_id = ? ORDER BY ts DESC LIMIT ?').all(roomId, LIMIT).reverse();
    } catch (e) { rows = []; }
    var messages = rows.map(function (r) {
      return { id: r.id, username: String(r.username || 'Guest').slice(0, 40), message: String(r.message || '').slice(0, 500), ts: r.ts };
    });
    cache.set(roomId, { at: t, messages: messages });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return messages;
  }

  // counts: { stage, watching, watchers: [{ n, device }] } from the caller.
  function view(roomId, sinceTs, counts) {
    var all = recent(roomId);
    var since = Number(sinceTs) || 0;
    return {
      messages: since ? all.filter(function (m) { return m.ts > since; }) : all,
      stage: Math.max(0, Number(counts && counts.stage) || 0),
      watching: Math.max(0, Number(counts && counts.watching) || 0),
      watchers: (counts && counts.watchers) || []
    };
  }

  return { view: view, recent: recent };
}

module.exports = { create: create, CACHE_MS: CACHE_MS, LIMIT: LIMIT };
