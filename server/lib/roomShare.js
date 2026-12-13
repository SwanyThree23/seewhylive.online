'use strict';
// "Send to people" in the room share sheet. You can only send a room to
// people you already have a DM conversation with, never to strangers, and
// the message is built here (the room's title and link) so this can't be
// used to send arbitrary text. Blocks either way are respected.

var MAX_TO = 10;
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanTitle(t) {
  return String(t || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function messageFor(title, url) {
  var t = cleanTitle(title);
  return '📡 I’m sharing a live room with you' + (t ? ': ' + t : '') + '\n' + url;
}

// opts: { db, uuid, now, emit(userId, event, data) }
function create(opts) {
  var db = opts.db;
  var uuid = opts.uuid || require('crypto').randomUUID;
  var now = opts.now || function() { return Math.floor(Date.now() / 1000); };
  var emit = opts.emit || function() {};

  var blockedQ = db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)');
  var threadQ = db.prepare('SELECT id FROM dm_threads WHERE user_a = ? AND user_b = ?');
  var insMsg = db.prepare('INSERT INTO dm_messages (id, thread_id, sender_id, body, type, created_at) VALUES (?, ?, ?, ?, ?, ?)');

  // The people I talk with most recently, minus anyone blocked either way.
  function people(userId, limit) {
    var n = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 30);
    var rows = db.prepare(
      'SELECT CASE WHEN t.user_a = ? THEN t.user_b ELSE t.user_a END AS id, ' +
      'COALESCE((SELECT MAX(created_at) FROM dm_messages WHERE thread_id = t.id), t.created_at) AS last_ts ' +
      'FROM dm_threads t WHERE t.user_a = ? OR t.user_b = ? ORDER BY last_ts DESC LIMIT ?'
    ).all(userId, userId, userId, n * 2);
    var prof = db.prepare('SELECT display_name, username, avatar_emoji FROM user_profiles WHERE user_id = ?');
    return rows.filter(function(r) { return r.id !== userId && !blockedQ.get(userId, r.id, r.id, userId); }).slice(0, n).map(function(r) {
      var p = prof.get(r.id) || {};
      return { id: r.id, name: p.display_name || p.username || 'Someone', avatar: p.avatar_emoji || null };
    });
  }

  // Resolves { sent, skipped } or { error, status }.
  function send(userId, to, room) {
    if (!Array.isArray(to) || !to.length) return { error: 'Pick someone to send to', status: 400 };
    var ids = Array.from(new Set(to.map(String))).filter(function(id) { return UUID_RE.test(id) && id !== userId; });
    if (!ids.length) return { error: 'Pick someone to send to', status: 400 };
    if (ids.length > MAX_TO) return { error: 'You can send to up to ' + MAX_TO + ' people at once', status: 400 };
    var body = messageFor(room.title, room.url);
    var ts = now();
    var sent = 0, skipped = 0, notify = [];
    db.transaction(function() {
      ids.forEach(function(id) {
        var a = userId < id ? userId : id, b = userId < id ? id : userId;
        var th = threadQ.get(a, b);
        if (!th || blockedQ.get(userId, id, id, userId)) { skipped++; return; }
        insMsg.run(uuid(), th.id, userId, body, 'text', ts);
        sent++;
        notify.push([id, th.id]);
      });
    })();
    notify.forEach(function(n) { emit(n[0], 'dm:new', { threadId: n[1], from: userId }); });
    return { sent: sent, skipped: skipped };
  }

  return { people: people, send: send };
}

module.exports = { create: create, messageFor: messageFor, cleanTitle: cleanTitle, MAX_TO: MAX_TO };
