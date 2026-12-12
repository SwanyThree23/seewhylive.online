'use strict';
// Live, read-only links a creator gives a sponsor (lib/broadcastStats liveFor).
// The token is returned once, at creation, and stored only as a SHA-256 hash,
// like a stream key: a leaked database row cannot be turned back into a link.

var crypto = require('crypto');

var MAX_ACTIVE = 10;
var MIN_DAYS = 1, MAX_DAYS = 30, DEFAULT_DAYS = 7;
var TOKEN_RE = /^sl_[A-Za-z0-9_-]{32}$/;
var ID_RE = /^[0-9a-f]{12}$/;

function hash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function cleanLabel(v) { return String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60) || 'Live stats'; }

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS sponsor_links (id TEXT PRIMARY KEY, host_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,' +
    ' label TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER, last_viewed_at INTEGER, views INTEGER DEFAULT 0)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_sl_host ON sponsor_links(host_id)');

  function shape(r) {
    var t = now();
    return { id: r.id, label: r.label, createdAt: r.created_at, expiresAt: r.expires_at, revoked: !!r.revoked_at,
      active: !r.revoked_at && r.expires_at > t, views: r.views || 0, lastViewedAt: r.last_viewed_at || null };
  }

  function activeCount(hostId) {
    return db.prepare('SELECT COUNT(*) c FROM sponsor_links WHERE host_id = ? AND revoked_at IS NULL AND expires_at > ?').get(String(hostId), now()).c;
  }

  function make(hostId, o) {
    o = o || {};
    if (!hostId) return { error: 'host required' };
    if (activeCount(hostId) >= MAX_ACTIVE) return { error: 'You have ' + MAX_ACTIVE + ' active links. Revoke one first.' };
    var days = Math.round(Number(o.days) || DEFAULT_DAYS);
    days = Math.max(MIN_DAYS, Math.min(MAX_DAYS, days));
    var token = 'sl_' + crypto.randomBytes(24).toString('base64url');
    var id = crypto.randomBytes(6).toString('hex');
    var t = now();
    db.prepare('INSERT INTO sponsor_links (id, host_id, token_hash, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, String(hostId), hash(token), cleanLabel(o.label), t, t + days * 86400000);
    var out = shape(db.prepare('SELECT * FROM sponsor_links WHERE id = ?').get(id));
    out.token = token;
    return out;
  }

  function list(hostId) {
    return db.prepare('SELECT * FROM sponsor_links WHERE host_id = ? ORDER BY created_at DESC LIMIT 50').all(String(hostId)).map(shape);
  }

  function revoke(hostId, id) {
    if (!ID_RE.test(String(id))) return false;
    return db.prepare('UPDATE sponsor_links SET revoked_at = ? WHERE id = ? AND host_id = ? AND revoked_at IS NULL').run(now(), String(id), String(hostId)).changes > 0;
  }

  // token → { hostId, label, expiresAt } for an active link, else null. Counts the view.
  function resolve(token) {
    if (!TOKEN_RE.test(String(token || ''))) return null;
    var r = db.prepare('SELECT * FROM sponsor_links WHERE token_hash = ?').get(hash(token));
    if (!r || r.revoked_at || r.expires_at <= now()) return null;
    db.prepare('UPDATE sponsor_links SET views = views + 1, last_viewed_at = ? WHERE id = ?').run(now(), r.id);
    return { hostId: r.host_id, label: r.label, expiresAt: r.expires_at };
  }

  return { make: make, list: list, revoke: revoke, resolve: resolve };
}

module.exports = { create: create, MAX_ACTIVE: MAX_ACTIVE, MAX_DAYS: MAX_DAYS, cleanLabel: cleanLabel };
