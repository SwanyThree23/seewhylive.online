'use strict';
// Live-room payments waiting for Stripe (gifts, Super Chats, voice Super
// Chats, merch), kept in SQLite so a paid one is still recorded if the server
// restarted, or the in-memory callback expired, before Stripe confirmed it.
//
// Each payment is committed exactly once: whoever claims it first (the live
// callback, or the webhook's fallback) does the work.

var KEEP_MS = 14 * 24 * 3600 * 1000;

function create(opts) {
  var db = opts.db;
  db.exec('CREATE TABLE IF NOT EXISTS pending_payments (' +
    ' payment_intent_id TEXT PRIMARY KEY,' +
    ' kind TEXT NOT NULL,' +
    ' record TEXT NOT NULL,' +
    ' done INTEGER NOT NULL DEFAULT 0,' +
    ' created_at INTEGER NOT NULL)');
  var stSave  = db.prepare('INSERT OR IGNORE INTO pending_payments (payment_intent_id, kind, record, created_at) VALUES (?, ?, ?, ?)');
  var stClaim = db.prepare('UPDATE pending_payments SET done = 1 WHERE payment_intent_id = ? AND done = 0');
  var stGet   = db.prepare('SELECT kind, record, done FROM pending_payments WHERE payment_intent_id = ?');
  var stPrune = db.prepare('DELETE FROM pending_payments WHERE created_at < ?');

  function save(piId, kind, record) {
    try { stSave.run(String(piId), String(kind), JSON.stringify(record || {}), Date.now()); return true; }
    catch (e) { return false; }
  }

  // The live callback: true unless someone already committed it. A payment
  // that was never saved (save failed) still commits.
  function claimLive(piId) {
    try {
      if (stClaim.run(String(piId)).changes === 1) return true;
      return !stGet.get(String(piId));
    } catch (e) { return true; }
  }

  // The webhook fallback: the saved record if this call claimed it, else null.
  function claimSaved(piId) {
    try {
      var row = stGet.get(String(piId));
      if (!row || row.done) return null;
      if (stClaim.run(String(piId)).changes !== 1) return null;
      var rec = JSON.parse(row.record);
      rec.kind = row.kind;
      return rec;
    } catch (e) { return null; }
  }

  function prune(now) {
    try { return stPrune.run((now || Date.now()) - KEEP_MS).changes; } catch (e) { return 0; }
  }

  return { save: save, claimLive: claimLive, claimSaved: claimSaved, prune: prune };
}

module.exports = { create: create };
