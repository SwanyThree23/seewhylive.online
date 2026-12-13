'use strict';
// Links the server's SQLite data (rooms, broadcasts, earnings) to workspaces.
//
// Every creator has a personal workspace in Postgres. A small SQLite cache maps
// user id -> that workspace, and triggers stamp workspace_id on new rows from
// it, so the many places that insert rooms, broadcasts and earnings don't each
// need to know about workspaces, and live streaming keeps working when
// Postgres is down. A background sync fills the cache and backfills old rows.
//
// Who is paid is unchanged: earnings still go to the creator who earned them.
// workspace_id says which workspace's dashboard shows a row.

var TABLES = {
  rooms: { user: 'host_id' },
  broadcasts: { user: 'host_id', room: 'room_id' },
  creator_earnings: { user: 'creator_id', room: 'stream_id' },
};
var RETRY_MISSING_MS = 24 * 3600e3;   // a user with no Postgres account
var SYNC_EVERY_MS = 5 * 60e3;

function hasTable(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS workspace_cache (user_id TEXT PRIMARY KEY, workspace_id TEXT, slug TEXT, refreshed_at INTEGER NOT NULL)');
  Object.keys(TABLES).forEach(function (t) {
    if (!hasTable(db, t)) return;
    var cols = db.prepare('PRAGMA table_info(' + t + ')').all().map(function (c) { return c.name; });
    if (cols.indexOf('workspace_id') === -1) db.exec('ALTER TABLE ' + t + ' ADD COLUMN workspace_id TEXT');
    db.exec('CREATE INDEX IF NOT EXISTS idx_' + t + '_ws ON ' + t + '(workspace_id)');
    var spec = TABLES[t];
    // A row in a room takes the room's workspace; otherwise its creator's.
    var pick = (spec.room ? '(SELECT r.workspace_id FROM rooms r WHERE r.room_id = NEW.' + spec.room + ' AND r.workspace_id IS NOT NULL), ' : '') +
      '(SELECT c.workspace_id FROM workspace_cache c WHERE c.user_id = NEW.' + spec.user + ')';
    db.exec('DROP TRIGGER IF EXISTS ' + t + '_workspace');
    db.exec('CREATE TRIGGER ' + t + '_workspace AFTER INSERT ON ' + t + ' WHEN NEW.workspace_id IS NULL BEGIN ' +
      'UPDATE ' + t + ' SET workspace_id = ' + (spec.room ? 'COALESCE(' + pick + ')' : pick) + ' WHERE rowid = NEW.rowid; END');
  });
}

function create(opts) {
  var db = opts.db;
  var service = opts.service;           // lib/workspaces.js
  var logger = opts.logger || { warn: function () {}, info: function () {} };
  var now = opts.now || Date.now;
  var isPgUp = opts.isPgUp || function () { return true; };
  migrate(db);

  var getCache = db.prepare('SELECT workspace_id, slug, refreshed_at FROM workspace_cache WHERE user_id = ?');
  var putCache = db.prepare('INSERT INTO workspace_cache (user_id, workspace_id, slug, refreshed_at) VALUES (?, ?, ?, ?)' +
    ' ON CONFLICT(user_id) DO UPDATE SET workspace_id = excluded.workspace_id, slug = excluded.slug, refreshed_at = excluded.refreshed_at');

  function remember(userId, ws) {
    putCache.run(String(userId), ws ? ws.id : null, ws ? ws.slug : null, now());
    if (ws) backfillUser(String(userId), ws.id);
  }

  var backfillStmts = {};
  Object.keys(TABLES).forEach(function (t) {
    if (!hasTable(db, t)) return;
    var spec = TABLES[t];
    backfillStmts[t] = db.prepare('UPDATE ' + t + ' SET workspace_id = ' +
      (spec.room ? 'COALESCE((SELECT r.workspace_id FROM rooms r WHERE r.room_id = ' + t + '.' + spec.room + ' AND r.workspace_id IS NOT NULL), ?)' : '?') +
      ' WHERE ' + spec.user + ' = ? AND workspace_id IS NULL');
  });
  // Rooms first, so broadcasts and earnings in them follow the room.
  var backfillUser = db.transaction(function (userId, wsId) {
    ['rooms', 'broadcasts', 'creator_earnings'].forEach(function (t) {
      if (backfillStmts[t]) backfillStmts[t].run(wsId, userId);
    });
  });

  // Users with rows but no cached workspace (or a stale "no account" entry).
  function pendingUsers(limit) {
    var parts = Object.keys(backfillStmts).map(function (t) {
      return 'SELECT DISTINCT ' + TABLES[t].user + ' AS u FROM ' + t + ' WHERE workspace_id IS NULL';
    });
    if (!parts.length) return [];
    return db.prepare('SELECT u FROM (' + parts.join(' UNION ') + ') x LEFT JOIN workspace_cache c ON c.user_id = x.u' +
      ' WHERE u IS NOT NULL AND u <> \'\' AND (c.user_id IS NULL OR (c.workspace_id IS NULL AND c.refreshed_at < ?)) LIMIT ?')
      .all(now() - RETRY_MISSING_MS, limit).map(function (r) { return r.u; });
  }

  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  async function resolve(userId) {
    // Guests and test ids are not accounts; don't ask Postgres about them.
    if (!UUID_RE.test(userId)) { remember(userId, null); return null; }
    try {
      var ws = await service.ensurePersonal(null, userId);
      remember(userId, ws);
      return ws;
    } catch (e) {
      if (e && e.code === 'user_not_found') { remember(userId, null); return null; }
      throw e;
    }
  }

  var syncing = null;
  function sync() {
    if (syncing) return syncing;
    if (!isPgUp()) return Promise.resolve({ skipped: true });
    syncing = (async function () {
      var done = 0;
      try {
        for (var round = 0; round < 20; round++) {
          var users = pendingUsers(50);
          if (!users.length) break;
          for (var i = 0; i < users.length; i++) { await resolve(users[i]); done++; }
        }
      } catch (e) {
        logger.warn('[workspaces] sync stopped', { err: e.message });
      } finally {
        syncing = null;
      }
      return { resolved: done };
    })();
    return syncing;
  }

  // Look up (and cache) a user's personal workspace now, e.g. when they go live.
  function warm(userId) {
    if (!userId) return;
    var c = getCache.get(String(userId));
    if (c && (c.workspace_id || c.refreshed_at > now() - RETRY_MISSING_MS)) return;
    if (!isPgUp()) return;
    resolve(String(userId)).catch(function (e) { logger.warn('[workspaces] warm failed', { err: e.message }); });
  }

  var timer = null;
  function start() {
    if (timer) return;
    var first = setTimeout(sync, 15000);
    if (first.unref) first.unref();
    timer = setInterval(sync, SYNC_EVERY_MS);
    if (timer.unref) timer.unref();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  // ── Workspace overview, from SQLite. ──
  function overview(workspaceId, o) {
    var opt = o || {};
    var since = now() - 30 * 86400e3;
    var t = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(ended_at, ?) - started_at), 0) AS ms, COALESCE(SUM(watch_seconds), 0) AS ws,' +
      ' COALESCE(SUM(unique_viewers), 0) AS uv, COALESCE(MAX(peak_viewers), 0) AS bp, COALESCE(SUM(chat_messages), 0) AS chat,' +
      ' COALESCE(SUM(follows), 0) AS fol FROM broadcasts WHERE workspace_id = ? AND started_at >= ?').get(now(), workspaceId, since);
    var out = {
      last30Days: {
        broadcasts: t.n, hoursStreamed: Math.round(t.ms / 360000) / 10, watchHours: Math.round(t.ws / 360) / 10,
        viewers: t.uv, bestPeak: t.bp, chatMessages: t.chat, follows: t.fol,
      },
      recent: db.prepare('SELECT id, room_id AS roomId, host_id AS hostId, title, started_at AS startedAt, ended_at AS endedAt, peak_viewers AS peakViewers,' +
        ' unique_viewers AS uniqueViewers FROM broadcasts WHERE workspace_id = ? ORDER BY started_at DESC LIMIT 5').all(workspaceId),
      live: liveIn(workspaceId),
    };
    if (opt.withEarnings && hasTable(db, 'creator_earnings')) {
      var e = db.prepare('SELECT COALESCE(SUM(creator_cents), 0) AS net, COUNT(CASE WHEN amount_cents > 0 THEN 1 END) AS n' +
        ' FROM creator_earnings WHERE workspace_id = ? AND created_at >= ?').get(workspaceId, since);
      out.last30Days.earningsCents = e.net;
      out.last30Days.payments = e.n;
    }
    return out;
  }

  // Live now: broadcasts in this workspace that broadcastStats says are live.
  function liveIn(workspaceId) {
    var stats = opts.broadcastStats;
    var rows = db.prepare('SELECT id, room_id, host_id, title, started_at FROM broadcasts WHERE workspace_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 20').all(workspaceId);
    return rows.filter(function (r) { return !stats || stats.isLive(r.room_id); }).map(function (r) {
      var h = stats && stats.liveHosts ? (stats.liveHosts([r.host_id])[r.host_id] || {}) : {};
      return { broadcastId: r.id, roomId: r.room_id, hostId: r.host_id, title: r.title || h.title || null, startedAt: r.started_at, watchingNow: h.watchingNow || 0, peakViewers: h.peakViewers || 0 };
    });
  }

  function broadcasts(workspaceId, q) {
    var query = q || {};
    var limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), 100);
    var before = parseInt(query.before, 10);
    var params = [workspaceId];
    var where = 'workspace_id = ?';
    if (before > 0) { where += ' AND started_at < ?'; params.push(before); }
    params.push(limit);
    return db.prepare('SELECT id, room_id AS roomId, host_id AS hostId, title, source, started_at AS startedAt, ended_at AS endedAt, peak_viewers AS peakViewers,' +
      ' unique_viewers AS uniqueViewers, watch_seconds AS watchSeconds, chat_messages AS chatMessages, follows, health_pct AS healthPct' +
      ' FROM broadcasts WHERE ' + where + ' ORDER BY started_at DESC LIMIT ?').all(params);
  }

  // The workspace a room belongs to, or null.
  var roomWs = db.prepare('SELECT workspace_id FROM rooms WHERE room_id = ?');
  function roomWorkspace(roomId) {
    var r = roomWs.get(String(roomId || ''));
    return r ? r.workspace_id : null;
  }

  // Live Control: what's live now, with the per-minute viewer counts.
  var samplesOf = null;   // prepared on first use: broadcast_samples may not exist yet
  function live(workspaceId) {
    var hasSamples = hasTable(db, 'broadcast_samples');
    if (hasSamples && !samplesOf) samplesOf = db.prepare('SELECT minute, viewers FROM broadcast_samples WHERE broadcast_id = ? ORDER BY minute DESC LIMIT 120');
    return liveIn(workspaceId).map(function (l) {
      var samples = hasSamples ? samplesOf.all(l.broadcastId).reverse().map(function (x) { return { minute: x.minute, viewers: x.viewers || 0 }; }) : [];
      return Object.assign({}, l, { durationSec: Math.max(0, Math.round((now() - l.startedAt) / 1000)), samples: samples });
    });
  }

  return { sync: sync, warm: warm, remember: remember, start: start, stop: stop, overview: overview, broadcasts: broadcasts, live: live, roomWorkspace: roomWorkspace, _pendingUsers: pendingUsers };
}

module.exports = { create: create, migrate: migrate };
