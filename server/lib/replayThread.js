'use strict';
// Replay discussion: fans talk about a finished stream under its replay.
//
// A comment can point at a moment ("at 12:40") so the replay jumps there.
// One level of replies. The replay's creator pins comments and removes any;
// authors remove their own. Text goes through the same guard as live chat
// (contact details and off-platform payment handles are hidden).
//
// Storage: SQLite (the app's local db). Who may read or post is decided by
// the caller from the replay itself (public, or the viewer is its creator).

var crypto = require('crypto');
var safety = require('./safety');

var MAX_BODY = 500;
var MAX_AT_SEC = 24 * 3600;
var MAX_TOP = 300;
var MAX_REPLIES = 50;
var MAX_PINNED = 3;
var GAP_MS = 4000;          // one comment per 4 s per person
var HOURLY = 40;            // and 40 an hour

var ID_RE = /^c_[0-9a-f]{16}$/;

function cleanBody(text) {
  var s = String(text == null ? '' : text).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return s.slice(0, MAX_BODY);
}

function cleanAt(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = Math.floor(Number(v));
  return isFinite(n) && n >= 0 && n <= MAX_AT_SEC ? n : null;
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;

  db.exec('CREATE TABLE IF NOT EXISTS replay_comments (' +
    'id TEXT PRIMARY KEY, vod_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT NOT NULL, body TEXT NOT NULL,' +
    'at_sec INTEGER, parent_id TEXT, pinned INTEGER DEFAULT 0, created_at INTEGER NOT NULL, deleted_at INTEGER)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_rc_vod ON replay_comments(vod_id, created_at)');

  var recent = new Map();   // userId → [timestamps in the last hour]

  function err(status, code) { var e = new Error(code); e.status = status; e.code = code; return e; }

  function shape(r) {
    return { id: r.id, userId: r.user_id, username: r.username, body: r.body, atSec: r.at_sec, parentId: r.parent_id || null,
      pinned: !!r.pinned, createdAt: r.created_at };
  }

  // sort: 'moment' (by point in the replay, then newest) or 'new'.
  function list(vodId, sort) {
    var rows = db.prepare('SELECT * FROM replay_comments WHERE vod_id = ? AND deleted_at IS NULL ORDER BY created_at DESC').all(String(vodId));
    var top = [], kids = new Map();
    rows.forEach(function (r) {
      if (r.parent_id) {
        if (!kids.has(r.parent_id)) kids.set(r.parent_id, []);
        kids.get(r.parent_id).push(shape(r));
      } else top.push(shape(r));
    });
    if (sort === 'moment') {
      top.sort(function (a, b) {
        var x = a.atSec == null ? Infinity : a.atSec, y = b.atSec == null ? Infinity : b.atSec;
        return x - y || b.createdAt - a.createdAt;
      });
    }
    var pinned = top.filter(function (c) { return c.pinned; });
    var rest = top.filter(function (c) { return !c.pinned; }).slice(0, MAX_TOP);
    return pinned.concat(rest).map(function (c) {
      c.replies = (kids.get(c.id) || []).sort(function (a, b) { return a.createdAt - b.createdAt; }).slice(0, MAX_REPLIES);
      return c;
    });
  }

  function count(vodId) {
    return db.prepare('SELECT COUNT(*) AS n FROM replay_comments WHERE vod_id = ? AND deleted_at IS NULL').get(String(vodId)).n;
  }

  function throttle(userId) {
    var t = now();
    var mine = (recent.get(userId) || []).filter(function (x) { return t - x < 3600000; });
    if (mine.length && t - mine[mine.length - 1] < GAP_MS) throw err(429, 'slow_down');
    if (mine.length >= HOURLY) throw err(429, 'hourly_limit');
    mine.push(t);
    recent.set(userId, mine);
    if (recent.size > 20000) recent.delete(recent.keys().next().value);
  }

  // c: { vodId, userId, username, body, atSec, parentId }
  function add(c) {
    var body = cleanBody(c.body);
    if (!body) throw err(400, 'empty');
    var parentId = c.parentId ? String(c.parentId) : null;
    var atSec = cleanAt(c.atSec);
    if (parentId) {
      if (!ID_RE.test(parentId)) throw err(400, 'bad_parent');
      var p = db.prepare('SELECT vod_id, parent_id FROM replay_comments WHERE id = ? AND deleted_at IS NULL').get(parentId);
      if (!p || p.vod_id !== String(c.vodId)) throw err(404, 'parent_not_found');
      if (p.parent_id) throw err(400, 'one_level_of_replies');
      atSec = null;
    }
    throttle(String(c.userId));
    var guarded = safety.guardChat(body);
    var row = {
      id: 'c_' + crypto.randomBytes(8).toString('hex'), vod_id: String(c.vodId), user_id: String(c.userId),
      username: String(c.username || 'Fan').slice(0, 32), body: guarded.text, at_sec: atSec, parent_id: parentId, pinned: 0, created_at: now(),
    };
    db.prepare('INSERT INTO replay_comments (id, vod_id, user_id, username, body, at_sec, parent_id, pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(row.id, row.vod_id, row.user_id, row.username, row.body, row.at_sec, row.parent_id, 0, row.created_at);
    var out = shape(row);
    out.redacted = guarded.redacted;
    return out;
  }

  function get(vodId, id) {
    if (!ID_RE.test(String(id))) return null;
    return db.prepare('SELECT * FROM replay_comments WHERE id = ? AND vod_id = ? AND deleted_at IS NULL').get(String(id), String(vodId)) || null;
  }

  // Only the replay's creator (the caller checks); top-level comments only.
  function pin(vodId, id, on) {
    var r = get(vodId, id);
    if (!r) throw err(404, 'not_found');
    if (r.parent_id) throw err(400, 'replies_cannot_be_pinned');
    if (on && !r.pinned) {
      var n = db.prepare('SELECT COUNT(*) AS n FROM replay_comments WHERE vod_id = ? AND pinned = 1 AND deleted_at IS NULL').get(String(vodId)).n;
      if (n >= MAX_PINNED) throw err(409, 'pin_limit');
    }
    db.prepare('UPDATE replay_comments SET pinned = ? WHERE id = ?').run(on ? 1 : 0, r.id);
    return true;
  }

  // The author, or the replay's creator (isCreator). Replies go with their comment.
  function remove(vodId, id, userId, isCreator) {
    var r = get(vodId, id);
    if (!r) throw err(404, 'not_found');
    if (!isCreator && r.user_id !== String(userId)) throw err(403, 'forbidden');
    var t = now();
    db.prepare('UPDATE replay_comments SET deleted_at = ? WHERE id = ? OR parent_id = ?').run(t, r.id, r.id);
    return true;
  }

  return { list: list, count: count, add: add, pin: pin, remove: remove, _reset: function () { recent.clear(); } };
}

module.exports = { create: create, cleanBody: cleanBody, cleanAt: cleanAt, MAX_BODY: MAX_BODY, MAX_PINNED: MAX_PINNED };
