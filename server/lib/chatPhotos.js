'use strict';
// 📷 Photos in live-room chat, shown only once the host approves each one.
// A viewer's photo waits in the host's queue; until the host (or a co-host)
// taps Show, nobody but the sender and the room's hosts can see it. Turned
// down photos are deleted at once. Shown photos are kept 7 days.

var crypto = require('crypto');
var photoMime = require('./telegramBot').photoMime;

var MAX_BYTES = 2 * 1024 * 1024;
var PENDING_PER_USER = 3;      // waiting at once, per room
var QUEUE_MAX = 50;            // waiting at once, per room
var KEEP_MS = 7 * 24 * 3600 * 1000;
var ID_RE = /^[a-f0-9]{32}$/;

function create(deps) {
  var db = deps.db, now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS chat_photos (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT, mime TEXT NOT NULL, bytes BLOB, status TEXT NOT NULL, created_at INTEGER NOT NULL, decided_at INTEGER, decided_by TEXT);' +
    'CREATE INDEX IF NOT EXISTS idx_chat_photos_room ON chat_photos(room_id, status);');

  function row(id) { return ID_RE.test(String(id || '')) ? db.prepare('SELECT id, room_id, user_id, username, mime, status, created_at FROM chat_photos WHERE id = ?').get(String(id)) : null; }
  function view(r) { return { id: r.id, roomId: r.room_id, userId: r.user_id, username: r.username, status: r.status, at: r.created_at }; }

  function submit(roomId, userId, username, buf) {
    var mime = photoMime(buf);
    if (!mime) return { ok: false, error: 'Pick a JPEG or PNG photo' };
    if (buf.length > MAX_BYTES) return { ok: false, error: 'That photo is over 2 MB' };
    var mine = db.prepare("SELECT COUNT(*) n FROM chat_photos WHERE room_id = ? AND user_id = ? AND status = 'pending'").get(String(roomId), String(userId)).n;
    if (mine >= PENDING_PER_USER) return { ok: false, error: 'You have ' + PENDING_PER_USER + ' photos waiting for the host already' };
    var all = db.prepare("SELECT COUNT(*) n FROM chat_photos WHERE room_id = ? AND status = 'pending'").get(String(roomId)).n;
    if (all >= QUEUE_MAX) return { ok: false, error: 'The host has a lot of photos to look at. Try again in a bit.' };
    var id = crypto.randomBytes(16).toString('hex');
    db.prepare("INSERT INTO chat_photos (id, room_id, user_id, username, mime, bytes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)")
      .run(id, String(roomId), String(userId), String(username || 'Guest').slice(0, 60), mime, buf, now());
    return { ok: true, photo: view(row(id)) };
  }
  function queue(roomId) {
    return db.prepare("SELECT id, room_id, user_id, username, mime, status, created_at FROM chat_photos WHERE room_id = ? AND status = 'pending' ORDER BY created_at").all(String(roomId)).map(view);
  }
  // Decide: only for a photo still waiting in THIS room.
  function decide(roomId, id, approve, byUserId) {
    var r = row(id);
    if (!r || r.room_id !== String(roomId)) return { ok: false, error: 'not_found' };
    if (r.status !== 'pending') return { ok: false, error: 'already' };
    if (approve) db.prepare("UPDATE chat_photos SET status = 'approved', decided_at = ?, decided_by = ? WHERE id = ?").run(now(), String(byUserId), r.id);
    else db.prepare('DELETE FROM chat_photos WHERE id = ?').run(r.id);
    return { ok: true, photo: Object.assign(view(r), { status: approve ? 'approved' : 'declined' }) };
  }
  // canReview(roomId) → true for that room's host/co-hosts.
  function read(id, viewerId, canReview) {
    var r = row(id);
    if (!r) return null;
    var ok = r.status === 'approved' || (viewerId && (String(viewerId) === r.user_id || canReview(r.room_id)));
    if (!ok) return null;
    var b = db.prepare('SELECT bytes FROM chat_photos WHERE id = ?').get(r.id);
    return { mime: r.mime, bytes: b.bytes, status: r.status };
  }
  function sweep() {
    return db.prepare('DELETE FROM chat_photos WHERE created_at < ?').run(now() - KEEP_MS).changes;
  }
  function dropRoomPending(roomId) { return db.prepare("DELETE FROM chat_photos WHERE room_id = ? AND status = 'pending'").run(String(roomId)).changes; }
  function purgeUser(userId) { return db.prepare('DELETE FROM chat_photos WHERE user_id = ?').run(String(userId)).changes; }

  return { submit: submit, queue: queue, decide: decide, read: read, sweep: sweep, dropRoomPending: dropRoomPending, purgeUser: purgeUser, get: row };
}

module.exports = { create: create, MAX_BYTES: MAX_BYTES, PENDING_PER_USER: PENDING_PER_USER, QUEUE_MAX: QUEUE_MAX, KEEP_MS: KEEP_MS };
