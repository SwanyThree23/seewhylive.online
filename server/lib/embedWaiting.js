'use strict';
// The watch page's waiting screen (/embed/<room> while not live): the host's
// cover art, a title and a start time to count down to. A start time set
// here wins; otherwise the host's next scheduled stream (schedules table)
// is used. Covers are small images kept in SQLite and served from our own
// origin (the player's CSP allows img-src 'self' only).

var MAX_COVER_BYTES = 600 * 1024;
var MAX_AHEAD_MS = 60 * 24 * 3600 * 1000;
var TITLE_MAX = 80;

function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

// "data:image/jpeg;base64,..." -> { mime, buf } or { error }.
function parseCover(dataUrl) {
  var m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'cover must be a JPEG, PNG or WebP image' };
  var buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_COVER_BYTES) return { error: 'cover is too big (max 600 KB)' };
  var mime = sniffImage(buf);
  if (!mime) return { error: 'cover is not a valid image' };
  return { mime: mime, buf: buf };
}

function cleanTitle(t) {
  // eslint-disable-next-line no-control-regex
  return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
}

// schedules.scheduled_at is seconds in some rows and ms in others.
function toMs(v) {
  var n = Number(v);
  if (!isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS embed_waiting (room_id TEXT PRIMARY KEY, title TEXT, starts_at INTEGER, cover_mime TEXT, cover BLOB, updated_at INTEGER NOT NULL)');

  function row(roomId) {
    return db.prepare('SELECT title, starts_at, cover_mime, updated_at FROM embed_waiting WHERE room_id = ?').get(roomId) || null;
  }
  function ensure(roomId) {
    db.prepare('INSERT OR IGNORE INTO embed_waiting (room_id, updated_at) VALUES (?, ?)').run(roomId, now());
  }

  // Host settings, as stored.
  function settings(roomId) {
    var r = row(roomId);
    return {
      title: (r && r.title) || '',
      startsAt: (r && r.starts_at) || null,
      hasCover: !!(r && r.cover_mime),
      updatedAt: r ? r.updated_at : null
    };
  }

  // body { title?, startsAt? (ms or null) } -> { ok } | { error }
  function set(roomId, body) {
    body = body || {};
    var startsAt = null;
    if (body.startsAt != null && body.startsAt !== '') {
      startsAt = Math.floor(Number(body.startsAt));
      if (!isFinite(startsAt) || startsAt < now() - 3600 * 1000 || startsAt > now() + MAX_AHEAD_MS) {
        return { error: 'start time must be within the next 60 days' };
      }
    }
    ensure(roomId);
    db.prepare('UPDATE embed_waiting SET title = ?, starts_at = ?, updated_at = ? WHERE room_id = ?')
      .run(cleanTitle(body.title) || null, startsAt, now(), roomId);
    return { ok: true };
  }

  function setCover(roomId, dataUrl) {
    var c = parseCover(dataUrl);
    if (c.error) return c;
    ensure(roomId);
    db.prepare('UPDATE embed_waiting SET cover_mime = ?, cover = ?, updated_at = ? WHERE room_id = ?').run(c.mime, c.buf, now(), roomId);
    return { ok: true };
  }
  function clearCover(roomId) {
    db.prepare('UPDATE embed_waiting SET cover_mime = NULL, cover = NULL, updated_at = ? WHERE room_id = ?').run(now(), roomId);
    return { ok: true };
  }
  function cover(roomId) {
    var r = db.prepare('SELECT cover_mime, cover FROM embed_waiting WHERE room_id = ?').get(roomId);
    return r && r.cover_mime && r.cover ? { mime: r.cover_mime, buf: r.cover } : null;
  }

  function nextScheduled(hostId) {
    if (!hostId) return null;
    var rows;
    try {
      rows = db.prepare('SELECT title, scheduled_at FROM schedules WHERE creator_id = ? ORDER BY scheduled_at ASC LIMIT 200').all(hostId);
    } catch (e) { return null; } // no schedules table
    var t = now();
    var best = null;
    rows.forEach(function(r) {
      var ms = toMs(r.scheduled_at);
      if (ms && ms > t && ms < t + MAX_AHEAD_MS && (!best || ms < best.startsAt)) best = { title: cleanTitle(r.title), startsAt: ms };
    });
    return best;
  }

  // What the player shows while the room is not live.
  function waiting(roomId, hostId) {
    var s = settings(roomId);
    var sched = (!s.startsAt || s.startsAt < now() - 3600 * 1000) ? nextScheduled(hostId) : null;
    var startsAt = sched ? sched.startsAt : s.startsAt;
    return {
      title: s.title || (sched && sched.title) || null,
      startsAt: startsAt || null,
      cover: s.hasCover ? '/api/embed/cover/' + roomId + '?v=' + s.updatedAt : null
    };
  }

  return { settings: settings, set: set, setCover: setCover, clearCover: clearCover, cover: cover, waiting: waiting, nextScheduled: nextScheduled };
}

module.exports = { create: create, parseCover: parseCover, sniffImage: sniffImage, cleanTitle: cleanTitle, toMs: toMs, MAX_COVER_BYTES: MAX_COVER_BYTES };
