'use strict';
// Trust & safety: user reports, automatic escalation, a chat guard and an
// audit log of every safety action.
//
// Reports
//   Anyone in a room can report someone (with a category). Duplicate reports
//   (same reporter, person and category within 10 minutes) count once, and a
//   reporter can file at most 10 an hour, so reports can't be spammed.
//   Escalation counts distinct reporters in the same room over 10 minutes:
//     * 3 or more              → the person is muted in that room's chat for 30 minutes
//     * minor_safety from 2+   → suspected minor: off camera and out of the room
//                                until an ID check (see ageAssurance.flagMinor)
//     * any minor_safety, child_exploitation or self_harm report → hosts and the
//       admin queue see it as urgent right away
//
// Chat guard
//   Messages from viewers have phone numbers, email addresses, street
//   addresses and off-platform payment handles (Cash App, Venmo, PayPal,
//   Zelle, Chime) replaced, to stop doxxing, grooming moves off-platform and
//   payment scams. Hosts and co-hosts are not filtered.

var CATEGORIES = {
  minor_safety:       { label: 'May be under 18',            urgent: true },
  child_exploitation: { label: 'Child sexual exploitation',  urgent: true },
  self_harm:          { label: 'Self-harm or suicide risk',   urgent: true },
  violence:           { label: 'Violence or threats',        urgent: false },
  harassment:         { label: 'Harassment or bullying',     urgent: false },
  hate:               { label: 'Hate speech',                urgent: false },
  sexual:             { label: 'Sexual content',             urgent: false },
  scam:               { label: 'Scam or fraud',              urgent: false },
  impersonation:      { label: 'Impersonation',              urgent: false },
  spam:               { label: 'Spam',                       urgent: false },
  other:              { label: 'Something else',             urgent: false },
};

var WINDOW_MS = 10 * 60 * 1000;
var MUTE_AFTER = 3;
var MINOR_FLAG_AFTER = 2;
var MUTE_MS = 30 * 60 * 1000;
var REPORTS_PER_HOUR = 10;

function ensureSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS safety_reports (' +
    '  id INTEGER PRIMARY KEY AUTOINCREMENT,' +
    '  room_id TEXT,' +
    '  reporter_key TEXT NOT NULL,' +
    '  target_user_id TEXT NOT NULL,' +
    '  target_name TEXT,' +
    '  category TEXT NOT NULL,' +
    '  details TEXT,' +
    '  message_excerpt TEXT,' +
    '  urgent INTEGER NOT NULL DEFAULT 0,' +
    "  status TEXT NOT NULL DEFAULT 'open'," +
    '  action TEXT,' +
    '  resolved_by TEXT,' +
    '  resolved_at INTEGER,' +
    '  created_at INTEGER NOT NULL' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_safety_reports_target ON safety_reports(target_user_id, room_id, created_at);' +
    'CREATE INDEX IF NOT EXISTS idx_safety_reports_status ON safety_reports(status, urgent, created_at);' +
    'CREATE TABLE IF NOT EXISTS safety_audit (' +
    '  id INTEGER PRIMARY KEY AUTOINCREMENT,' +
    '  actor_id TEXT,' +
    '  action TEXT NOT NULL,' +
    '  target_user_id TEXT,' +
    '  room_id TEXT,' +
    '  detail TEXT,' +
    '  created_at INTEGER NOT NULL' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_safety_audit_target ON safety_audit(target_user_id, created_at);'
  );
}

// ── chat guard ──────────────────────────────────────────────────────────────
var GUARDS = [
  { kind: 'email',   re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // 10+ digits, optionally with +, spaces, dots, dashes or brackets: phone numbers
  { kind: 'phone',   re: /(?:\+?\d[\s().-]*){10,}/g },
  { kind: 'payment', re: /(?:^|\s)\$[A-Za-z][A-Za-z0-9_-]{1,20}\b/g },  // $cashtag
  { kind: 'payment', re: /\b(?:cash\s?app|venmo|paypal(?:\.me)?|zelle|chime)\b[\s:@/.-]*(?:me\b[\s:@/]*)?@?[A-Za-z0-9._-]{2,}/gi },
  { kind: 'payment', re: /\b(?:cash\.app|venmo\.com|paypal\.me)\/\S+/gi },
  { kind: 'address', re: /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s){1,4}(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|way|place|pl|terrace|ter|circle|cir|highway|hwy)\b\.?/gi },
];
var REPLACEMENT = { email: '[email hidden]', phone: '[number hidden]', payment: '[off-platform payment removed]', address: '[address hidden]' };

function guardChat(text) {
  var out = String(text == null ? '' : text);
  var kinds = [];
  GUARDS.forEach(function(g) {
    g.re.lastIndex = 0;
    out = out.replace(g.re, function(m) {
      if (kinds.indexOf(g.kind) < 0) kinds.push(g.kind);
      var lead = /^\s/.test(m) ? m.match(/^\s+/)[0] : '';
      return lead + REPLACEMENT[g.kind];
    });
  });
  return { text: out, redacted: kinds };
}

// ── secret guard ────────────────────────────────────────────────────────────
// Stream keys, ingest URLs that carry one, and API keys never go out in chat
// or DMs, whoever sends them (hosts paste their own key by mistake most).
// Only the fact that something was hidden is recorded, never the value.
var SECRET_RES = [
  /\brtmps?:\/\/\S*(?:[?&](?:key|token|secret)=|\/[A-Za-z0-9_-]{16,})\S*/gi, // ingest URL with a key in it
  /\b(?:key|token|secret|stream_key|api_key)=[A-Za-z0-9._~-]{8,}/gi,          // ...?key=<value>
  /\b[a-z0-9]{4}(?:-[a-z0-9]{4}){4}\b/gi,                                     // 5×4 stream key format
  /\blive_\d{5,}_[A-Za-z0-9]{16,}\b/g,                                        // live_<id>_<key> stream keys
  /\b(?:sk|rk|pk)[-_](?:(?:live|test|proj|or-v1|ant-api\d*)[-_])?[A-Za-z0-9_-]{20,}/g, // sk-… / sk_live_… API keys
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
];
var UUID_ONLY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var LONG_RUN = /[A-Za-z0-9_-]{32,}/g; // a long random-looking run: letters and digits mixed
var SECRET_TEXT = '[key hidden]';

function guardSecrets(text) {
  var out = String(text == null ? '' : text);
  var hidden = false;
  SECRET_RES.forEach(function(re) {
    re.lastIndex = 0;
    out = out.replace(re, function() { hidden = true; return SECRET_TEXT; });
  });
  LONG_RUN.lastIndex = 0;
  out = out.replace(LONG_RUN, function(m, offset, whole) {
    if (UUID_ONLY.test(m) || !/[A-Za-z]/.test(m) || !/\d/.test(m)) return m;
    // Inside an ordinary web link (video ids, room links...): leave it.
    var start = whole.lastIndexOf(' ', offset) + 1;
    if (/^https?:\/\//i.test(whole.slice(start, offset + 1)) && !/[?&](?:key|token|secret)=/i.test(whole.slice(start, offset))) return m;
    hidden = true; return SECRET_TEXT;
  });
  return { text: out, hidden: hidden };
}

function create(opts) {
  opts = opts || {};
  var db = opts.db;
  var now = opts.now || function() { return Date.now(); };
  ensureSchema(db);
  var reporterHits = new Map(); // reporterKey -> [ts]
  var mutes = new Map();        // roomId -> Map(userId -> until)

  function audit(actorId, action, targetUserId, roomId, detail) {
    try {
      db.prepare('INSERT INTO safety_audit (actor_id, action, target_user_id, room_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(actorId ? String(actorId) : null, String(action), targetUserId ? String(targetUserId) : null, roomId ? String(roomId) : null, detail == null ? null : String(detail).slice(0, 500), Math.floor(now() / 1000));
    } catch (e) { /* the audit log must never break the action itself */ }
  }

  function report(r) {
    r = r || {};
    var cat = CATEGORIES[r.category];
    if (!cat) return { ok: false, reason: 'bad_category' };
    var target = String(r.targetUserId || '');
    var reporter = String(r.reporterKey || '');
    if (!target || !reporter) return { ok: false, reason: 'bad_request' };
    if (target === reporter) return { ok: false, reason: 'self' };
    var t = now();
    var hits = (reporterHits.get(reporter) || []).filter(function(x) { return t - x < 60 * 60 * 1000; });
    if (hits.length >= REPORTS_PER_HOUR) return { ok: false, reason: 'rate_limited' };
    var sec = Math.floor(t / 1000);
    var since = Math.floor((t - WINDOW_MS) / 1000);
    var roomId = r.roomId ? String(r.roomId) : null;
    var dup = db.prepare('SELECT id FROM safety_reports WHERE reporter_key = ? AND target_user_id = ? AND category = ? AND created_at >= ? LIMIT 1')
      .get(reporter, target, r.category, since);
    if (dup) return { ok: true, duplicate: true, id: dup.id, escalate: null, urgent: cat.urgent };
    hits.push(t);
    if (reporterHits.size > 20000) reporterHits.clear();
    reporterHits.set(reporter, hits);
    var info = db.prepare('INSERT INTO safety_reports (room_id, reporter_key, target_user_id, target_name, category, details, message_excerpt, urgent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(roomId, reporter, target, String(r.targetName || '').slice(0, 40), r.category, String(r.details || '').slice(0, 1000), String(r.messageExcerpt || '').slice(0, 500), cat.urgent ? 1 : 0, sec);
    var distinct = function(catFilter) {
      var sql = 'SELECT COUNT(DISTINCT reporter_key) AS n FROM safety_reports WHERE target_user_id = ? AND created_at >= ?' +
        (roomId ? ' AND room_id = ?' : ' AND room_id IS NULL') + (catFilter ? ' AND category = ?' : '');
      var args = [target, since];
      if (roomId) args.push(roomId);
      if (catFilter) args.push(catFilter);
      var stmt = db.prepare(sql);
      return stmt.get.apply(stmt, args).n;
    };
    var all = distinct(null);
    var minor = r.category === 'minor_safety' ? distinct('minor_safety') : 0;
    var escalate = null;
    if (minor >= MINOR_FLAG_AFTER) escalate = 'flag_minor';
    else if (all >= MUTE_AFTER && roomId) escalate = 'mute';
    audit(reporter, 'report:' + r.category, target, roomId, 'reporters=' + all + (escalate ? ' escalate=' + escalate : ''));
    return { ok: true, id: Number(info.lastInsertRowid), distinctReporters: all, escalate: escalate, urgent: cat.urgent };
  }

  function mute(roomId, userId, ms) {
    if (!mutes.has(roomId)) mutes.set(roomId, new Map());
    mutes.get(roomId).set(String(userId), now() + (ms || MUTE_MS));
  }
  function isMuted(roomId, userId) {
    var m = mutes.get(roomId);
    var until = m && m.get(String(userId));
    if (!until) return false;
    if (until > now()) return true;
    m.delete(String(userId));
    return false;
  }
  function forgetRoom(roomId) { mutes.delete(roomId); }

  function list(status, limit) {
    var st = status === 'resolved' ? 'resolved' : 'open';
    return db.prepare('SELECT id, room_id, target_user_id, target_name, category, details, message_excerpt, urgent, status, action, resolved_by, resolved_at, created_at FROM safety_reports WHERE status = ? ORDER BY urgent DESC, created_at DESC LIMIT ?')
      .all(st, Math.max(1, Math.min(200, limit || 50)));
  }

  // For the admin queue's header: how many are open, and how many urgent.
  function counts() {
    var r = db.prepare("SELECT COUNT(*) AS open, COALESCE(SUM(urgent), 0) AS urgent FROM safety_reports WHERE status = 'open'").get();
    return { open: r.open || 0, urgent: r.urgent || 0 };
  }

  function resolve(id, by, action) {
    var ok = ['dismissed', 'warned', 'removed', 'flag_minor', 'banned'].indexOf(action) >= 0;
    if (!ok) return { ok: false, reason: 'bad_action' };
    var row = db.prepare('SELECT * FROM safety_reports WHERE id = ?').get(id);
    if (!row) return { ok: false, reason: 'not_found' };
    db.prepare("UPDATE safety_reports SET status = 'resolved', action = ?, resolved_by = ?, resolved_at = ? WHERE target_user_id = ? AND status = 'open'")
      .run(action, String(by), Math.floor(now() / 1000), row.target_user_id);
    audit(by, 'resolve:' + action, row.target_user_id, row.room_id, 'report ' + id);
    return { ok: true, targetUserId: row.target_user_id, roomId: row.room_id };
  }

  function auditLog(targetUserId, limit) {
    var lim = Math.max(1, Math.min(500, limit || 100));
    if (targetUserId) return db.prepare('SELECT * FROM safety_audit WHERE target_user_id = ? ORDER BY id DESC LIMIT ?').all(String(targetUserId), lim);
    return db.prepare('SELECT * FROM safety_audit ORDER BY id DESC LIMIT ?').all(lim);
  }

  return { report: report, mute: mute, isMuted: isMuted, forgetRoom: forgetRoom, list: list, counts: counts, resolve: resolve, audit: audit, auditLog: auditLog };
}

module.exports = {
  CATEGORIES: CATEGORIES,
  MUTE_AFTER: MUTE_AFTER,
  MINOR_FLAG_AFTER: MINOR_FLAG_AFTER,
  guardChat: guardChat,
  guardSecrets: guardSecrets,
  ensureSchema: ensureSchema,
  create: create,
};
