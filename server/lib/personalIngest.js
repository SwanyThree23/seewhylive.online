'use strict';
// A creator's permanent RTMP channel for OBS and other encoders.
//
// MediaMTX only serves live/<UUID> and checks the secret from ?key=, so the
// encoder setup is:
//   Server:     rtmp://<host>/live
//   Stream key: <channel_id>?key=<personal ingest key>
// The channel ID is a room the creator hosts (rooms table), so the feed lands
// in their own room: its HLS (/hls/live/<channel_id>/), its ingest pill and
// its fan-outs. The secret stays out of the path, HLS folder and viewer URLs.
//
// A personal key may publish to any room its owner hosts (the channel, or a
// room they claimed by going live), never to anyone else's.

var crypto = require('crypto');
var ingestAuth = require('./ingestAuth');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function newKey() { return crypto.randomBytes(20).toString('hex'); } // 40 hex chars

// opts: { db (better-sqlite3), host, port, randomUUID }
function create(opts) {
  var db = opts.db;
  var uuid = opts.randomUUID || crypto.randomUUID;

  db.exec('CREATE TABLE IF NOT EXISTS ingest_credentials (user_id TEXT PRIMARY KEY, stream_key TEXT NOT NULL, created_at INTEGER NOT NULL, rotated_at INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS rooms (room_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, created_at INTEGER, ended_at INTEGER)');
  var cols = db.prepare('PRAGMA table_info(ingest_credentials)').all().map(function(c) { return c.name; });
  if (cols.indexOf('channel_id') < 0) db.exec('ALTER TABLE ingest_credentials ADD COLUMN channel_id TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_ingest_cred_channel ON ingest_credentials(channel_id)');

  var sel = db.prepare('SELECT user_id, stream_key, channel_id, created_at, rotated_at FROM ingest_credentials WHERE user_id = ?');
  var ins = db.prepare('INSERT INTO ingest_credentials (user_id, stream_key, channel_id, created_at) VALUES (?, ?, ?, ?)');
  var setChannel = db.prepare('UPDATE ingest_credentials SET channel_id = ? WHERE user_id = ? AND channel_id IS NULL');
  var setKey = db.prepare('UPDATE ingest_credentials SET stream_key = ?, rotated_at = ? WHERE user_id = ?');
  var byKey = db.prepare('SELECT user_id FROM ingest_credentials WHERE stream_key = ?');
  var claim = db.prepare('INSERT OR IGNORE INTO rooms (room_id, host_id, created_at) VALUES (?, ?, ?)');
  var hostOf = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?');

  // Get or create the user's key and channel. The channel room is claimed
  // for them here, so it is theirs before the first publish.
  var ensure = db.transaction(function(userId) {
    var row = sel.get(userId);
    if (!row) {
      var own = opts.roomFor && opts.roomFor(userId);
      ins.run(userId, newKey(), (own && UUID_RE.test(own)) ? own : uuid(), Date.now());
      row = sel.get(userId);
    } else if (!row.channel_id) {
      setChannel.run(uuid(), userId);
      row = sel.get(userId);
    }
    claim.run(row.channel_id, userId, Math.floor(Date.now() / 1000));
    return row;
  });

  function credentials(userId) {
    if (!userId) return null;
    return ensure(String(userId));
  }

  function rotate(userId) {
    var row = credentials(userId);
    setKey.run(newKey(), Date.now(), row.user_id);
    return sel.get(row.user_id);
  }

  function keyOwner(key) {
    var r = byKey.get(String(key || ''));
    return r ? r.user_id : null;
  }

  function roomHost(roomId) {
    var r = hostOf.get(String(roomId || ''));
    return r ? r.host_id : null;
  }

  // The user a personal key publishes as on live/<roomId>, or null.
  function publishOwner(roomId, key) {
    if (!UUID_RE.test(String(roomId || ''))) return null;
    var owner = keyOwner(key);
    if (!owner) return null;
    var host = roomHost(roomId) || roomHost(String(roomId).toLowerCase());
    return host === owner ? owner : null;
  }

  // Encoder-facing details for a channel/room and the user's key.
  function info(row, roomId) {
    var own = !roomId && opts.roomFor ? opts.roomFor(row.user_id) : null;
    var room = roomId || (own && UUID_RE.test(own) ? own : row.channel_id);
    var i = ingestAuth.ingestInfo(room, row.stream_key, opts.host, opts.port);
    return {
      key: row.stream_key,
      channel_id: row.channel_id,
      rtmp_url: i.obs_server,
      obs_server: i.obs_server,
      obs_stream_key: i.obs_stream_key,
      ingest_url: i.ingest_url,
      // Viewers: the room's player (index.js /embed/:roomId → HLS).
      // The room this key publishes into (WHEP: /api/whep/<room_id>).
      room_id: room,
      watch_path: '/embed/' + room,
      created_at: row.created_at
    };
  }

  return { credentials: credentials, rotate: rotate, keyOwner: keyOwner, roomHost: roomHost, publishOwner: publishOwner, info: info };
}

module.exports = { create: create };
