'use strict';
// Creator discount codes for what fans buy (replays, songs/episodes).
// A creator makes FRIDAY20 = 20% off; a fan enters it on the sale page; the
// lower price goes to checkout and the 90/10 split is worked out on that
// price, exactly like any other price (songShop.split). Nothing about the
// buyer is stored: a use is counted against the checkout session id only.

var crypto = require('crypto');

var CODE_RE = /^[A-Z0-9]{3,20}$/;
var MIN_CENTS = 50;        // the card network's smallest charge
var MAX_CODES = 50;        // per creator

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS fan_codes (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, code TEXT NOT NULL, percent_off INTEGER NOT NULL, ' +
    'max_uses INTEGER, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, UNIQUE (creator_id, code))');
  db.exec('CREATE TABLE IF NOT EXISTS fan_code_uses (session_id TEXT PRIMARY KEY, code_id TEXT NOT NULL, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_fan_code_uses_code ON fan_code_uses (code_id)');

  var err = function(code, message) { return { ok: false, error: code, message: message }; };
  var uses = function(id) { return db.prepare('SELECT COUNT(*) AS n FROM fan_code_uses WHERE code_id = ?').get(id).n; };
  function view(r) {
    var n = uses(r.id);
    var expired = r.expires_at != null && r.expires_at <= now();
    var usedUp = r.max_uses != null && n >= r.max_uses;
    return { id: r.id, code: r.code, percentOff: r.percent_off, maxUses: r.max_uses, uses: n, expiresAt: r.expires_at, active: !!r.active,
      state: !r.active ? 'off' : expired ? 'expired' : usedUp ? 'used-up' : 'on' };
  }
  function normal(code) { return String(code || '').trim().toUpperCase().replace(/[\s-]/g, ''); }

  // opts: { code, percentOff, maxUses, days }
  function add(creatorId, opts) {
    opts = opts || {};
    if (!creatorId || /^anon/.test(creatorId)) return err('sign-in-required', 'Sign in to make codes.');
    var code = normal(opts.code);
    if (!CODE_RE.test(code)) return err('bad-code', 'Use 3 to 20 letters and numbers, like FRIDAY20.');
    var pct = parseInt(opts.percentOff, 10);
    if (!(pct >= 5 && pct <= 90)) return err('bad-percent', 'Pick 5% to 90% off.');
    var max = parseInt(opts.maxUses, 10); max = max > 0 ? Math.min(max, 100000) : null;
    var days = parseInt(opts.days, 10); var exp = days > 0 ? now() + Math.min(days, 366) * 86400000 : null;
    if (db.prepare('SELECT COUNT(*) AS n FROM fan_codes WHERE creator_id = ?').get(creatorId).n >= MAX_CODES) return err('limit', 'You have the most codes you can have. Delete an old one first.');
    if (db.prepare('SELECT 1 FROM fan_codes WHERE creator_id = ? AND code = ?').get(creatorId, code)) return err('taken', 'You already have that code.');
    var r = { id: crypto.randomUUID(), creator_id: creatorId, code: code, percent_off: pct, max_uses: max, expires_at: exp, active: 1, created_at: now() };
    db.prepare('INSERT INTO fan_codes (id, creator_id, code, percent_off, max_uses, expires_at, active, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(r.id, r.creator_id, r.code, r.percent_off, r.max_uses, r.expires_at, r.active, r.created_at);
    return { ok: true, code: view(r) };
  }
  function list(creatorId) {
    return db.prepare('SELECT * FROM fan_codes WHERE creator_id = ? ORDER BY created_at DESC').all(String(creatorId)).map(view);
  }
  function setActive(creatorId, id, on) {
    var r = db.prepare('SELECT * FROM fan_codes WHERE id = ? AND creator_id = ?').get(String(id), String(creatorId));
    if (!r) return err('not-found', 'Not found.');
    db.prepare('UPDATE fan_codes SET active = ? WHERE id = ?').run(on ? 1 : 0, r.id);
    return { ok: true, code: view(Object.assign(r, { active: on ? 1 : 0 })) };
  }
  function remove(creatorId, id) {
    var r = db.prepare('SELECT id FROM fan_codes WHERE id = ? AND creator_id = ?').get(String(id), String(creatorId));
    if (!r) return err('not-found', 'Not found.');
    db.prepare('DELETE FROM fan_codes WHERE id = ?').run(r.id);
    return { ok: true };
  }

  // The price after a creator's code, or why the code doesn't work.
  // Never raises the price, never goes under MIN_CENTS (the code then can't apply).
  function quote(creatorId, code, priceCents) {
    var c = normal(code);
    if (!c) return err('no-code', 'Enter a code.');
    var r = db.prepare('SELECT * FROM fan_codes WHERE creator_id = ? AND code = ?').get(String(creatorId), c);
    if (!r) return err('invalid', 'That code doesn’t work for this creator.');
    var v = view(r);
    if (v.state === 'off') return err('invalid', 'That code doesn’t work for this creator.');
    if (v.state === 'expired') return err('expired', 'That code has ended.');
    if (v.state === 'used-up') return err('used-up', 'That code has been used up.');
    var price = Math.round(priceCents * (100 - r.percent_off) / 100);
    if (price >= priceCents) return err('invalid', 'That code doesn’t lower this price.');
    if (price < MIN_CENTS) return err('too-low', 'That code would make this cheaper than the smallest card payment.');
    return { ok: true, codeId: r.id, code: r.code, percentOff: r.percent_off, fullCents: priceCents, priceCents: price };
  }
  // A paid checkout used this code. Once per session, however often it's checked.
  function redeem(codeId, sessionId) {
    if (!codeId || !sessionId) return false;
    return db.prepare('INSERT OR IGNORE INTO fan_code_uses (session_id, code_id, at) VALUES (?,?,?)').run(String(sessionId), String(codeId), now()).changes === 1;
  }
  function purgeUser(creatorId) {
    var ids = db.prepare('SELECT id FROM fan_codes WHERE creator_id = ?').all(String(creatorId)).map(function(r) { return r.id; });
    ids.forEach(function(id) { db.prepare('DELETE FROM fan_code_uses WHERE code_id = ?').run(id); });
    db.prepare('DELETE FROM fan_codes WHERE creator_id = ?').run(String(creatorId));
  }

  return { add: add, list: list, setActive: setActive, remove: remove, quote: quote, redeem: redeem, purgeUser: purgeUser };
}

module.exports = { create: create, MIN_CENTS: MIN_CENTS };
