'use strict';
// A host's standing choice: start "AI transcript of the whole stage" by itself
// in every show they host (lib/stageTranscriber.js). Guests are still asked in
// every show; this only saves the host from switching it on each time.
var SAFE = /^[A-Za-z0-9_-]{1,64}$/;

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS stage_tx_pref (host_user_id TEXT PRIMARY KEY, always_on INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  function get(userId) {
    if (!SAFE.test(String(userId || ''))) return false;
    var r = db.prepare('SELECT always_on FROM stage_tx_pref WHERE host_user_id = ?').get(String(userId));
    return !!(r && r.always_on);
  }
  function set(userId, on) {
    if (!SAFE.test(String(userId || '')) || String(userId).indexOf('anon') === 0) return false;
    if (!on) { db.prepare('DELETE FROM stage_tx_pref WHERE host_user_id = ?').run(String(userId)); return false; }
    db.prepare('INSERT INTO stage_tx_pref (host_user_id, always_on, updated_at) VALUES (?, 1, ?) ON CONFLICT(host_user_id) DO UPDATE SET always_on = 1, updated_at = excluded.updated_at').run(String(userId), now());
    return true;
  }
  function purgeUser(userId) { db.prepare('DELETE FROM stage_tx_pref WHERE host_user_id = ?').run(String(userId)); }
  return { get: get, set: set, purgeUser: purgeUser };
}
module.exports = { create: create };
