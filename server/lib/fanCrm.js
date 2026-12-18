'use strict';
// Fans: who supports a creator, and "email me when they go live".
//
// Supporters come from gifts and Super Chats in rooms the creator hosted
// (SQLite gifts / super_chats; rooms.host_id says whose room it was), grouped
// into superfans, supporters, new and lapsed. Creators see names and totals,
// never email addresses.
//
// Going-live email is opt-in per creator: a signed-in fan turns it on, every
// email carries a one-click unsubscribe link (and List-Unsubscribe header),
// and nothing is sent to followers who didn't ask for it.

var crypto = require('crypto');

var DAY = 86400;
var SUPERFAN_CENTS = 2000;      // $20+ in the last 90 days
var LAPSED_DAYS = 30;           // gave before, nothing in the last 30 days
var NEW_DAYS = 30;              // first gift in the last 30 days
var WINDOW_DAYS = 365;
var MAX_FANS = 100;
var MAX_EMAILS = 5000;
var CONCURRENCY = 5;
var TOKEN_RE = /^[0-9a-f]{40}$/;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

function ensureSchema(db) {
  db.exec('CREATE TABLE IF NOT EXISTS live_email_optins (creator_id TEXT NOT NULL, user_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE,' +
    ' created_at INTEGER NOT NULL, PRIMARY KEY (creator_id, user_id))');
  // Older gifts only carry the sender's display name; new ones carry their id too.
  var cols = db.prepare("PRAGMA table_info(gifts)").all().map(function (c) { return c.name; });
  if (cols.length && cols.indexOf('from_user_id') === -1) db.exec('ALTER TABLE gifts ADD COLUMN from_user_id TEXT');
}

function create(opts) {
  var db = opts.db;
  var nowSec = opts.nowSec || function () { return Math.floor(Date.now() / 1000); };
  ensureSchema(db);

  function optIn(creatorId, userId) {
    creatorId = String(creatorId); userId = String(userId);
    if (creatorId === userId) { var e = new Error('own_channel'); e.status = 400; e.code = 'own_channel'; throw e; }
    db.prepare('INSERT OR IGNORE INTO live_email_optins (creator_id, user_id, token, created_at) VALUES (?, ?, ?, ?)')
      .run(creatorId, userId, crypto.randomBytes(20).toString('hex'), nowSec());
    return true;
  }
  function optOut(creatorId, userId) {
    return db.prepare('DELETE FROM live_email_optins WHERE creator_id = ? AND user_id = ?').run(String(creatorId), String(userId)).changes > 0;
  }
  function isOptedIn(creatorId, userId) {
    return !!db.prepare('SELECT 1 FROM live_email_optins WHERE creator_id = ? AND user_id = ?').get(String(creatorId), String(userId));
  }
  // One-click unsubscribe from an email link. Returns the creator id, or null.
  function unsubscribe(token) {
    if (!TOKEN_RE.test(String(token || ''))) return null;
    var r = db.prepare('SELECT creator_id FROM live_email_optins WHERE token = ?').get(String(token));
    if (!r) return null;
    db.prepare('DELETE FROM live_email_optins WHERE token = ?').run(String(token));
    return r.creator_id;
  }
  function optinCount(creatorId) {
    return db.prepare('SELECT COUNT(*) AS n FROM live_email_optins WHERE creator_id = ?').get(String(creatorId)).n;
  }
  function optins(creatorId) {
    return db.prepare('SELECT user_id, token FROM live_email_optins WHERE creator_id = ? ORDER BY created_at LIMIT ?').all(String(creatorId), MAX_EMAILS);
  }

  // Gifts + Super Chats in the creator's rooms over the last year, per fan.
  function supporters(creatorId) {
    creatorId = String(creatorId);
    var t = nowSec(), since = t - WINDOW_DAYS * DAY;
    var rooms = 'SELECT room_id FROM rooms WHERE host_id = ?';
    var rows = db.prepare(
      "SELECT COALESCE(from_user_id, 'name:' || from_user) AS k, from_user AS name, value_cents AS cents, ts FROM gifts" +
      ' WHERE room_id IN (' + rooms + ') AND ts >= ? AND value_cents > 0' +
      ' UNION ALL SELECT user_id AS k, username AS name, amount_cents AS cents, ts FROM super_chats' +
      ' WHERE room_id IN (' + rooms + ') AND ts >= ? AND amount_cents > 0'
    ).all(creatorId, since, creatorId, since);
    var by = new Map();
    rows.forEach(function (r) {
      if (!r.k || r.k === creatorId) return;
      var f = by.get(r.k);
      if (!f) { f = { key: r.k, name: r.name || 'Fan', totalCents: 0, cents90: 0, count: 0, firstAt: r.ts, lastAt: r.ts }; by.set(r.k, f); }
      f.totalCents += r.cents; f.count++;
      if (r.ts >= t - 90 * DAY) f.cents90 += r.cents;
      if (r.ts > f.lastAt) { f.lastAt = r.ts; if (r.name) f.name = r.name; }
      if (r.ts < f.firstAt) f.firstAt = r.ts;
    });
    var fans = Array.from(by.values());
    var seg = { superfans: 0, supporters: 0, new: 0, lapsed: 0 };
    fans.forEach(function (f) {
      f.tags = [];
      if (f.cents90 >= SUPERFAN_CENTS) f.tags.push('superfan');
      if (f.cents90 > 0) f.tags.push('supporter');
      if (f.firstAt >= t - NEW_DAYS * DAY) f.tags.push('new');
      if (f.lastAt < t - LAPSED_DAYS * DAY) f.tags.push('lapsed');
      f.tags.forEach(function (g) { seg[g === 'superfan' ? 'superfans' : g === 'supporter' ? 'supporters' : g]++; });
      f.lastAt = f.lastAt * 1000; f.firstAt = f.firstAt * 1000;
      if (f.key.indexOf('name:') === 0) f.key = null;   // a name, not an account
    });
    fans.sort(function (a, b) { return b.cents90 - a.cents90 || b.totalCents - a.totalCents || b.lastAt - a.lastAt; });
    return { segments: seg, fans: fans.slice(0, MAX_FANS), totalFans: fans.length,
      rules: { superfanCents: SUPERFAN_CENTS, lapsedDays: LAPSED_DAYS, newDays: NEW_DAYS, windowDays: WINDOW_DAYS } };
  }

  return { optIn: optIn, optOut: optOut, isOptedIn: isOptedIn, unsubscribe: unsubscribe, optinCount: optinCount, optins: optins, supporters: supporters };
}

function liveEmail(o) {
  var host = esc(o.hostName || 'A creator you follow');
  var title = o.title ? esc(o.title) : '';
  return {
    subject: (o.hostName ? String(o.hostName).slice(0, 40) : 'A creator you follow') + ' is live now',
    html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a140c">' +
      '<h1 style="font-size:22px;margin:0 0 8px">🔴 ' + host + ' is live</h1>' +
      (title ? '<p style="font-size:16px;margin:0 0 16px">' + title + '</p>' : '') +
      '<p><a href="' + esc(o.watchUrl) + '" style="background:#b8902f;color:#1a140c;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Watch now</a></p>' +
      '<p style="font-size:12px;color:#6b5d48;margin-top:28px">You asked to be emailed when ' + host + ' goes live. ' +
      '<a href="' + esc(o.unsubUrl) + '" style="color:#6b5d48">Stop these emails</a></p></div>',
  };
}

// Emails every opted-in fan. deps: { crm, pg, sendEmail(to, subject, html, headers), appUrl, logger }
async function sendLiveEmails(deps, creatorId, info) {
  var list = deps.crm.optins(creatorId);
  if (!list.length) return { sent: 0, failed: 0, skipped: 0 };
  var tokens = new Map(list.map(function (r) { return [r.user_id, r.token]; }));
  var res = await deps.pg.query('SELECT id::text AS id, email FROM users WHERE id::text = ANY($1) AND deleted_at IS NULL AND email IS NOT NULL', [Array.from(tokens.keys())]);
  var rows = (res.rows || []).filter(function (r) { return /@/.test(r.email || ''); });
  var app = String(deps.appUrl || 'https://seewhylive.online').replace(/\/+$/, '');
  var watchUrl = app + '/?room=' + encodeURIComponent(info.roomId || '');
  var out = { sent: 0, failed: 0, skipped: tokens.size - rows.length };
  for (var i = 0; i < rows.length; i += CONCURRENCY) {
    await Promise.all(rows.slice(i, i + CONCURRENCY).map(function (r) {
      var unsub = app + '/api/fans/unsubscribe?t=' + tokens.get(r.id);
      var m = liveEmail({ hostName: info.hostName, title: info.title, watchUrl: watchUrl, unsubUrl: unsub });
      return Promise.resolve(deps.sendEmail(r.email, m.subject, m.html, { 'List-Unsubscribe': '<' + unsub + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }))
        .then(function (ok) { if (ok === null) out.skipped++; else out.sent++; }, function () { out.failed++; });
    }));
  }
  if (deps.logger) deps.logger.info('[fans] live email', { creatorId: String(creatorId), sent: out.sent, failed: out.failed, skipped: out.skipped });
  return out;
}

module.exports = { create: create, ensureSchema: ensureSchema, liveEmail: liveEmail, sendLiveEmails: sendLiveEmails, SUPERFAN_CENTS: SUPERFAN_CENTS };
