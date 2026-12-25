'use strict';
// Error tracking, on our own server (no third-party account): server crashes,
// failed requests and errors from people's browsers are grouped by
// fingerprint (same message + same top of stack) into error_groups, with a
// count, first/last seen, the release and a sample. Admins see them in the
// admin dashboard (GET /api/admin/errors) and mark them fixed.
//
// Privacy: everything is scrubbed before it is stored. Keys, tokens,
// passwords, emails, phone-like numbers and query strings are removed; no user
// id or IP is kept, only "signed in" yes/no. Optional ERROR_ALERT_WEBHOOK
// (a Discord or Slack incoming webhook) gets one short line per NEW group.

var crypto = require('crypto');

var MAX_GROUPS = 2000;
var MAX_MSG = 300;
var MAX_STACK = 2000;

var SCRUBS = [
  // Streaming addresses carry the stream key in the path: keep only the host.
  [/(rtmps?|srt|rtsp):\/\/[^\s"'<>]*/gi, function(u) { var m = u.match(/^([a-z]+:\/\/)(?:[^@\/]*@)?([^\/?#\s]+)/i); return m ? m[1] + m[2] + '/[hidden]' : '[url]'; }],
  [/(https?|wss?):\/\/[^\s"'<>]*/gi, function(u) { return u.replace(/[?#].*$/, '').replace(/\/\/[^@\/]*@/, '//'); }],
  [/\b(sk|rk|pk)[-_](live|test|or|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}/g, '[key]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[jwt]'],
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+\/=-]{8,}/gi, '$1 [token]'],
  [/\b(live_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}|xox[abp]-[A-Za-z0-9-]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{12,})\b/g, '[key]'],
  [/((?:password|passwd|secret|token|api[_-]?key|stream[_-]?key|authorization|cookie|signature)["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, '$1[hidden]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b\d{9,}\b/g, '[number]']
];
function scrub(s, max) {
  var t = String(s == null ? '' : s);
  SCRUBS.forEach(function(r) { t = t.replace(r[0], r[1]); });
  return t.slice(0, max || MAX_MSG);
}
// The parts of a stack that identify the bug: drop line:column noise from
// bundles and the absolute install path.
function stackKey(stack) {
  return String(stack || '').split('\n').slice(1, 4).map(function(l) {
    return l.trim().replace(/\(?(?:https?:\/\/[^/\s]+|\/[^\s)]*?(?=\/(?:server|frontend|assets|node_modules)\/))/g, '').replace(/:\d+:\d+\)?$/, '').replace(/-[A-Za-z0-9_]{8}\.js/, '.js');
  }).join('|');
}
function normMsg(m) { return String(m || '').replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '<id>').replace(/\d+/g, 'N').slice(0, 200); }

// deps: { db, now, release, logger, fetch, webhook }
function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var logger = deps.logger || { warn: function() {}, info: function() {} };
  db.exec('CREATE TABLE IF NOT EXISTS error_groups (' +
    'fp TEXT PRIMARY KEY, source TEXT NOT NULL, kind TEXT, message TEXT NOT NULL, stack TEXT, where_at TEXT, release TEXT,' +
    'count INTEGER NOT NULL DEFAULT 1, users INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,' +
    'resolved_at INTEGER, ua TEXT)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_error_groups_last ON error_groups(last_seen)');

  var burst = new Map(); // fp -> { at, n }: at most 20 writes per group per minute
  var alertAt = 0;

  // Returns the fingerprint, or null when dropped.
  function capture(err, ctx) {
    try {
      ctx = ctx || {};
      var source = ctx.source === 'client' ? 'client' : 'server';
      var message = scrub((err && (err.message || err.reason)) || err, MAX_MSG) || 'Unknown error';
      var stack = scrub(err && err.stack, MAX_STACK);
      var kind = String(ctx.kind || (err && err.name) || 'Error').replace(/[^\w:.-]/g, '').slice(0, 40);
      var fp = crypto.createHash('sha1').update(source + '|' + kind + '|' + normMsg(message) + '|' + stackKey(stack)).digest('hex').slice(0, 20);
      var t = now();
      var b = burst.get(fp);
      if (b && t - b.at < 60000) { if (++b.n > 20) return null; } else burst.set(fp, { at: t, n: 1 });
      if (burst.size > 5000) burst.clear();
      var where = scrub(ctx.where || '', 160).replace(/[?#].*$/, '');
      var release = String(ctx.release || deps.release || '').slice(0, 40) || null;
      var ua = ctx.ua ? scrub(ctx.ua, 160) : null;
      var row = db.prepare('SELECT fp, resolved_at FROM error_groups WHERE fp = ?').get(fp);
      if (row) {
        // Back after being marked fixed: it's open again (a regression).
        db.prepare('UPDATE error_groups SET count = count + 1, users = users + ?, last_seen = ?, release = COALESCE(?, release), where_at = ?, ua = COALESCE(?, ua), resolved_at = NULL, stack = COALESCE(NULLIF(?, \'\'), stack) WHERE fp = ?')
          .run(ctx.signedIn ? 1 : 0, t, release, where, ua, stack, fp);
        if (row.resolved_at) alert('Came back after being fixed', source, message, where);
      } else {
        db.prepare('INSERT INTO error_groups (fp, source, kind, message, stack, where_at, release, count, users, first_seen, last_seen, ua) VALUES (?,?,?,?,?,?,?,1,?,?,?,?)')
          .run(fp, source, kind, message, stack || null, where, release, ctx.signedIn ? 1 : 0, t, t, ua);
        trim();
        alert('New error', source, message, where);
      }
      return fp;
    } catch (e) { try { logger.warn('[errors] capture failed: ' + e.message); } catch (e2) {} return null; }
  }
  function trim() {
    var n = db.prepare('SELECT COUNT(*) AS n FROM error_groups').get().n;
    if (n > MAX_GROUPS) db.prepare('DELETE FROM error_groups WHERE fp IN (SELECT fp FROM error_groups ORDER BY last_seen ASC LIMIT ?)').run(n - MAX_GROUPS);
  }
  // One short line, at most one a minute, to an optional chat webhook. The
  // text is already scrubbed; no stack, no user.
  function alert(what, source, message, where) {
    var url = deps.webhook !== undefined ? deps.webhook : process.env.ERROR_ALERT_WEBHOOK;
    if (!url || !/^https:\/\//.test(url)) return;
    var t = now();
    if (t - alertAt < 60000) return;
    alertAt = t;
    var text = '⚠️ ' + what + ' (' + source + '): ' + message.slice(0, 180) + (where ? ' · ' + where : '');
    var f = deps.fetch || global.fetch;
    try { Promise.resolve(f(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, text: text }) })).catch(function() {}); } catch (e) { /* alerts are best effort */ }
  }

  function view(r) {
    return { id: r.fp, source: r.source, kind: r.kind, message: r.message, stack: r.stack, where: r.where_at, release: r.release, count: r.count,
      signedInHits: r.users, firstSeen: r.first_seen, lastSeen: r.last_seen, fixed: !!r.resolved_at, browser: r.ua };
  }
  function list(o) {
    o = o || {};
    var rows = db.prepare('SELECT * FROM error_groups WHERE ' + (o.fixed ? 'resolved_at IS NOT NULL' : 'resolved_at IS NULL') + ' ORDER BY last_seen DESC LIMIT ?').all(Math.min(200, o.limit || 50));
    return rows.map(view);
  }
  function resolve(fp, fixed) {
    var r = db.prepare('UPDATE error_groups SET resolved_at = ? WHERE fp = ?').run(fixed === false ? null : now(), String(fp));
    return r.changes > 0;
  }
  // For the status page and admin summary: errors in the last 24 hours.
  function summary() {
    var since = now() - 86400000;
    var r = db.prepare('SELECT COUNT(*) AS groups, COALESCE(SUM(count),0) AS hits FROM error_groups WHERE resolved_at IS NULL AND last_seen > ?').get(since);
    return { openGroups24h: r.groups, hits24h: r.hits };
  }
  function clearFixed() { return db.prepare('DELETE FROM error_groups WHERE resolved_at IS NOT NULL').run().changes; }

  return { capture: capture, list: list, resolve: resolve, summary: summary, clearFixed: clearFixed };
}

module.exports = { create: create, scrub: scrub, stackKey: stackKey };
