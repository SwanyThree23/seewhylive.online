'use strict';
// Creator newsletters: a fan signs up for one creator's newsletter, the
// creator writes an issue and it's emailed to those fans.
//
// Its own opt-in (separate from "email me when they go live"). Creators see
// how many fans signed up, never who or their addresses; addresses are looked
// up only at send time and never logged. Every email has a one-click
// unsubscribe link and List-Unsubscribe headers. One issue per creator per
// 20 hours. Sent issues stay readable on the creator's profile.

var crypto = require('crypto');

var GAP_MS = 20 * 3600 * 1000;
var MAX_RECIPIENTS = 5000;
var CONCURRENCY = 5;
var TOKEN_RE = /^[0-9a-f]{40}$/;
var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function err(status, msg) { var e = new Error(msg); e.status = status; return e; }
function cleanText(s, max) {
  return String(s == null ? '' : s).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

// Plain text to email HTML: escaped, paragraphs, http(s) links made clickable.
function bodyHtml(text) {
  return text.split(/\n\n/).map(function (p) {
    var h = esc(p).replace(/https?:\/\/[^\s<>"']+/g, function (u) {
      var t = u.replace(/[.,;:!?)]+$/, ''); var rest = u.slice(t.length);
      return '<a href="' + t + '" style="color:#8a6a1f">' + t + '</a>' + rest;
    });
    return '<p style="font-size:16px;line-height:1.6;margin:0 0 16px">' + h.replace(/\n/g, '<br>') + '</p>';
  }).join('');
}

function issueEmail(o) {
  var name = esc(o.creatorName || 'A creator');
  return '<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1a140c">' +
    '<p style="font-size:13px;color:#6b5d48;margin:0 0 6px">' + name + ' · newsletter</p>' +
    '<h1 style="font-size:24px;margin:0 0 18px">' + esc(o.subject) + '</h1>' + bodyHtml(o.body) +
    (o.readUrl ? '<p style="margin:22px 0"><a href="' + esc(o.readUrl) + '" style="background:#b8902f;color:#1a140c;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Visit ' + name + ' on SeeWhy LIVE</a></p>' : '') +
    '<p style="font-size:12px;color:#6b5d48;margin-top:28px">' + (o.test ? 'This is a test copy only you got.' : 'You signed up for ' + name + '\u2019s newsletter. <a href="' + esc(o.unsubUrl) + '" style="color:#6b5d48">Unsubscribe</a>') + '</p></div>';
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  var app = String(opts.appUrl || 'https://seewhylive.online').replace(/\/+$/, '');
  var logger = opts.logger || { info: function () {}, warn: function () {} };
  // emailsFor(userIds) -> Promise<[{ id, email }]>; sendEmail(to, subject, html, headers)
  var emailsFor = opts.emailsFor, sendEmail = opts.sendEmail;
  var emailReady = opts.emailReady || function () { return true; };
  function needEmail() { if (!emailReady()) throw err(503, 'Email isn\u2019t set up on this server yet.'); }

  db.exec('CREATE TABLE IF NOT EXISTS newsletter_subs (creator_id TEXT NOT NULL, user_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE,' +
    ' created_at INTEGER NOT NULL, PRIMARY KEY (creator_id, user_id))');
  db.exec('CREATE TABLE IF NOT EXISTS newsletter_issues (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,' +
    " status TEXT NOT NULL DEFAULT 'sending', recipients INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)");
  db.exec('CREATE INDEX IF NOT EXISTS newsletter_issues_creator ON newsletter_issues (creator_id, created_at)');
  var testTimes = new Map();

  function ids(creatorId, userId) {
    creatorId = String(creatorId || ''); userId = String(userId || '');
    if (!ID_RE.test(creatorId) || !ID_RE.test(userId)) throw err(400, 'Bad id');
    return [creatorId, userId];
  }
  function subscribe(creatorId, userId) {
    var a = ids(creatorId, userId);
    if (a[0] === a[1]) throw err(400, 'This is your own newsletter');
    db.prepare('INSERT OR IGNORE INTO newsletter_subs (creator_id, user_id, token, created_at) VALUES (?,?,?,?)').run(a[0], a[1], crypto.randomBytes(20).toString('hex'), now());
    return true;
  }
  function unsubscribe(creatorId, userId) {
    var a = ids(creatorId, userId);
    db.prepare('DELETE FROM newsletter_subs WHERE creator_id = ? AND user_id = ?').run(a[0], a[1]);
    return false;
  }
  function isSubscribed(creatorId, userId) {
    try { var a = ids(creatorId, userId); } catch (e) { return false; }
    return !!db.prepare('SELECT 1 FROM newsletter_subs WHERE creator_id = ? AND user_id = ?').get(a[0], a[1]);
  }
  function unsubscribeToken(token) {
    if (!TOKEN_RE.test(String(token || ''))) return null;
    var r = db.prepare('SELECT creator_id FROM newsletter_subs WHERE token = ?').get(String(token));
    if (!r) return null;
    db.prepare('DELETE FROM newsletter_subs WHERE token = ?').run(String(token));
    return r.creator_id;
  }
  function count(creatorId) {
    return db.prepare('SELECT COUNT(*) AS n FROM newsletter_subs WHERE creator_id = ?').get(String(creatorId)).n;
  }
  function lastAt(creatorId) {
    var r = db.prepare('SELECT MAX(created_at) AS t FROM newsletter_issues WHERE creator_id = ?').get(String(creatorId));
    return (r && r.t) || 0;
  }
  function draft(b) {
    var subject = cleanText(b && b.subject, 120).replace(/\n/g, ' ');
    var body = cleanText(b && b.body, 8000);
    if (!subject) throw err(400, 'Add a subject.');
    if (body.length < 10) throw err(400, 'Write a little more before sending.');
    return { subject: subject, body: body };
  }

  // The creator's own view: sign-up count, past issues with counts, when the next one may go.
  function mine(creatorId) {
    var last = lastAt(creatorId);
    return {
      emailReady: !!emailReady(),
      subscribers: count(creatorId),
      nextAllowedAt: last ? last + GAP_MS : 0,
      issues: db.prepare('SELECT id, subject, status, recipients, sent, failed, created_at FROM newsletter_issues WHERE creator_id = ? ORDER BY created_at DESC LIMIT 30')
        .all(String(creatorId)).map(function (r) { return { id: r.id, subject: r.subject, status: r.status, recipients: r.recipients, sent: r.sent, failed: r.failed, sentAt: r.created_at }; }),
    };
  }
  // Public archive on the creator's profile.
  function archive(creatorId) {
    if (!ID_RE.test(String(creatorId || ''))) return [];
    return db.prepare("SELECT id, subject, body, created_at FROM newsletter_issues WHERE creator_id = ? AND status = 'sent' ORDER BY created_at DESC LIMIT 20")
      .all(String(creatorId)).map(function (r) { return { id: r.id, subject: r.subject, body: r.body, sentAt: r.created_at }; });
  }

  // A copy to the creator's own address only. 5 an hour.
  async function sendTest(creatorId, b, creatorName) {
    var d = draft(b);
    needEmail();
    var t = (testTimes.get(creatorId) || []).filter(function (x) { return x > now() - 3600 * 1000; });
    if (t.length >= 5) throw err(429, 'That\u2019s 5 test copies this hour. Try again later.');
    var rows = await emailsFor([String(creatorId)]);
    var me = rows && rows[0];
    if (!me || !/@/.test(me.email || '')) throw err(400, 'Your account has no email address to send a test to.');
    t.push(now()); testTimes.set(creatorId, t);
    var r = await sendEmail(me.email, '[Test] ' + d.subject, issueEmail({ subject: d.subject, body: d.body, creatorName: creatorName, test: true }));
    if (r === null) throw err(503, 'Email isn\u2019t set up on this server yet.');
    return { ok: true };
  }

  // Sends the issue to every signed-up fan. Resolves once it's recorded;
  // the emails go out in the background (done() is called when finished).
  async function send(creatorId, b, creatorName, done) {
    creatorId = String(creatorId);
    var d = draft(b);
    needEmail();
    var last = lastAt(creatorId);
    if (last && now() - last < GAP_MS) throw err(429, 'One issue every 20 hours. The next one can go after ' + new Date(last + GAP_MS).toISOString() + '.');
    var subs = db.prepare('SELECT user_id, token FROM newsletter_subs WHERE creator_id = ? ORDER BY created_at LIMIT ?').all(creatorId, MAX_RECIPIENTS);
    if (!subs.length) throw err(400, 'No one has signed up yet. Share your profile so fans can.');
    var id = crypto.randomBytes(9).toString('base64url');
    db.prepare('INSERT INTO newsletter_issues (id, creator_id, subject, body, recipients, created_at) VALUES (?,?,?,?,?,?)').run(id, creatorId, d.subject, d.body, subs.length, now());
    var tokens = new Map(subs.map(function (s) { return [s.user_id, s.token]; }));
    var readUrl = app + '/?tab=profile&creator=' + encodeURIComponent(creatorId);
    (async function () {
      var out = { sent: 0, failed: 0 };
      try {
        var rows = ((await emailsFor(Array.from(tokens.keys()))) || []).filter(function (r) { return r && tokens.has(r.id) && /@/.test(r.email || ''); });
        for (var i = 0; i < rows.length; i += CONCURRENCY) {
          await Promise.all(rows.slice(i, i + CONCURRENCY).map(function (r) {
            var unsub = app + '/api/newsletter/unsubscribe?t=' + tokens.get(r.id);
            return Promise.resolve(sendEmail(r.email, d.subject, issueEmail({ subject: d.subject, body: d.body, creatorName: creatorName, readUrl: readUrl, unsubUrl: unsub }),
              { 'List-Unsubscribe': '<' + unsub + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }))
              .then(function (ok) { if (ok === null) out.failed++; else out.sent++; }, function () { out.failed++; });
          }));
        }
      } catch (e) { logger.warn('[newsletter] send failed: ' + e.message); }
      db.prepare("UPDATE newsletter_issues SET status = 'sent', sent = ?, failed = ? WHERE id = ?").run(out.sent, out.failed, id);
      logger.info('[newsletter] issue sent', { creatorId: creatorId, sent: out.sent, failed: out.failed });
      if (done) done(out);
    })();
    return { id: id, recipients: subs.length };
  }

  function purgeUser(userId) {
    userId = String(userId || '');
    db.prepare('DELETE FROM newsletter_subs WHERE user_id = ? OR creator_id = ?').run(userId, userId);
    db.prepare('DELETE FROM newsletter_issues WHERE creator_id = ?').run(userId);
  }

  return { subscribe: subscribe, unsubscribe: unsubscribe, isSubscribed: isSubscribed, unsubscribeToken: unsubscribeToken, count: count,
    emailReady: function () { return !!emailReady(); }, mine: mine, archive: archive, send: send, sendTest: sendTest, purgeUser: purgeUser, GAP_MS: GAP_MS };
}

module.exports = { create: create, issueEmail: issueEmail, bodyHtml: bodyHtml };
