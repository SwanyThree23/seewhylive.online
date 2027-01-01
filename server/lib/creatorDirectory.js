'use strict';
// Rows from before workspaces have no tenant_id: they belong to the default workspace.
var DEFAULT_TENANT = "'00000000-0000-0000-0000-000000000001'";
// Creator directory: everyone who has gone live at least once (broadcasts
// table), with their public profile, whether they're live now, and a link to
// their room. Search by name, @handle, show title or category.
//
// Private: a room that is private (or was ever private/paid/subscriber-only)
// never gets its link or live details listed. Deleted accounts and placeholder
// handles (fan_xxxx from email sign-in) are named "Creator". Emails are never read.
//
// create({ db, pgQuery?, liveList, isPrivate, tenantId?, now? })
//   list(q, { live, limit, tenantId }) -> Promise<{ creators, total }>
//   get(hostId, tenantId)              -> Promise<entry|null>

var MAX_CREATORS = 500;   // most recent hosts considered
var CACHE_MS = 30000;
var PLACEHOLDER_RE = /^fan_[a-f0-9]{4,}$/i;

function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }

function create(deps) {
  var db = deps.db;
  var now = deps.now || function () { return Date.now(); };
  var cache = new Map(); // tenantId -> { at, rows }

  function hosts() {
    try {
      return db.prepare(
        'SELECT host_id, COUNT(*) AS shows, MAX(started_at) AS last_at FROM broadcasts GROUP BY host_id ORDER BY last_at DESC LIMIT ' + MAX_CREATORS
      ).all();
    } catch (e) { return []; }
  }
  // Shows recorded in the main database (streams): public ones only. Older shows and
  // shows from another server live only here.
  async function pgHosts(tenantId) {
    if (!deps.pgQuery) return [];
    try {
      var r = await deps.pgQuery(
        "SELECT creator_id::text AS host_id, COUNT(*)::int AS shows, (EXTRACT(EPOCH FROM MAX(COALESCE(started_at, created_at))) * 1000)::bigint AS last_at FROM streams " +
        "WHERE creator_id IS NOT NULL AND COALESCE(privacy, 'public') = 'public'" + (tenantId ? ' AND (tenant_id = $1::uuid OR (tenant_id IS NULL AND $1::uuid = ' + DEFAULT_TENANT + '::uuid))' : '') +
        ' GROUP BY creator_id ORDER BY last_at DESC NULLS LAST LIMIT ' + MAX_CREATORS, tenantId ? [tenantId] : []);
      return (r.rows || []).map(function (x) { return { host_id: x.host_id, shows: Number(x.shows) || 0, last_at: Number(x.last_at) || null }; });
    } catch (e) { return []; }
  }
  // Both sources, one row per creator (the larger count, the latest time).
  async function allHosts(tenantId) {
    var by = new Map();
    hosts().concat(await pgHosts(tenantId)).forEach(function (h) {
      var id = String(h.host_id);
      var t = h.last_at ? (h.last_at < 1e11 ? h.last_at * 1000 : h.last_at) : null;
      var cur = by.get(id);
      if (!cur) by.set(id, { host_id: id, shows: h.shows, last_at: t });
      else { cur.shows = Math.max(cur.shows, h.shows); cur.last_at = Math.max(cur.last_at || 0, t || 0) || null; }
    });
    return Array.from(by.values()).sort(function (a, b) { return (b.last_at || 0) - (a.last_at || 0); }).slice(0, MAX_CREATORS);
  }
  function latestRoom(hostId) {
    try { var r = db.prepare('SELECT room_id FROM broadcasts WHERE host_id = ? ORDER BY started_at DESC LIMIT 1').get(hostId); return r ? r.room_id : null; }
    catch (e) { return null; }
  }
  function wasPrivate(roomId) {
    if (!roomId) return true;
    if (deps.isPrivate && deps.isPrivate(roomId)) return true;
    try { var t = db.prepare('SELECT was_private FROM room_threads WHERE room_id = ?').get(roomId); return !!(t && t.was_private); } catch (e) { return false; }
  }
  function localProfiles(ids) {
    var out = {};
    if (!ids.length) return out;
    try {
      var q = db.prepare('SELECT user_id, username, display_name, bio, avatar_emoji, follower_count FROM user_profiles WHERE user_id IN (' + ids.map(function () { return '?'; }).join(',') + ')');
      q.all.apply(q, ids).forEach(function (r) { out[r.user_id] = r; });
    } catch (e) { /* table missing in tests */ }
    return out;
  }
  async function pgProfiles(ids, tenantId) {
    var out = {};
    if (!deps.pgQuery || !ids.length) return null;
    var uuids = ids.filter(function (i) { return /^[0-9a-f-]{36}$/i.test(i); });
    if (!uuids.length) return out;
    try {
      var r = await deps.pgQuery(
        'SELECT id::text AS id, username, display_name, avatar_url, bio, follower_count, deleted_at FROM users WHERE id::text = ANY($1)' + (tenantId ? ' AND (tenant_id = $2::uuid OR (tenant_id IS NULL AND $2::uuid = ' + DEFAULT_TENANT + '::uuid))' : ''),
        tenantId ? [uuids, tenantId] : [uuids]);
      (r.rows || []).forEach(function (u) { out[u.id] = u; });
      return out;
    } catch (e) { return null; }
  }

  async function build(tenantId) {
    var c = cache.get(tenantId || '');
    if (c && now() - c.at < CACHE_MS) return c.rows;
    var hs = await allHosts(tenantId);
    var ids = hs.map(function (h) { return String(h.host_id); });
    var local = localProfiles(ids);
    var pg = await pgProfiles(ids, tenantId);
    var rows = [];
    hs.forEach(function (h) {
      var id = String(h.host_id);
      var p = pg ? pg[id] : null;
      if (pg && /^[0-9a-f-]{36}$/i.test(id) && !p) return; // not in this workspace (or gone)
      if (p && p.deleted_at) return;
      var l = local[id] || {};
      var handle = clean((p && p.username) || l.username, 40);
      if (PLACEHOLDER_RE.test(handle)) handle = '';
      var name = clean((p && p.display_name) || l.display_name, 60) || (handle ? handle : 'Creator');
      var roomId = latestRoom(id);
      var priv = wasPrivate(roomId);
      rows.push({
        id: id, name: name, handle: handle,
        avatarUrl: p && p.avatar_url && /^https:\/\//i.test(p.avatar_url) ? String(p.avatar_url).slice(0, 500) : null,
        avatarEmoji: clean(l.avatar_emoji, 8) || '🎙️',
        bio: clean((p && p.bio) || l.bio, 200),
        followers: Math.max(0, Number((p && p.follower_count) || l.follower_count || 0) | 0),
        shows: h.shows, lastLiveAt: h.last_at || null,
        roomId: priv ? null : roomId,
      });
    });
    cache.set(tenantId || '', { at: now(), rows: rows });
    return rows;
  }

  function withLive(rows) {
    var live = {};
    (deps.liveList ? deps.liveList() : []).forEach(function (r) {
      if (!r.hostUserId || !r.isLive || (deps.isPrivate && deps.isPrivate(r.roomId))) return;
      live[String(r.hostUserId)] = r;
    });
    return rows.map(function (c) {
      var l = live[c.id];
      if (!l) return Object.assign({}, c, { live: null });
      return Object.assign({}, c, {
        name: c.name === 'Creator' && l.hostName ? clean(l.hostName, 60) : c.name,
        roomId: l.roomId,
        live: { title: clean(l.title, 120), category: clean(l.category, 40), hereNow: l.hereNow || 0, stageCount: l.stageCount || 0,
          startedAt: l.startedAt ? (l.startedAt < 1e11 ? l.startedAt * 1000 : l.startedAt) : null, access: l.access || 'public', priceCents: l.priceCents || 0 },
      });
    });
  }

  function matches(c, q) {
    if (!q) return true;
    var hay = [c.name, c.handle, c.bio, c.live && c.live.title, c.live && c.live.category].join(' ').toLowerCase();
    return q.split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w.replace(/^@/, '')) !== -1; });
  }

  async function list(q, o) {
    o = o || {};
    q = clean(q, 60).toLowerCase();
    var rows = withLive(await build(o.tenantId || deps.tenantId)).filter(function (c) { return matches(c, q) && (!o.live || c.live); });
    rows.sort(function (a, b) {
      if (!!a.live !== !!b.live) return a.live ? -1 : 1;
      if (a.live && b.live) return b.live.hereNow - a.live.hereNow;
      return (b.lastLiveAt || 0) - (a.lastLiveAt || 0);
    });
    var limit = Math.min(Math.max(parseInt(o.limit, 10) || 30, 1), 60);
    return { creators: rows.slice(0, limit), total: rows.length };
  }
  async function get(hostId, tenantId) {
    var rows = withLive(await build(tenantId || deps.tenantId));
    return rows.filter(function (c) { return c.id === String(hostId); })[0] || null;
  }
  return { list: list, get: get, clearCache: function () { cache.clear(); } };
}

module.exports = { create: create, PLACEHOLDER_RE: PLACEHOLDER_RE };
