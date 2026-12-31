'use strict';
// Acceptance record: when a signed-in person agreed to the policies, and to
// which version. One row per person per version; nothing else is kept (no IP,
// no device). The current version is the date on public/legal.html.

var CURRENT = '2026-12-30';
var VERSION_RE = /^\d{4}-\d{2}-\d{2}$/;

function init(db, opts) {
  var now = (opts && opts.now) || function () { return Date.now(); };
  db.exec(
    'CREATE TABLE IF NOT EXISTS legal_acceptances (' +
    '  user_id     TEXT NOT NULL,' +
    '  version     TEXT NOT NULL,' +
    '  where_from  TEXT,' +
    '  accepted_at INTEGER NOT NULL,' +
    '  PRIMARY KEY (user_id, version)' +
    ');'
  );
  var qIns = db.prepare('INSERT OR IGNORE INTO legal_acceptances (user_id, version, where_from, accepted_at) VALUES (?,?,?,?)');
  var qMine = db.prepare('SELECT version, where_from, accepted_at FROM legal_acceptances WHERE user_id = ? ORDER BY accepted_at DESC LIMIT 20');

  function accept(userId, version, whereFrom) {
    if (!userId) return { ok: false, reason: 'sign_in' };
    var v = String(version || CURRENT);
    if (!VERSION_RE.test(v) || v > CURRENT) return { ok: false, reason: 'version' };
    var w = ['age_gate', 'sign_up', 'support', 'settings'].indexOf(whereFrom) >= 0 ? whereFrom : null;
    var r = qIns.run(String(userId), v, w, now());
    return { ok: true, recorded: r.changes > 0 };
  }

  function status(userId) {
    var rows = qMine.all(String(userId)).map(function (r) { return { version: r.version, from: r.where_from, acceptedAt: r.accepted_at }; });
    return { current: CURRENT, acceptedCurrent: rows.some(function (r) { return r.version === CURRENT; }), history: rows };
  }

  return { accept: accept, status: status };
}

module.exports = { init: init, CURRENT: CURRENT };
