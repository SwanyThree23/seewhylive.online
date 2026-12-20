'use strict';
// Short join codes: "K7M2QX" opens a room, its watch party or a panel, so an
// invite can be read out or typed instead of sent as a link.
//
//   issue(kind, target, by) → { code, expiresAt }   (one live code per target)
//   resolve(code)           → { kind, target } | null
//
// kinds: 'room' (target = roomId), 'party' (roomId; opens the watch party),
// 'panel' (target = panel slug). Who may issue is checked by the caller.
// SQLite table join_codes; codes last 7 days. The alphabet drops look-alike
// characters (0/O, 1/I/L), and spaces or dashes typed in a code are ignored.

var crypto = require('crypto');
var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var LEN = 6;
var TTL_MS = 7 * 24 * 3600 * 1000;
var KINDS = { room: 1, party: 1, panel: 1 };

function normalize(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function valid(code) { return new RegExp('^[' + ALPHABET + ']{' + LEN + '}$').test(code); }

function create(opts) {
  var db = opts.db;
  var now = opts.now || function() { return Date.now(); };
  db.exec('CREATE TABLE IF NOT EXISTS join_codes (code TEXT PRIMARY KEY, kind TEXT NOT NULL, target TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS join_codes_target ON join_codes (kind, target)');

  function gen() {
    var b = crypto.randomBytes(LEN), s = '';
    for (var i = 0; i < LEN; i++) s += ALPHABET[b[i] % ALPHABET.length];
    return s;
  }

  function issue(kind, target, by) {
    if (!KINDS[kind] || !target) return null;
    var t = now();
    db.prepare('DELETE FROM join_codes WHERE expires_at < ?').run(t);
    var cur = db.prepare('SELECT code, expires_at FROM join_codes WHERE kind = ? AND target = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1').get(kind, String(target), t);
    if (cur) return { code: cur.code, expiresAt: cur.expires_at };
    for (var i = 0; i < 8; i++) {
      var code = gen();
      try {
        db.prepare('INSERT INTO join_codes (code, kind, target, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(code, kind, String(target), by ? String(by) : null, t, t + TTL_MS);
        return { code: code, expiresAt: t + TTL_MS };
      } catch (e) { /* collision: try another */ }
    }
    return null;
  }

  function resolve(code) {
    var c = normalize(code);
    if (!valid(c)) return null;
    var r = db.prepare('SELECT kind, target, expires_at FROM join_codes WHERE code = ?').get(c);
    if (!r || r.expires_at <= now()) return null;
    return { kind: r.kind, target: r.target };
  }

  return { issue: issue, resolve: resolve };
}

module.exports = { create: create, normalize: normalize, valid: valid, ALPHABET: ALPHABET };
