'use strict';
// Pair a TV / big screen to a room with a 6-digit code instead of typing a URL
// or signing in on the TV. The host creates a code on their phone/laptop; the
// TV enters it at /?pair, claims it once, and opens the room's stage view.

var crypto = require('crypto');

var TTL_SEC = 600;
var MAX_ACTIVE_PER_USER = 3;
var VIEWS = { stage: 1, control: 1 };

function init(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS display_pairings (' +
    '  code        TEXT PRIMARY KEY,' +
    '  room_id     TEXT NOT NULL,' +
    '  user_id     TEXT NOT NULL,' +
    "  view        TEXT NOT NULL DEFAULT 'stage'," +
    '  created_at  INTEGER NOT NULL,' +
    '  expires_at  INTEGER NOT NULL,' +
    '  claimed_at  INTEGER' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_display_pairings_user ON display_pairings(user_id, expires_at);'
  );

  var qPurge = db.prepare('DELETE FROM display_pairings WHERE expires_at < ?');
  var qActive = db.prepare('SELECT COUNT(*) AS n FROM display_pairings WHERE user_id = ? AND claimed_at IS NULL AND expires_at >= ?');
  var qInsert = db.prepare('INSERT INTO display_pairings (code, room_id, user_id, view, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)');
  var qGet = db.prepare('SELECT code, room_id, view, expires_at, claimed_at FROM display_pairings WHERE code = ?');
  var qClaim = db.prepare('UPDATE display_pairings SET claimed_at = ? WHERE code = ? AND claimed_at IS NULL AND expires_at >= ?');

  function nowSec() { return Math.floor(Date.now() / 1000); }

  return {
    TTL_SEC: TTL_SEC,

    create: function(roomId, userId, view, atSec) {
      var t = atSec || nowSec();
      qPurge.run(t - 3600);
      if (qActive.get(userId, t).n >= MAX_ACTIVE_PER_USER) return { ok: false, error: 'too-many-codes' };
      var v = VIEWS[view] ? view : 'stage';
      for (var i = 0; i < 8; i++) {
        var code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        try {
          qInsert.run(code, roomId, userId, v, t, t + TTL_SEC);
          return { ok: true, code: code, view: v, expiresAt: t + TTL_SEC };
        } catch (e) { /* collision: try another code */ }
      }
      return { ok: false, error: 'busy' };
    },

    claim: function(code, atSec) {
      var t = atSec || nowSec();
      var c = String(code || '').replace(/\D/g, '');
      if (c.length !== 6) return { ok: false, error: 'invalid' };
      var row = qGet.get(c);
      if (!row || row.expires_at < t) return { ok: false, error: 'invalid' };
      if (row.claimed_at) return { ok: false, error: 'used' };
      if (qClaim.run(t, c, t).changes !== 1) return { ok: false, error: 'used' };
      return { ok: true, roomId: row.room_id, view: row.view };
    }
  };
}

module.exports = { init: init, TTL_SEC: TTL_SEC };
