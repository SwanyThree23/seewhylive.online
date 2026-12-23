'use strict';
// Guest Destinations (Phase 3): every panelist can push the room's program
// feed to their OWN channels. One FFmpeg `-c copy` process per destination
// (a bad key on one platform can't take down the others), all reading the
// same local program feed rtmp://127.0.0.1:1935/live/<roomId> that the
// mediasoup bridge publishes. Keys stay server-side; clients see labels only.

var PLATFORMS = {
  youtube:  { label: 'YouTube',  base: 'rtmp://a.rtmp.youtube.com/live2' },
  twitch:   { label: 'Twitch',   base: 'rtmp://live.twitch.tv/app' },
  tiktok:   { label: 'TikTok',   base: 'rtmp://push.rtmp.tiktok.com/live' },
  facebook: { label: 'Facebook', base: 'rtmps://live-api-s.facebook.com:443/rtmp' },
  kick:     { label: 'Kick',     base: 'rtmps://fa723fc1b171.global-contribute.live-video.net:443/app' },
  rumble:   { label: 'Rumble',   base: 'rtmp://p.contribute.live-video.net/live' },
  custom:   { label: 'Custom',   base: null }
};

var MAX_PER_GUEST = 3;
var MAX_PER_ROOM = 12;
var MAX_RESTARTS = 5;
var LIVE_AFTER_MS = 6000;     // running this long without exiting = live
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Stream keys: printable, no whitespace or path/shell-meaningful characters.
// Facebook keys carry ?s_bl=1&s_psm=1..., so ? = & are allowed (no shell is used).
var KEY_RE = /^[A-Za-z0-9_\-.?=&%:]{4,300}$/;
var PRIVATE_RE = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|\d+$|0x)/i;

function initDb(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS fanout_sessions (' +
    '  id          TEXT PRIMARY KEY,' +
    '  room_id     TEXT NOT NULL,' +
    '  user_id     TEXT NOT NULL,' +
    '  dest_label  TEXT NOT NULL,' +
    '  status      TEXT NOT NULL,' +
    '  restarts    INTEGER NOT NULL DEFAULT 0,' +
    '  last_error  TEXT,' +
    '  started_at  INTEGER NOT NULL,' +
    '  ended_at    INTEGER' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_fanout_sessions_room ON fanout_sessions(room_id, started_at);'
  );
}

// Build the push URL for one destination. Returns { ok, url, label } or { ok:false, error }.
// Custom hosts must also pass a DNS check (checkHost) before use.
// opts.allowHosts: exact hostnames exempt from the private-address check —
// for local end-to-end tests only (index.js never passes it in production).
function resolveDest(d, opts) {
  var p = PLATFORMS[d && d.platform];
  if (!p) return { ok: false, error: 'unknown-platform' };
  var key = String(d.streamKey || '').trim();
  if (!KEY_RE.test(key)) return { ok: false, error: 'bad-key' };
  if (d.platform !== 'custom') return { ok: true, url: p.base + '/' + key, ingest: p.base, label: p.label, host: null };
  var raw = String(d.rtmpUrl || '').trim().replace(/\/+$/, '');
  var u;
  try { u = new URL(raw); } catch (e) { return { ok: false, error: 'bad-url' }; }
  // URL keeps IPv6 literals bracketed ("[::1]"); custom destinations must use a
  // DNS name or IPv4, so any IPv6 literal is refused outright.
  var host = String(u.hostname || '').replace(/^\[|\]$/g, '');
  if (!/^rtmps?:$/i.test(u.protocol) || !host || host.indexOf(':') !== -1 || (PRIVATE_RE.test(host) && !(opts && opts.allowHosts && opts.allowHosts.indexOf(host) !== -1)) || u.username || u.password) {
    return { ok: false, error: 'bad-url' };
  }
  return { ok: true, url: raw + '/' + key, ingest: raw, label: 'Custom · ' + host.slice(0, 40), host: host };
}

// Every address a custom host resolves to must be public (no SSRF into the VPS).
// lookup: dns.promises.lookup-compatible. Resolves true/false.
async function isPublicHost(host, lookup) {
  try {
    var addrs = await (lookup || require('dns').promises.lookup)(host, { all: true });
    return !!addrs.length && !addrs.some(function(a) {
      return a.family === 6 ? /^(::|::1|::ffff:|f[cd][0-9a-f]{2}:|fe80:)/i.test(a.address) : PRIVATE_RE.test(a.address);
    });
  } catch (e) { return false; }
}

// Pre-flight "Check" for one destination, before going live. Honest about
// what it can know without broadcasting: the key's shape, the server URL,
// and that the platform's ingest server answers (TCP for rtmp://, a TLS
// handshake for rtmps://). Nothing is sent to the platform: the key never
// leaves this server, and no test video means no surprise "live" post on
// the guest's channel. Whether the key itself is accepted shows the moment
// they go live (the status chip turns LIVE or FAILED).
// opts: { allowHosts, lookup, connect(host, port, tls, timeoutMs) → Promise<boolean> }
async function checkDest(d, opts) {
  var o = opts || {};
  var r = resolveDest(d, o);
  if (!r.ok) return { ok: false, error: r.error };
  var u = new URL(r.url);
  var tls = /^rtmps:$/i.test(u.protocol);
  var host = u.hostname;
  var port = Number(u.port) || (tls ? 443 : 1935);
  if (r.host && !(o.allowHosts && o.allowHosts.indexOf(r.host) !== -1) && !(await isPublicHost(r.host, o.lookup))) return { ok: false, error: 'bad-url' };
  var started = Date.now();
  var reachable = false;
  try { reachable = await (o.connect || connectProbe)(host, port, tls, 4000); } catch (e) { reachable = false; }
  return { ok: true, label: r.label, reachable: reachable, ms: reachable ? Date.now() - started : null, secure: tls };
}

function connectProbe(host, port, secure, timeoutMs) {
  return new Promise(function(resolve) {
    var done = false;
    var sock = secure
      ? require('tls').connect({ host: host, port: port, servername: host })
      : require('net').connect({ host: host, port: port });
    function finish(ok) { if (done) return; done = true; try { sock.destroy(); } catch (e) { /* ignore */ } resolve(ok); }
    sock.setTimeout(timeoutMs || 4000, function() { finish(false); });
    sock.once(secure ? 'secureConnect' : 'connect', function() { finish(true); });
    sock.once('error', function() { finish(false); });
  });
}

function redact(url) { return String(url).replace(/\/[^/]*$/, '/<key>'); }

// deps: { spawn(cmd, args) → ChildProcess-like, db (better-sqlite3), logger,
//         inputUrl(roomId) → string, onUpdate(roomId, userId), now(), uuid(), setTimeout }
function create(deps) {
  var spawn = deps.spawn;
  var db = deps.db;
  var log = deps.logger || { info: function() {}, warn: function() {}, error: function() {} };
  var now = deps.now || Date.now;
  var later = deps.setTimeout || setTimeout;
  var uuid = deps.uuid || function() { return require('crypto').randomUUID(); };
  var onUpdate = deps.onUpdate || function() {};
  if (db) initDb(db);

  var qInsert = db ? db.prepare('INSERT INTO fanout_sessions (id, room_id, user_id, dest_label, status, restarts, started_at) VALUES (?, ?, ?, ?, ?, 0, ?)') : null;
  var qUpdate = db ? db.prepare('UPDATE fanout_sessions SET status = ?, restarts = ?, last_error = ?, ended_at = ? WHERE id = ?') : null;

  // roomId → Map<sessionId, session>
  var rooms = new Map();

  function roomMap(roomId, make) {
    var m = rooms.get(roomId);
    if (!m && make) { m = new Map(); rooms.set(roomId, m); }
    return m || null;
  }

  function persist(s) {
    if (!qUpdate) return;
    try { qUpdate.run(s.status, s.restarts, s.lastError || null, s.endedAt || null, s.id); } catch (e) { /* audit only */ }
  }

  function publicView(s) {
    // ingest: the server address only (never the key); sealed: the key is kept encrypted in the vault.
    return { id: s.id, userId: s.userId, username: s.username, label: s.label, platform: s.platform, status: s.status, restarts: s.restarts, startedAt: s.startedAt, liveAt: s.liveAt || null, lastError: s.lastError || null,
      ingest: s.ingest || null, sealed: !!s.sealed };
  }

  function spawnFor(s) {
    var args = ['-hide_banner', '-loglevel', 'error', '-rw_timeout', '15000000',
      '-i', deps.inputUrl(s.roomId), '-map', '0', '-c', 'copy', '-f', 'flv', s.url];
    var proc;
    try { proc = spawn('ffmpeg', args); } catch (e) {
      s.status = 'failed'; s.lastError = 'spawn: ' + e.message; s.endedAt = now();
      persist(s); onUpdate(s.roomId, s.userId);
      return;
    }
    s.proc = proc;
    s.spawnedAt = now();
    var errTail = '';
    if (proc.stderr && proc.stderr.on) {
      proc.stderr.on('data', function(chunk) {
        errTail = (errTail + String(chunk)).slice(-400);
      });
    }
    var liveTimer = later(function() {
      if (s.proc === proc && !s.stopped && s.status !== 'live') {
        s.status = 'live'; s.liveAt = now(); s.restarts = 0;
        persist(s); onUpdate(s.roomId, s.userId);
      }
    }, LIVE_AFTER_MS);
    proc.on('exit', function(code, signal) {
      if (liveTimer && liveTimer.unref) { /* timers fire harmlessly after exit; guarded by s.proc */ }
      if (s.proc !== proc) return;
      s.proc = null;
      if (s.stopped) return;
      // Keys never appear in errors: FFmpeg prints the URL, so scrub it.
      s.lastError = (errTail.split(s.url).join(redact(s.url)).trim().split('\n').pop() || ('exit ' + code + (signal ? ' ' + signal : ''))).slice(0, 200);
      if (s.restarts >= MAX_RESTARTS) {
        s.status = 'failed'; s.endedAt = now();
        persist(s); onUpdate(s.roomId, s.userId);
        log.warn('[costream] gave up', { roomId: s.roomId, userId: s.userId, dest: s.label, err: s.lastError });
        removeIfDone(s);
        return;
      }
      s.restarts += 1;
      s.status = 'restarting';
      persist(s); onUpdate(s.roomId, s.userId);
      later(function() { if (!s.stopped) spawnFor(s); }, Math.min(2000 * Math.pow(2, s.restarts - 1), 30000));
    });
  }

  function removeIfDone(s) {
    var m = roomMap(s.roomId, false);
    if (!m) return;
    // Keep failed sessions visible until the guest dismisses or stops them.
    if (s.status === 'ended') m.delete(s.id);
    if (m.size === 0) rooms.delete(s.roomId);
  }

  function stopSession(s, reason) {
    s.stopped = true;
    s.status = 'ended';
    s.endedAt = now();
    if (reason) s.lastError = reason;
    var p = s.proc;
    s.proc = null;
    if (p) require('./procKill').stop(p);
    persist(s);
    removeIfDone(s);
  }

  return {
    PLATFORMS: PLATFORMS,
    MAX_PER_GUEST: MAX_PER_GUEST,
    MAX_PER_ROOM: MAX_PER_ROOM,
    resolveDest: resolveDest,

    // resolved: [{ platform, url, label }] — already validated (resolveDest + DNS).
    start: function(roomId, userId, username, resolved) {
      if (!UUID_RE.test(roomId)) return { ok: false, error: 'bad-room' };
      var m = roomMap(roomId, true);
      var mine = 0, total = 0;
      m.forEach(function(s) {
        if (s.status === 'ended' || s.status === 'failed') return;
        total += 1;
        if (s.userId === userId) mine += 1;
      });
      if (!resolved || !resolved.length) return { ok: false, error: 'no-destinations' };
      if (mine + resolved.length > MAX_PER_GUEST) return { ok: false, error: 'guest-limit' };
      if (total + resolved.length > MAX_PER_ROOM) return { ok: false, error: 'room-limit' };
      var dupe = false;
      m.forEach(function(s) {
        if (s.userId !== userId || s.status === 'ended' || s.status === 'failed') return;
        resolved.forEach(function(r) { if (r.url === s.url) dupe = true; });
      });
      if (dupe) return { ok: false, error: 'already-streaming' };
      var started = [];
      resolved.forEach(function(r) {
        var s = { id: uuid(), roomId: roomId, userId: userId, username: String(username || 'Guest').slice(0, 40), platform: r.platform, label: r.label, url: r.url, ingest: r.ingest || null, sealed: !!r.sealed, status: 'starting', restarts: 0, startedAt: now(), proc: null, stopped: false };
        m.set(s.id, s);
        if (qInsert) { try { qInsert.run(s.id, roomId, userId, s.label, s.status, s.startedAt); } catch (e) {} }
        log.info('[costream] start', { roomId: roomId, userId: userId, dest: s.label, url: redact(s.url) });
        spawnFor(s);
        started.push(publicView(s));
      });
      onUpdate(roomId, userId);
      return { ok: true, sessions: started };
    },

    // Stop one destination (sessionId) or all of a user's.
    stop: function(roomId, userId, sessionId, reason) {
      var m = roomMap(roomId, false);
      if (!m) return 0;
      var n = 0;
      Array.from(m.values()).forEach(function(s) {
        if (s.userId !== userId) return;
        if (sessionId && s.id !== sessionId) return;
        if (s.status === 'failed') { m.delete(s.id); n += 1; return; }
        stopSession(s, reason);
        n += 1;
      });
      if (m.size === 0) rooms.delete(roomId);
      if (n) onUpdate(roomId, userId);
      return n;
    },

    stopRoom: function(roomId, reason) {
      var m = roomMap(roomId, false);
      if (!m) return 0;
      var users = {};
      var n = 0;
      Array.from(m.values()).forEach(function(s) { users[s.userId] = 1; if (s.status !== 'failed') stopSession(s, reason); n += 1; });
      rooms.delete(roomId);
      Object.keys(users).forEach(function(u) { onUpdate(roomId, u); });
      return n;
    },

    list: function(roomId, userId) {
      var m = roomMap(roomId, false);
      if (!m) return [];
      var out = [];
      m.forEach(function(s) { if (!userId || s.userId === userId) out.push(publicView(s)); });
      return out;
    },

    activeCount: function(roomId) {
      var m = roomMap(roomId, false);
      var n = 0;
      if (m) m.forEach(function(s) { if (s.status !== 'ended' && s.status !== 'failed') n += 1; });
      return n;
    }
  };
}

module.exports = { create: create, resolveDest: resolveDest, checkDest: checkDest, isPublicHost: isPublicHost, PLATFORMS: PLATFORMS, PRIVATE_RE: PRIVATE_RE };
