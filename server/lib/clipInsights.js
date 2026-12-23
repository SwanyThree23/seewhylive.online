'use strict';
// Clip insights: how each clipped moment did, for the creator who streamed it.
//
// Viewers' moment feed records views, likes, shares and "Full replay" opens.
// Views, shares and opens count at most once per viewer per moment per day,
// and likes once per viewer, so refreshing can't inflate them. A viewer is the
// signed-in user id, or for guests a daily-salted hash of the IP and a random
// browser id; the raw IP is never stored.
//
// Ownership comes from the broadcasts table (who was hosting a room and when),
// not from the room id, because the studio room is shared by every host. A
// moment belongs to a creator only if it was marked during one of their
// broadcasts. Money comes from the creator_earnings ledger (tips, gifts, Super
// Chats, paywall, store orders) for that broadcast's room and time.

var crypto = require('crypto');

var KINDS = ['view', 'share', 'open'];
var WINDOW_BEFORE = 15;   // seconds before the marker, same as the feed's clip
var WINDOW_AFTER = 15;    // seconds after it
var MAX_BROADCASTS = 100;
var MAX_MARKERS_PER_BROADCAST = 50;
var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var DAY_MS = 86400000;

function dayOf(ms) { return Math.floor(ms / DAY_MS); }

function viewerKey(opts) {
  var o = opts || {};
  if (o.userId && !String(o.userId).startsWith('anon')) return 'u:' + String(o.userId).slice(0, 64);
  var anon = /^[A-Za-z0-9_-]{8,64}$/.test(String(o.anonId || '')) ? String(o.anonId) : '';
  var day = dayOf(o.now == null ? Date.now() : o.now);
  return 'g:' + crypto.createHash('sha256')
    .update(String(o.salt || '') + '|' + day + '|' + String(o.ip || '') + '|' + anon)
    .digest('hex').slice(0, 24);
}

function create(db) {
  db.exec('CREATE TABLE IF NOT EXISTS clip_events (marker_id TEXT NOT NULL, kind TEXT NOT NULL, viewer TEXT NOT NULL, day INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (marker_id, kind, viewer, day))');
  db.exec('CREATE TABLE IF NOT EXISTS clip_likes (marker_id TEXT NOT NULL, viewer TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (marker_id, viewer))');
  db.exec('CREATE INDEX IF NOT EXISTS idx_clip_events_marker ON clip_events(marker_id, kind)');

  var insEvent = db.prepare('INSERT OR IGNORE INTO clip_events (marker_id, kind, viewer, day, ts) VALUES (?, ?, ?, ?, ?)');
  var insLike = db.prepare('INSERT OR IGNORE INTO clip_likes (marker_id, viewer, ts) VALUES (?, ?, ?)');
  var delLike = db.prepare('DELETE FROM clip_likes WHERE marker_id = ? AND viewer = ?');
  var likeCount = db.prepare('SELECT COUNT(*) AS n FROM clip_likes WHERE marker_id = ?');
  var likedBy = db.prepare('SELECT 1 FROM clip_likes WHERE marker_id = ? AND viewer = ?');
  var eventCounts = db.prepare('SELECT kind, COUNT(*) AS n FROM clip_events WHERE marker_id = ? GROUP BY kind');
  var markerById = db.prepare('SELECT id, room_id, ts FROM clip_markers WHERE id = ?');

  function marker(id) {
    if (!ID_RE.test(String(id || ''))) return null;
    return markerById.get(String(id)) || null;
  }

  function record(markerId, kind, viewer, now) {
    if (KINDS.indexOf(kind) === -1) return false;
    var t = now == null ? Date.now() : now;
    return insEvent.run(String(markerId), kind, String(viewer), dayOf(t), t).changes === 1;
  }

  function setLike(markerId, viewer, on, now) {
    if (on) insLike.run(String(markerId), String(viewer), now == null ? Date.now() : now);
    else delLike.run(String(markerId), String(viewer));
    return { likes: likeCount.get(String(markerId)).n, liked: !!on };
  }

  function likesFor(ids, viewer) {
    var out = {};
    (ids || []).slice(0, 50).forEach(function(id) {
      if (!ID_RE.test(String(id))) return;
      out[id] = { likes: likeCount.get(String(id)).n, liked: viewer ? !!likedBy.get(String(id), String(viewer)) : false };
    });
    return out;
  }

  function counts(markerId) {
    var c = { views: 0, shares: 0, opens: 0, likes: likeCount.get(markerId).n };
    eventCounts.all(markerId).forEach(function(r) {
      if (r.kind === 'view') c.views = r.n;
      else if (r.kind === 'share') c.shares = r.n;
      else if (r.kind === 'open') c.opens = r.n;
    });
    return c;
  }

  function earnings(creatorId, roomId, fromMs, toMs) {
    var rows;
    try {
      rows = db.prepare(
        "SELECT payment_type AS k, COUNT(*) AS n, COALESCE(SUM(creator_cents),0) AS c FROM creator_earnings " +
        "WHERE creator_id = ? AND stream_id = ? AND amount_cents > 0 AND payment_type != 'payout' AND created_at >= ? AND created_at <= ? GROUP BY payment_type"
      ).all(String(creatorId), String(roomId), fromMs, toMs);
    } catch (e) { rows = []; }
    var out = { cents: 0, count: 0, storeCents: 0, tipCents: 0 };
    rows.forEach(function(r) {
      out.cents += r.c; out.count += r.n;
      if (r.k === 'merch') out.storeCents += r.c; else out.tipCents += r.c;
    });
    return out;
  }

  // days: 1..365. now: ms (tests).
  function insights(creatorId, opts) {
    var o = opts || {};
    var now = o.now == null ? Date.now() : o.now;
    var days = Math.min(365, Math.max(1, parseInt(o.days, 10) || 30));
    var since = now - days * DAY_MS;
    var bcs = db.prepare('SELECT id, room_id, title, started_at, ended_at FROM broadcasts WHERE host_id = ? AND started_at >= ? ORDER BY started_at DESC LIMIT ?')
      .all(String(creatorId), since, MAX_BROADCASTS);
    var markersIn = db.prepare('SELECT id, ts, label FROM clip_markers WHERE room_id = ? AND ts BETWEEN ? AND ? ORDER BY ts ASC LIMIT ?');

    var clips = [];
    var broadcasts = bcs.map(function(b) {
      var endMs = b.ended_at || now;
      var money = earnings(creatorId, b.room_id, b.started_at, endMs);
      var ms = markersIn.all(b.room_id, Math.floor(b.started_at / 1000), Math.ceil(endMs / 1000), MAX_MARKERS_PER_BROADCAST);
      ms.forEach(function(m) {
        var c = counts(m.id);
        var during = earnings(creatorId, b.room_id, (m.ts - WINDOW_BEFORE) * 1000, (m.ts + WINDOW_AFTER) * 1000);
        clips.push({
          id: m.id, broadcastId: b.id, roomId: b.room_id, title: b.title || null,
          label: String(m.label || '').replace(/^✂️?\s*Clipped by .*$/u, '').slice(0, 60) || null,
          at: m.ts * 1000, offset: Math.max(0, m.ts - Math.floor(b.started_at / 1000)),
          views: c.views, likes: c.likes, shares: c.shares, opens: c.opens,
          earnedCents: during.cents, earnedCount: during.count
        });
      });
      return {
        id: b.id, title: b.title || null, startedAt: b.started_at, endedAt: b.ended_at || null,
        clips: ms.length, earnedCents: money.cents, tipCents: money.tipCents, storeCents: money.storeCents, payments: money.count
      };
    });

    clips.sort(function(a, b) { return (b.views - a.views) || (b.likes - a.likes) || (b.at - a.at); });
    var totals = clips.reduce(function(t, c) {
      t.clips++; t.views += c.views; t.likes += c.likes; t.shares += c.shares; t.opens += c.opens; t.clipEarnedCents += c.earnedCents;
      return t;
    }, { clips: 0, views: 0, likes: 0, shares: 0, opens: 0, clipEarnedCents: 0 });
    totals.broadcasts = broadcasts.length;
    totals.earnedCents = broadcasts.reduce(function(s, b) { return s + b.earnedCents; }, 0);
    totals.storeCents = broadcasts.reduce(function(s, b) { return s + b.storeCents; }, 0);
    return { days: days, totals: totals, clips: clips.slice(0, 200), broadcasts: broadcasts };
  }

  return { marker: marker, record: record, setLike: setLike, likesFor: likesFor, counts: counts, insights: insights };
}

module.exports = { create: create, viewerKey: viewerKey, KINDS: KINDS, WINDOW_BEFORE: WINDOW_BEFORE, WINDOW_AFTER: WINDOW_AFTER };
