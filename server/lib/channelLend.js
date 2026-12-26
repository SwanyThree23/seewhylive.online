'use strict';
// Channel lending: someone lends one of their own channels (YouTube, Twitch,
// Kick, custom RTMP...) to a co-stream room or panel, so the show also goes
// out there, without anyone else ever seeing their key.
//
//   - The key never leaves the lender's own encrypted vault entry
//     (vault.js, 'costream:<platform>'). A loan stores only WHO lent WHICH
//     platform to WHICH room: no key, no server address.
//   - The host sees "@ana · YouTube 🔒" and a status. Never the key, the
//     ingest server, or anything else of the lender's account.
//   - The lender sees only their own loans and can take any of them back at
//     any time, from the room or from anywhere (GET/DELETE /api/channel-loans).
//   - Hosts and people on stage/panel lend straight away; anyone else's offer
//     waits for the host's OK, so nobody can restream a show without consent.
//   - A loan is for one show: it ends when the broadcast ends, or after
//     MAX_AGE_MS at the latest. Deleting the saved key ends its loans.
//
// While the room is live, index.js keeps an approved loan sending through
// guestFanout (userId 'loan:<id>'), even if the lender leaves the room.

var crypto = require('crypto');

var MAX_PER_LENDER_DEFAULT = 3;      // per room, like a guest's own co-streams
var MAX_PER_ROOM_DEFAULT = 8;
var MAX_AGE_MS = 12 * 3600 * 1000;
var OPEN = ['pending', 'approved'];
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// deps.table / maxPerLender / maxPerRoom: the same rules serve AI-key loans
// (lib/aiKeyLend.js: table ai_key_loans, platform = the AI provider).
function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var T = /^[a-z_]+$/.test(deps.table || '') ? deps.table : 'channel_loans';
  var MAX_PER_LENDER = deps.maxPerLender || MAX_PER_LENDER_DEFAULT;
  var MAX_PER_ROOM = deps.maxPerRoom || MAX_PER_ROOM_DEFAULT;
  db.exec('CREATE TABLE IF NOT EXISTS ' + T + ' (' +
    'id TEXT PRIMARY KEY, room_id TEXT NOT NULL, lender_id TEXT NOT NULL, lender_name TEXT, platform TEXT NOT NULL, ' +
    "status TEXT NOT NULL, note TEXT, created_at INTEGER NOT NULL, decided_at INTEGER, expires_at INTEGER NOT NULL)");
  try { db.exec('ALTER TABLE ' + T + ' ADD COLUMN uses INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* already there */ }
  // The lender's rules (AI keys): which features may use it (null = all) and
  // how many uses before the loan ends by itself (null = no limit).
  try { db.exec('ALTER TABLE ' + T + ' ADD COLUMN allow TEXT'); } catch (e) { /* already there */ }
  try { db.exec('ALTER TABLE ' + T + ' ADD COLUMN max_uses INTEGER'); } catch (e) { /* already there */ }
  db.exec('CREATE INDEX IF NOT EXISTS idx_' + T + '_room ON ' + T + ' (room_id, status)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_' + T + '_lender ON ' + T + ' (lender_id, status)');
  // Activity: every step of a loan and every use, for the lender's eyes only.
  // What it was used for and how it went, never a key, a prompt or a reply.
  var E = T + '_events';
  db.exec('CREATE TABLE IF NOT EXISTS ' + E + ' (id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id TEXT NOT NULL, lender_id TEXT NOT NULL, room_id TEXT, ' +
    'platform TEXT, event TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 1, detail TEXT, room_title TEXT, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_' + E + '_lender ON ' + E + ' (lender_id, at)');
  var KEEP_MS = 90 * 24 * 3600 * 1000;
  var roomTitle = deps.roomTitle || function() { return null; };
  var lastPrune = 0;
  function log(r, event, ok, detail) {
    if (!r) return;
    try {
      db.prepare('INSERT INTO ' + E + ' (loan_id, lender_id, room_id, platform, event, ok, detail, room_title, at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(r.id, r.lender_id, r.room_id, r.platform, event, ok === false ? 0 : 1, detail ? String(detail).slice(0, 80) : null,
          (function() { try { var t = roomTitle(r.room_id); return t ? String(t).slice(0, 80) : null; } catch (e) { return null; } })(), now());
      if (now() - lastPrune > 3600 * 1000) { lastPrune = now(); db.prepare('DELETE FROM ' + E + ' WHERE at < ?').run(now() - KEEP_MS); }
    } catch (e) { /* the log must never break the loan itself */ }
  }

  var err = function(code) { return { ok: false, error: code }; };
  // What anyone but the lender may see: name, platform, status. Nothing else.
  function view(r) {
    return Object.assign(viewBase(r), { allow: r.allow ? String(r.allow).split(',') : null, maxUses: r.max_uses == null ? null : r.max_uses });
  }
  function viewBase(r) {
    return { id: r.id, roomId: r.room_id, lenderId: r.lender_id, lenderName: r.lender_name || 'Guest', platform: r.platform, status: r.status, note: r.note || null, createdAt: r.created_at, uses: r.uses || 0 };
  }
  function get(id) { return typeof id === 'string' ? db.prepare('SELECT * FROM ' + T + ' WHERE id = ?').get(id) : null; }
  function expire() {
    db.prepare("UPDATE " + T + " SET status = 'ended', note = 'expired', decided_at = ? WHERE status IN ('pending','approved') AND expires_at <= ?").run(now(), now());
  }

  // opts: { lenderName, platform, autoApprove, allow: [feature...]|null, maxUses: n|null }. The caller has checked the
  // platform is valid and that the lender has a saved key for it.
  function offer(roomId, lenderId, opts) {
    if (!UUID_RE.test(String(roomId))) return err('bad-room');
    if (!lenderId || /^anon/.test(lenderId)) return err('sign-in-required');
    expire();
    var platform = String(opts.platform || '');
    var open = db.prepare("SELECT * FROM " + T + " WHERE room_id = ? AND status IN ('pending','approved')").all(roomId);
    var dupe = open.filter(function(r) { return r.lender_id === lenderId && r.platform === platform; })[0];
    if (dupe) return { ok: true, loan: view(dupe), already: true };
    if (open.filter(function(r) { return r.lender_id === lenderId; }).length >= MAX_PER_LENDER) return err('lender-limit');
    if (open.length >= MAX_PER_ROOM) return err('room-limit');
    var r = { id: crypto.randomUUID(), room_id: roomId, lender_id: lenderId, lender_name: String(opts.lenderName || 'Guest').slice(0, 40), platform: platform,
      status: opts.autoApprove ? 'approved' : 'pending', created_at: now(), expires_at: now() + MAX_AGE_MS };
    r.allow = cleanAllow(opts.allow); r.max_uses = cleanMax(opts.maxUses); r.uses = 0;
    db.prepare('INSERT INTO ' + T + ' (id, room_id, lender_id, lender_name, platform, status, created_at, decided_at, expires_at, allow, max_uses) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.id, r.room_id, r.lender_id, r.lender_name, r.platform, r.status, r.created_at, opts.autoApprove ? r.created_at : null, r.expires_at, r.allow, r.max_uses);
    log(r, opts.autoApprove ? 'lent' : 'offered');
    return { ok: true, loan: view(r) };
  }

  function cleanAllow(a) {
    if (!Array.isArray(a)) return null;
    var ok = a.map(String).filter(function(x) { return /^[a-z-]{2,20}$/.test(x); }).slice(0, 8);
    return ok.length ? ok.join(',') : '';
  }
  function cleanMax(n) { n = parseInt(n, 10); return n > 0 ? Math.min(n, 1000000) : null; }
  // The lender changes the rules of an open loan. Only the lender can.
  function setRules(lenderId, id, rules) {
    var r = get(id);
    if (!r || r.lender_id !== lenderId || OPEN.indexOf(r.status) === -1) return err('not-found');
    rules = rules || {};
    var allow = 'allow' in rules ? cleanAllow(rules.allow) : r.allow;
    var max = 'maxUses' in rules ? cleanMax(rules.maxUses) : r.max_uses;
    db.prepare('UPDATE ' + T + ' SET allow = ?, max_uses = ? WHERE id = ?').run(allow, max, id);
    log(r, 'rules changed', true, (allow == null ? 'all features' : (allow || 'nothing')) + (max ? ' · up to ' + max + ' uses' : ''));
    var after = get(id);
    if (after.max_uses != null && after.uses >= after.max_uses) endUsedUp(after);
    return { ok: true, loan: view(get(id)) };
  }
  function endUsedUp(r) {
    db.prepare("UPDATE " + T + " SET status = 'ended', note = 'use limit reached', decided_at = ? WHERE id = ? AND status IN ('pending','approved')").run(now(), r.id);
    log(r, 'use limit reached', true, r.max_uses + ' uses');
  }
  // May this open loan serve this feature right now?
  function allows(r, feature) {
    if (!r) return false;
    if (r.allow != null && String(r.allow).split(',').indexOf(feature) === -1) return false;
    return r.max_uses == null || r.uses < r.max_uses;
  }

  // Host's answer. Declining (or removing an approved loan) ends it.
  function decide(roomId, id, approve) {
    var r = get(id);
    if (!r || r.room_id !== roomId || OPEN.indexOf(r.status) === -1) return err('not-found');
    var next = approve ? 'approved' : 'declined';
    log(r, approve ? 'approved' : (r.status === 'approved' ? 'removed by host' : 'declined'), approve);
    db.prepare('UPDATE ' + T + ' SET status = ?, note = ?, decided_at = ? WHERE id = ?').run(next, approve ? null : (r.status === 'approved' ? 'removed by host' : 'declined by host'), now(), id);
    return { ok: true, loan: view(get(id)) };
  }

  // The lender takes it back. Only the lender can.
  function revoke(lenderId, id) {
    var r = get(id);
    if (!r || r.lender_id !== lenderId) return err('not-found');
    if (OPEN.indexOf(r.status) !== -1) { db.prepare("UPDATE " + T + " SET status = 'revoked', note = 'taken back', decided_at = ? WHERE id = ?").run(now(), id); log(r, 'taken back'); }
    return { ok: true, loan: view(get(id)) };
  }

  // The lender deleted the saved key: every open loan of that platform ends.
  function revokePlatform(lenderId, platform) {
    var rows = db.prepare("SELECT * FROM " + T + " WHERE lender_id = ? AND platform = ? AND status IN ('pending','approved')").all(lenderId, platform);
    rows.forEach(function(r) { log(r, 'key deleted'); });
    db.prepare("UPDATE " + T + " SET status = 'revoked', note = 'key deleted', decided_at = ? WHERE lender_id = ? AND platform = ? AND status IN ('pending','approved')").run(now(), lenderId, platform);
    return rows.map(view);
  }

  // A loan's channel would not take the stream (bad key, channel not live-enabled...).
  function fail(id, note) {
    var fr = get(id);
    if (fr && fr.status === 'approved') log(fr, 'failed', false, note || 'the channel refused the stream');
    db.prepare("UPDATE " + T + " SET status = 'failed', note = ?, decided_at = ? WHERE id = ? AND status = 'approved'").run(String(note || 'the channel refused the stream').slice(0, 160), now(), id);
  }

  // The show ended: every loan of the room ends with it.
  function endRoom(roomId) {
    var rows = db.prepare("SELECT * FROM " + T + " WHERE room_id = ? AND status IN ('pending','approved')").all(roomId);
    rows.forEach(function(r) { log(r, 'show ended'); });
    db.prepare("UPDATE " + T + " SET status = 'ended', note = 'show ended', decided_at = ? WHERE room_id = ? AND status IN ('pending','approved')").run(now(), roomId);
    return rows.map(view);
  }

  function forRoom(roomId) {
    expire();
    var since = now() - 6 * 3600 * 1000;
    return db.prepare('SELECT * FROM ' + T + ' WHERE room_id = ? AND (status IN (\'pending\',\'approved\') OR decided_at > ?) ORDER BY created_at').all(roomId, since).map(view);
  }
  function approved(roomId) {
    expire();
    return db.prepare("SELECT * FROM " + T + " WHERE room_id = ? AND status = 'approved'").all(roomId);
  }
  function roomsWithApproved() {
    expire();
    return db.prepare("SELECT DISTINCT room_id FROM " + T + " WHERE status = 'approved'").all().map(function(r) { return r.room_id; });
  }
  function mine(lenderId, roomId) {
    expire();
    var since = now() - 7 * 24 * 3600 * 1000;
    var rows = roomId
      ? db.prepare('SELECT * FROM ' + T + ' WHERE lender_id = ? AND room_id = ? ORDER BY created_at DESC LIMIT 20').all(lenderId, roomId)
      : db.prepare('SELECT * FROM ' + T + ' WHERE lender_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 50').all(lenderId, since);
    return rows.map(view);
  }
  // One more use of a loan (AI keys: each request made with it).
  // what: the feature that used it ('AURA', 'Captions'...); ok: did the service accept it.
  function bump(id, what, ok) {
    db.prepare('UPDATE ' + T + ' SET uses = uses + 1 WHERE id = ?').run(id);
    var r = get(id);
    log(r, 'used', ok !== false, what || null);
    if (r && r.max_uses != null && r.uses >= r.max_uses && OPEN.indexOf(r.status) !== -1) { endUsedUp(r); return { ended: true, roomId: r.room_id }; }
    return { ended: false };
  }
  // A lent channel started (or restarted) sending the show.
  function note(id, event, ok, detail) { log(get(id), event, ok, detail); }
  // The lender's activity, newest first. Nobody else can read it.
  function activity(lenderId, limit) {
    var n = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    return db.prepare('SELECT loan_id, room_id, platform, event, ok, detail, room_title, at FROM ' + E + ' WHERE lender_id = ? ORDER BY at DESC, id DESC LIMIT ?').all(lenderId, n)
      .map(function(e) { return { loanId: e.loan_id, roomId: e.room_id, platform: e.platform, event: e.event, ok: !!e.ok, detail: e.detail || null, roomTitle: e.room_title || null, at: e.at }; });
  }
  // Account deletion.
  function purgeUser(lenderId) { db.prepare('DELETE FROM ' + T + ' WHERE lender_id = ?').run(lenderId); db.prepare('DELETE FROM ' + E + ' WHERE lender_id = ?').run(lenderId); }

  return { offer: offer, decide: decide, revoke: revoke, revokePlatform: revokePlatform, fail: fail, endRoom: endRoom, forRoom: forRoom,
    approved: approved, roomsWithApproved: roomsWithApproved, mine: mine, get: function(id) { var r = get(id); return r ? view(r) : null; }, purgeUser: purgeUser, setRules: setRules, allows: allows, activity: activity, note: note, bump: bump,
    MAX_PER_LENDER: MAX_PER_LENDER, MAX_PER_ROOM: MAX_PER_ROOM };
}

module.exports = { create: create, MAX_AGE_MS: MAX_AGE_MS };
