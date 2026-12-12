'use strict';
// Per-broadcast analytics: what a creator's paid dashboard is built on.
//
// One row per broadcast (go-live → end), one sample per minute while live,
// and one row per viewer visit (watch seconds, where they came from, device).
// Viewer identity is only held in memory, to count unique viewers and to merge
// one person's tabs into one visit; nothing that names a viewer is stored.
//
// index.js calls:
//   join(roomId, socketId, { userKey, src, device })  viewer arrives (any time)
//   leave(roomId, socketId)                           viewer leaves
//   start(roomId, { hostId, title, source })          go-live
//   chat(roomId, userKey) / reaction(roomId) / follow(roomId, userKey)
//   tick(healthFor)                                   once a minute
//   end(roomId)                                       end or room closed
// Reads: list(hostId, opts), detail(id), summary, liveFor, teamTotals(hostIds, since), liveHosts(hostIds).

var crypto = require('crypto');

var MAX_PRESENT = 50000;        // viewers held per room
var MAX_VISITS = 20000;         // visit rows kept per broadcast (totals still count all)
var MAX_SAMPLES = 24 * 60;      // one day of minutes
var STILL_AT_MIN = [1, 5, 10, 15, 30, 60];
var WATCH_BUCKETS = [[0, 60, '<1m'], [60, 300, '1-5m'], [300, 900, '5-15m'], [900, 1800, '15-30m'], [1800, 3600, '30-60m'], [3600, Infinity, '60m+']];
var SRC_RE = /^[a-z0-9][a-z0-9.-]{0,39}$/;

function cleanSrc(v) {
  var s = String(v || '').trim().toLowerCase().replace(/^www\./, '');
  return SRC_RE.test(s) ? s : 'direct';
}

function deviceOf(ua) {
  ua = String(ua || '');
  if (/smart-?tv|tizen|webos|roku|aft[a-z]|crkey|appletv|bravia/i.test(ua)) return 'tv';
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return ua ? 'desktop' : 'unknown';
}

function int(v) { var n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; }

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;

  db.exec('CREATE TABLE IF NOT EXISTS broadcasts (' +
    'id TEXT PRIMARY KEY, room_id TEXT NOT NULL, host_id TEXT NOT NULL, title TEXT, source TEXT,' +
    'started_at INTEGER NOT NULL, ended_at INTEGER, peak_viewers INTEGER DEFAULT 0, peak_at INTEGER,' +
    'unique_viewers INTEGER DEFAULT 0, watch_seconds INTEGER DEFAULT 0, visits INTEGER DEFAULT 0,' +
    'chat_messages INTEGER DEFAULT 0, chatters INTEGER DEFAULT 0, reactions INTEGER DEFAULT 0, follows INTEGER DEFAULT 0,' +
    'avg_kbps INTEGER, health_pct INTEGER)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_bc_host ON broadcasts(host_id, started_at)');
  db.exec('CREATE TABLE IF NOT EXISTS broadcast_samples (broadcast_id TEXT NOT NULL, minute INTEGER NOT NULL,' +
    'viewers INTEGER, joins INTEGER, leaves INTEGER, chat INTEGER, reactions INTEGER, kbps INTEGER, score INTEGER,' +
    'PRIMARY KEY (broadcast_id, minute))');
  db.exec('CREATE TABLE IF NOT EXISTS broadcast_visits (broadcast_id TEXT NOT NULL, joined_sec INTEGER NOT NULL,' +
    'seconds INTEGER NOT NULL, src TEXT, device TEXT)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_bv_b ON broadcast_visits(broadcast_id)');

  var insB = db.prepare('INSERT INTO broadcasts (id, room_id, host_id, title, source, started_at) VALUES (?, ?, ?, ?, ?, ?)');
  var updB = db.prepare('UPDATE broadcasts SET ended_at = ?, peak_viewers = ?, peak_at = ?, unique_viewers = ?, watch_seconds = ?, visits = ?,' +
    ' chat_messages = ?, chatters = ?, reactions = ?, follows = ?, avg_kbps = ?, health_pct = ? WHERE id = ?');
  var insS = db.prepare('INSERT OR REPLACE INTO broadcast_samples (broadcast_id, minute, viewers, joins, leaves, chat, reactions, kbps, score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  var insV = db.prepare('INSERT INTO broadcast_visits (broadcast_id, joined_sec, seconds, src, device) VALUES (?, ?, ?, ?, ?)');

  var present = new Map();  // roomId → { bySocket: Map(socketId → userKey), byUser: Map(userKey → {sockets:Set, since, src, device}) }
  var live = new Map();     // roomId → broadcast state

  function room(roomId) {
    var r = present.get(roomId);
    if (!r) { r = { bySocket: new Map(), byUser: new Map() }; present.set(roomId, r); }
    return r;
  }

  function closeVisit(b, v, t) {
    var from = Math.max(v.since, b.startedAt);
    var sec = Math.max(0, Math.round((t - from) / 1000));
    b.watchSeconds += sec;
    b.visits++;
    if (b.visitRows.length < MAX_VISITS) b.visitRows.push([Math.round((from - b.startedAt) / 1000), sec, v.src, v.device]);
  }

  function join(roomId, socketId, info) {
    if (!roomId || !socketId) return;
    info = info || {};
    var r = room(roomId);
    if (r.bySocket.has(socketId) || r.bySocket.size >= MAX_PRESENT) return;
    var key = String(info.userKey || socketId);
    r.bySocket.set(socketId, key);
    var u = r.byUser.get(key);
    if (u) { u.sockets.add(socketId); return; }
    var t = now();
    r.byUser.set(key, { sockets: new Set([socketId]), since: t, src: cleanSrc(info.src), device: info.device || 'unknown' });
    var b = live.get(roomId);
    if (b) { b.unique.add(key); b.min.joins++; bumpPeak(b, r.byUser.size, t); }
  }

  function leave(roomId, socketId) {
    var r = present.get(roomId);
    if (!r || !r.bySocket.has(socketId)) return;
    var key = r.bySocket.get(socketId);
    r.bySocket.delete(socketId);
    var u = r.byUser.get(key);
    if (u) {
      u.sockets.delete(socketId);
      if (!u.sockets.size) {
        r.byUser.delete(key);
        var b = live.get(roomId);
        if (b) { closeVisit(b, u, now()); b.min.leaves++; }
      }
    }
    if (!r.bySocket.size && !live.has(roomId)) present.delete(roomId);
  }

  function bumpPeak(b, n, t) { if (n > b.peak) { b.peak = n; b.peakAt = t; } }

  function start(roomId, info) {
    if (!roomId || live.has(roomId)) return live.has(roomId) ? live.get(roomId).id : null;
    info = info || {};
    var t = now();
    var b = {
      id: 'b_' + crypto.randomBytes(8).toString('hex'), roomId: roomId, hostId: String(info.hostId || ''), startedAt: t,
      title: info.title ? String(info.title).slice(0, 140) : null,
      peak: 0, peakAt: null, unique: new Set(), watchSeconds: 0, visits: 0, visitRows: [], chat: 0, chatters: new Set(),
      reactions: 0, follows: new Set(), minute: 0, min: { joins: 0, leaves: 0, chat: 0, reactions: 0 }, kbpsSum: 0, kbpsN: 0, healthy: 0, scored: 0,
    };
    insB.run(b.id, roomId, b.hostId, info.title ? String(info.title).slice(0, 140) : null, info.source || 'browser', t);
    var r = room(roomId);
    r.byUser.forEach(function (u, key) { b.unique.add(key); });
    bumpPeak(b, r.byUser.size, t);
    live.set(roomId, b);
    return b.id;
  }

  function chat(roomId, userKey) { var b = live.get(roomId); if (!b) return; b.chat++; b.min.chat++; if (userKey && b.chatters.size < MAX_PRESENT) b.chatters.add(String(userKey)); }
  function reaction(roomId) { var b = live.get(roomId); if (b) { b.reactions++; b.min.reactions++; } }
  function follow(roomId, userKey) { var b = live.get(roomId); if (b && b.follows.size < MAX_PRESENT) b.follows.add(String(userKey || Math.random())); }

  function totals(b, ended) {
    return [ended || null, b.peak, b.peakAt, b.unique.size, b.watchSeconds, b.visits, b.chat, b.chatters.size, b.reactions, b.follows.size,
      b.kbpsN ? Math.round(b.kbpsSum / b.kbpsN) : null, b.scored ? Math.round(100 * b.healthy / b.scored) : null, b.id];
  }

  // One sample per live room. healthFor(roomId) → { kbps, score } or null (score 0-10, mediasoup's).
  function sampleRoom(b, health) {
    var r = room(b.roomId);
    var kbps = health && health.kbps != null ? int(health.kbps) : null;
    var score = health && health.score != null ? Math.max(0, Math.min(10, int(health.score))) : null;
    if (kbps !== null) { b.kbpsSum += kbps; b.kbpsN++; }
    if (score !== null) { b.scored++; if (score >= 7) b.healthy++; }
    if (b.minute < MAX_SAMPLES) insS.run(b.id, b.minute, r.byUser.size, b.min.joins, b.min.leaves, b.min.chat, b.min.reactions, kbps, score);
    b.minute++;
    b.min = { joins: 0, leaves: 0, chat: 0, reactions: 0 };
    // Running totals so a crash loses at most a minute. Open visits count once they close.
    updB.run.apply(updB, totals(b, null));
  }

  function tick(healthFor) {
    live.forEach(function (b, roomId) {
      var h = null;
      try { h = healthFor ? healthFor(roomId) : null; } catch (e) { h = null; }
      sampleRoom(b, h);
    });
  }

  function end(roomId) {
    var b = live.get(roomId);
    if (!b) return null;
    var t = now();
    var r = present.get(roomId);
    if (r) r.byUser.forEach(function (u) { closeVisit(b, u, t); u.since = t; });
    var save = db.transaction(function () {
      b.visitRows.forEach(function (v) { insV.run(b.id, v[0], v[1], v[2], v[3]); });
      updB.run.apply(updB, totals(b, t));
    });
    save();
    live.delete(roomId);
    if (r && !r.bySocket.size) present.delete(roomId);
    return b.id;
  }

  // The room itself is gone: end any broadcast and forget who was there.
  function drop(roomId) { end(roomId); present.delete(roomId); }

  function isLive(roomId) { return live.has(roomId); }

  function shape(row) {
    if (!row) return null;
    var dur = row.ended_at ? Math.round((row.ended_at - row.started_at) / 1000) : Math.round((now() - row.started_at) / 1000);
    return {
      id: row.id, roomId: row.room_id, title: row.title, source: row.source, startedAt: row.started_at, endedAt: row.ended_at,
      live: !row.ended_at, durationSec: dur, peakViewers: row.peak_viewers, peakAt: row.peak_at, uniqueViewers: row.unique_viewers,
      watchSeconds: row.watch_seconds, visits: row.visits, avgWatchSec: row.visits ? Math.round(row.watch_seconds / row.visits) : 0,
      chatMessages: row.chat_messages, chatters: row.chatters, reactions: row.reactions, follows: row.follows,
      avgKbps: row.avg_kbps, healthPct: row.health_pct,
    };
  }

  function list(hostId, o) {
    o = o || {};
    var since = o.since || 0;
    var limit = Math.max(1, Math.min(200, int(o.limit) || 50));
    return db.prepare('SELECT * FROM broadcasts WHERE host_id = ? AND started_at >= ? ORDER BY started_at DESC LIMIT ?')
      .all(String(hostId), since, limit).map(shape);
  }

  function detail(id) {
    var row = db.prepare('SELECT * FROM broadcasts WHERE id = ?').get(String(id));
    if (!row) return null;
    var out = shape(row);
    out.hostId = row.host_id;
    out.samples = db.prepare('SELECT minute, viewers, joins, leaves, chat, reactions, kbps, score FROM broadcast_samples WHERE broadcast_id = ? ORDER BY minute').all(row.id);
    var visits = db.prepare('SELECT seconds, src, device FROM broadcast_visits WHERE broadcast_id = ?').all(row.id);
    var n = visits.length;
    out.stillWatching = STILL_AT_MIN.map(function (m) {
      var c = visits.filter(function (v) { return v.seconds >= m * 60; }).length;
      return { minutes: m, pct: n ? Math.round(100 * c / n) : 0 };
    });
    out.watchTime = WATCH_BUCKETS.map(function (bk) {
      return { label: bk[2], visits: visits.filter(function (v) { return v.seconds >= bk[0] && v.seconds < bk[1]; }).length };
    });
    out.sources = countBy(visits, 'src', 8);
    out.devices = countBy(visits, 'device', 5);
    return out;
  }

  // What a sponsor's live link shows: the host's live broadcast right now
  // (open visits counted up to now), else their latest one. Counts only.
  function liveFor(hostId) {
    hostId = String(hostId);
    var b = null;
    live.forEach(function (x) { if (x.hostId === hostId && (!b || x.startedAt > b.startedAt)) b = x; });
    if (b) {
      var t = now(), r = present.get(b.roomId), open = 0, watching = 0;
      if (r) { watching = r.byUser.size; r.byUser.forEach(function (u) { open += Math.max(0, Math.round((t - Math.max(u.since, b.startedAt)) / 1000)); }); }
      var samples = db.prepare('SELECT minute, viewers FROM broadcast_samples WHERE broadcast_id = ? ORDER BY minute DESC LIMIT 120').all(b.id).reverse();
      return {
        live: true, startedAt: b.startedAt, durationSec: Math.round((t - b.startedAt) / 1000), watchingNow: watching,
        peakViewers: b.peak, uniqueViewers: b.unique.size, watchSeconds: b.watchSeconds + open,
        chatMessages: b.chat, reactions: b.reactions, follows: b.follows.size, samples: samples,
      };
    }
    var row = db.prepare('SELECT * FROM broadcasts WHERE host_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 1').get(hostId);
    if (!row) return { live: false, last: null };
    var d = shape(row);
    return { live: false, last: { startedAt: d.startedAt, endedAt: d.endedAt, durationSec: d.durationSec, peakViewers: d.peakViewers, uniqueViewers: d.uniqueViewers,
      watchSeconds: d.watchSeconds, chatMessages: d.chatMessages, reactions: d.reactions, follows: d.follows } };
  }

  // A creator's audience over a window, for the sponsor media kit.
  function summary(hostId, since) {
    var rows = db.prepare('SELECT * FROM broadcasts WHERE host_id = ? AND started_at >= ?').all(String(hostId), since || 0);
    var t = { broadcasts: rows.length, streamedSec: 0, watchSeconds: 0, visits: 0, viewers: 0, bestPeak: 0, peakSum: 0, chatMessages: 0, follows: 0, healthSum: 0, healthN: 0 };
    rows.forEach(function (r) {
      var b = shape(r);
      t.streamedSec += b.durationSec; t.watchSeconds += b.watchSeconds || 0; t.visits += b.visits || 0; t.viewers += b.uniqueViewers || 0;
      t.bestPeak = Math.max(t.bestPeak, b.peakViewers || 0); t.peakSum += b.peakViewers || 0;
      t.chatMessages += b.chatMessages || 0; t.follows += b.follows || 0;
      if (b.healthPct !== null && b.healthPct !== undefined) { t.healthSum += b.healthPct; t.healthN++; }
    });
    var visits = rows.length ? db.prepare('SELECT v.src, v.device FROM broadcast_visits v JOIN broadcasts b ON b.id = v.broadcast_id WHERE b.host_id = ? AND b.started_at >= ?').all(String(hostId), since || 0) : [];
    return {
      broadcasts: t.broadcasts,
      hoursStreamed: Math.round(t.streamedSec / 360) / 10,
      watchHours: Math.round(t.watchSeconds / 360) / 10,
      viewers: t.viewers,                 // unique viewers per broadcast, added up
      avgPeak: t.broadcasts ? Math.round(t.peakSum / t.broadcasts) : 0,
      bestPeak: t.bestPeak,
      avgWatchSec: t.visits ? Math.round(t.watchSeconds / t.visits) : 0,
      chatPer100: t.viewers ? Math.round(1000 * t.chatMessages / t.viewers) / 10 : 0,
      chatMessages: t.chatMessages,
      follows: t.follows,
      healthPct: t.healthN ? Math.round(t.healthSum / t.healthN) : null,
      sources: countBy(visits, 'src', 6),
      devices: countBy(visits, 'device', 5),
    };
  }

  // A workspace's creators at a glance: per-host totals over a window, in one query.
  function teamTotals(hostIds, since) {
    var ids = (hostIds || []).map(String).filter(Boolean).slice(0, 500);
    var out = {};
    ids.forEach(function (id) { out[id] = { broadcasts: 0, watchHours: 0, viewers: 0, avgPeak: 0, bestPeak: 0, lastLiveAt: null }; });
    if (!ids.length) return out;
    var rows = db.prepare('SELECT host_id, COUNT(*) AS n, SUM(watch_seconds) AS ws, SUM(unique_viewers) AS uv, SUM(peak_viewers) AS ps,' +
      ' MAX(peak_viewers) AS bp, MAX(started_at) AS last FROM broadcasts WHERE started_at >= ? AND host_id IN (' +
      ids.map(function () { return '?'; }).join(',') + ') GROUP BY host_id').all([since || 0].concat(ids));
    rows.forEach(function (r) {
      out[r.host_id] = {
        broadcasts: r.n, watchHours: Math.round((r.ws || 0) / 360) / 10, viewers: r.uv || 0,
        avgPeak: r.n ? Math.round((r.ps || 0) / r.n) : 0, bestPeak: r.bp || 0, lastLiveAt: r.last || null,
      };
    });
    return out;
  }

  // Who among these hosts is live right now, with the counts a team wall shows.
  function liveHosts(hostIds) {
    var want = new Set((hostIds || []).map(String));
    var out = {}, t = now();
    live.forEach(function (b) {
      if (!want.has(b.hostId)) return;
      if (out[b.hostId] && out[b.hostId].startedAt > b.startedAt) return;
      var r = present.get(b.roomId);
      var samples = db.prepare('SELECT minute, viewers FROM broadcast_samples WHERE broadcast_id = ? ORDER BY minute DESC LIMIT 30').all(b.id).reverse();
      out[b.hostId] = {
        title: b.title || null, startedAt: b.startedAt, durationSec: Math.round((t - b.startedAt) / 1000),
        watchingNow: r ? r.byUser.size : 0, peakViewers: b.peak, uniqueViewers: b.unique.size,
        chatMessages: b.chat, samples: samples.map(function (x) { return x.viewers || 0; }),
      };
    });
    return out;
  }

  function countBy(rows, k, top) {
    var m = new Map();
    rows.forEach(function (r) { var v = r[k] || 'unknown'; m.set(v, (m.get(v) || 0) + 1); });
    var all = Array.from(m, function (e) { return { name: e[0], visits: e[1] }; }).sort(function (a, b) { return b.visits - a.visits; });
    if (all.length <= top) return all;
    var rest = all.slice(top - 1).reduce(function (s, x) { return s + x.visits; }, 0);
    return all.slice(0, top - 1).concat([{ name: 'other', visits: rest }]);
  }

  return { join: join, leave: leave, start: start, chat: chat, reaction: reaction, follow: follow, tick: tick, end: end, drop: drop, isLive: isLive, list: list, detail: detail, summary: summary, liveFor: liveFor, teamTotals: teamTotals, liveHosts: liveHosts };
}

// Health from mediasoup producer stats: summed bitrate across layers, worst score.
function healthFromStats(statsLists) {
  var kbps = 0, score = null, any = false;
  (statsLists || []).forEach(function (list) {
    (list || []).forEach(function (s) {
      if (!s || (s.type && s.type !== 'inbound-rtp')) return;
      any = true;
      if (typeof s.bitrate === 'number') kbps += s.bitrate / 1000;
      if (typeof s.score === 'number') score = score === null ? s.score : Math.min(score, s.score);
    });
  });
  return any ? { kbps: Math.round(kbps), score: score } : null;
}

module.exports = { create: create, cleanSrc: cleanSrc, deviceOf: deviceOf, healthFromStats: healthFromStats, STILL_AT_MIN: STILL_AT_MIN };
