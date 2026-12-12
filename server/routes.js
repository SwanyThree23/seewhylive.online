'use strict';

var express = require('express');
var router = express.Router();
var uuidv4 = require('uuid').v4;
var Database = require('better-sqlite3');
var logger = require('./lib/logger');
var jwt = require('jsonwebtoken');
var crypto = require('crypto');
var fs = require('fs');
var os = require('os');
var https = require('https');
var multer = require('multer');
var requireAuth = require('./middleware/auth');
var db = require('./db');
var ingestAuth = require('./lib/ingestAuth');
var destinationKeys = require('./lib/destinationKeys');
var mtxKick = require('./lib/mtxKick');
var { rateLimit } = require('express-rate-limit');

// ─── Revenue split constants (immutable) ──────────────────────────────────────
var CREATOR_SPLIT = 0.90;

var ROUTES_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

var moderationRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many requests' },
});

var tipRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many tip requests' },
});

var ppvCreateRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many PPV token requests' },
});

var profileUpdateRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many profile updates — please wait.' },
});

var auraTriggerRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many aura trigger requests — please wait.' },
});

var vaultWriteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many vault write requests — please wait.' },
});

var fanoutStartRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many fanout start requests — maximum 10 per hour.' },
});

var streamWriteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many stream write requests — please wait.' },
});

var webhookTestRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many webhook test requests — please wait.' },
});

var payoutRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many payout requests — please wait.' },
});

var subscribePayRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many subscription requests — please wait.' },
});

var pushSubscribeRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many push subscription requests — please wait.' },
});

// ─── Optional module loading (graceful fallback) ──────────────────────────────
var analytics = null;
try { analytics = require('./analytics'); } catch (e) { logger.warn('[routes] analytics module unavailable'); }

var moderation = null;
try { moderation = require('./moderation'); } catch (e) { logger.warn('[routes] moderation module unavailable'); }

var search = null;
try { search = require('./search'); } catch (e) { logger.warn('[routes] search module unavailable'); }

var notifications = null;
try { notifications = require('./notifications'); } catch (e) { logger.warn('[routes] notifications module unavailable'); }
if (notifications) {
  var _vapidSubject = process.env.VAPID_SUBJECT;
  if (!_vapidSubject || !_vapidSubject.startsWith('mailto:')) {
    _vapidSubject = 'mailto:admin@seewhylive.online';
  }
  notifications.setVAPIDKeys(process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY, _vapidSubject);
}

var vault = null;
try { vault = require('./vault'); } catch (e) { logger.warn('[routes] vault module unavailable — stream keys will not be encrypted at rest'); }

var aura = null;
try { aura = require('./aura'); } catch (e) { logger.warn('[routes] aura module unavailable'); }

var stripe = null;
try { stripe = require('./stripe'); } catch (e) { logger.warn('[routes] stripe module unavailable'); }

// ─── In-memory session state ──────────────────────────────────────────────────
var _userProfiles = {};
var _usernameIndex = {}; // displayName → userId — lets GET /users/:username find profiles by name
var _pushSubscriptions = {};

// ─── SQLite helper (for user_profiles lookups) ───────────────────────────────
var _routesSqliteDb = null;
function getRoutesDb() {
  if (!_routesSqliteDb) {
    _routesSqliteDb = new Database(process.env.DB_PATH || '/opt/seewhy/data/seewhy.db');
    _routesSqliteDb.pragma('journal_mode = WAL');
  }
  return _routesSqliteDb;
}

// ─── Username availability check (public, rate-limited) ───────────────────────
var usernameCheckLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: function(req) { return req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many requests' },
});

router.get('/check-username', usernameCheckLimit, async function(req, res) {
  var username = (req.query.username || '').toLowerCase().trim();
  if (!username || username.length < 3 || username.length > 30 || !/^[a-z0-9_]+$/.test(username)) {
    return res.status(400).json({ available: false, error: 'invalid username' });
  }
  try {
    var result = await db.query(
      'SELECT 1 FROM users WHERE lower(username) = $1 AND tenant_id = $2 AND deleted_at IS NULL LIMIT 1',
      [username, req.tenantId]
    );
    return res.json({ available: result.rows.length === 0 });
  } catch (err) {
    return res.status(500).json({ available: false, error: 'server error' });
  }
});

// ─── AURA routes ──────────────────────────────────────────────────────────────

router.get('/aura/usage', requireAuth, function(req, res) {
  if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'forbidden' });
  }
  try {
    var streamId = String(req.query.streamId || '');
    if (!ROUTES_UUID_RE.test(streamId)) return res.status(400).json({ success: false, error: 'invalid streamId' });
    if (aura) {
      var usage = aura.getUsage(streamId);
      return res.json({
        callsThisHour: usage.callsThisHour || 0,
        limit: 60,
        streamId: streamId
      });
    }
    return res.json({ callsThisHour: 0, limit: 20, streamId: streamId });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.post('/aura/mode', requireAuth, function(req, res) {
  if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'forbidden' });
  }
  try {
    var VALID_MODES = ['hype', 'chill', 'professional', 'comedy'];
    var mode = VALID_MODES.includes(req.body.mode) ? req.body.mode : 'hype';
    if (aura) {
      aura.setMode(req.tenantId, mode);
    }
    return res.json({ mode: mode, success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.post('/aura/trigger', requireAuth, auraTriggerRateLimit, async function(req, res) {
  if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'forbidden' });
  }
  try {
    var type = req.body.type || '';
    var streamId = String(req.body.streamId || '');
    if (!ROUTES_UUID_RE.test(streamId)) return res.status(400).json({ success: false, error: 'invalid streamId' });
    if (req.user.role !== 'admin') {
      var _auraOwn = await db.query(
        'SELECT id FROM streams WHERE id = $1 AND creator_id = $2 AND tenant_id = $3',
        [streamId, req.user.id, req.tenantId]
      );
      if (!_auraOwn.rows[0]) return res.status(403).json({ success: false, error: 'forbidden' });
    }
    var mode = req.body.mode || 'hype';
    var data = req.body.data || {};

    if (!aura) {
      return res.json({ success: true, text: '[AURA offline -- set ANTHROPIC_API_KEY]', mode: 'hype' });
    }

    var triggerFn = null;

    var _vn  = String(data.viewerName  || 'Viewer').slice(0, 80);
    var _st  = String(data.streamTitle || 'SeeWhy LIVE').slice(0, 120);
    var _gn  = String(data.giftName   || 'Gift').slice(0, 60);
    var _nt  = String(data.note       || '').slice(0, 200);
    var _ac  = Math.min(Math.max(Math.floor(Number(data.amountCents)  || 0), 0), 5000000);
    var _pv  = Math.min(Math.max(Math.floor(Number(data.peakViewers)  || 0), 0), 1000000);
    var _tec = Math.min(Math.max(Math.floor(Number(data.totalEarningsCents) || 0), 0), 5000000);
    var _vc  = Math.min(Math.max(Math.floor(Number(data.viewerCount)  || 0), 0), 1000000);

    if (type === 'stream_start') {
      triggerFn = function(cb) {
        aura.triggerStreamStart(streamId, _st, _vc, cb);
      };
    } else if (type === 'tip_received') {
      triggerFn = function(cb) {
        aura.triggerTip(streamId, _vn, _ac || 500, _nt, cb);
      };
    } else if (type === 'gift_received') {
      triggerFn = function(cb) {
        aura.triggerGift(streamId, _vn, _gn, _ac || 100, cb);
      };
    } else if (type === 'new_viewer') {
      triggerFn = function(cb) {
        aura.triggerNewViewer(streamId, _vn, data.isReturning || false, cb);
      };
    } else if (type === 'stream_end') {
      triggerFn = function(cb) {
        aura.triggerStreamEnd(streamId, _pv, _tec, cb);
      };
    }

    if (!triggerFn) {
      return res.status(400).json({ success: false, error: 'Unknown trigger type: ' + type });
    }

    triggerFn(function(err, text) {
      res.json({ success: true, text: text || 'AURA response', mode: mode });
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ─── SEARCH routes ────────────────────────────────────────────────────────────

router.get('/search', async function(req, res) {
  try {
    var q = String(req.query.q || '').trim().slice(0, 200);
    var type = req.query.type || 'all';
    var limit = Math.min(parseInt(req.query.limit || '20', 10) || 20, 100);

    if (type === 'creators') {
      if (!db.isPgUp()) {
        var _crFallback = [];
        try {
          var _likeQ2 = '%' + q.replace(/%/g, '\\%').replace(/_/g, '\\_') + '%';
          _crFallback = getRoutesDb().prepare(
            'SELECT user_id AS id, username, display_name AS displayName FROM creator_index ' +
            'WHERE (username LIKE ? OR display_name LIKE ?) ORDER BY is_live DESC, follower_count DESC LIMIT ?'
          ).all(_likeQ2, _likeQ2, limit);
        } catch (_cre) {}
        return res.json({ results: _crFallback });
      }
      var rows = await db.pool.query(
        "SELECT id, display_name, account_type FROM users WHERE display_name ILIKE $1 AND tenant_id = $2 AND deleted_at IS NULL LIMIT 20",
        ['%' + q + '%', req.tenantId]
      );
      var results = rows.rows.map(function(u) {
        return { id: u.id, displayName: u.display_name || u.id.slice(0, 10), accountType: u.account_type || 'standard' };
      });
      return res.json({ results: results });
    }

    if (search) {
      var data = search.search(q, type, limit);
      return res.json({ results: data, total: data.length });
    }
    var _srRes = [];
    try {
      var _srDb = getRoutesDb();
      var _likeQ = '%' + q.replace(/%/g, '\\%').replace(/_/g, '\\_') + '%';
      if (type !== 'creators') {
        var _streams = _srDb.prepare(
          'SELECT stream_id, title, host_username, host_display_name, genre, status, viewer_count FROM stream_index ' +
          'WHERE (title LIKE ? OR host_username LIKE ? OR host_display_name LIKE ?) ORDER BY (CASE WHEN status=\'live\' THEN 1 ELSE 0 END) DESC, viewer_count DESC LIMIT ?'
        ).all(_likeQ, _likeQ, _likeQ, limit);
        _srRes = _srRes.concat(_streams);
      }
      if (type !== 'streams') {
        var _creators = _srDb.prepare(
          'SELECT user_id, username, display_name, bio, is_live, follower_count FROM creator_index ' +
          'WHERE (username LIKE ? OR display_name LIKE ?) ORDER BY is_live DESC, follower_count DESC LIMIT ?'
        ).all(_likeQ, _likeQ, limit);
        _srRes = _srRes.concat(_creators);
      }
    } catch (_se) {}
    return res.json({ results: _srRes, total: _srRes.length });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.get('/streams/count', function(req, res) {
  try {
    if (search && search.db) {
      try {
        var row = search.db.prepare("SELECT COUNT(*) as c FROM stream_index WHERE status='live'").get();
        return res.json({ liveCount: row.c || 0 });
      } catch (dbErr) {
        return res.json({ liveCount: 0 });
      }
    }
    return res.json({ liveCount: 0 });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Returns the caller's currently-live stream (if any) from the Postgres streams table.
// Used by many creator pages that previously called base44.entities.Room.filter({ host_id, status: 'live' }).
router.get('/streams/my-live', requireAuth, async function(req, res) {
  try {
    var rows = await db.query(
      'SELECT id, title, status, viewer_count, peak_viewers, is_live, started_at, category FROM streams WHERE creator_id = $1 AND tenant_id = $2 AND is_live = true ORDER BY started_at DESC LIMIT 1',
      [req.user.id, req.tenantId]
    );
    return res.json(rows.rows[0] || null);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/streams/live — all currently-live streams for the platform (discovery)
router.get('/streams/live', async function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    var rows = await db.query(
      'SELECT id, title, status, viewer_count, peak_viewers, is_live, started_at, category, creator_id, tenant_id FROM streams WHERE is_live = true ORDER BY viewer_count DESC LIMIT $1',
      [limit]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/streams/:id — fetch a single stream/room by id
router.get('/streams/:id', async function(req, res) {
  try {
    var id = String(req.params.id || '').trim().slice(0, 128);
    if (!id) return res.status(400).json({ error: 'id required' });
    var rows = await db.query(
      'SELECT id, title, status, viewer_count, peak_viewers, is_live, started_at, category, creator_id, tenant_id, host_id, is_exclusive, description, video_url, current_time, playback_state FROM streams WHERE id = $1 LIMIT 1',
      [id]
    );
    if (!rows.rows[0]) return res.status(404).json({ error: 'Stream not found' });
    return res.json(rows.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/streams/:id — host/owner may update title and video_url
router.patch('/streams/:id', requireAuth, streamWriteRateLimit, async function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var id = String(req.params.id || '').trim();
    if (!id || !ROUTES_UUID_RE.test(id)) return res.status(400).json({ error: 'invalid stream id' });
    var setClauses = [];
    var vals = [];
    var idx = 1;
    if (typeof req.body.title === 'string') { setClauses.push('title=$' + idx++); vals.push(req.body.title.slice(0, 120)); }
    if (typeof req.body.video_url === 'string') {
      var vu = req.body.video_url.slice(0, 2048);
      if (vu && !/^https?:\/\//i.test(vu)) return res.status(400).json({ error: 'video_url must begin with http(s)://' });
      setClauses.push('video_url=$' + idx++); vals.push(vu || null);
    }
    if (req.body.current_time !== undefined) {
      var ct = parseFloat(req.body.current_time);
      if (!isNaN(ct) && ct >= 0) { setClauses.push('current_time=$' + idx++); vals.push(ct); }
    }
    if (typeof req.body.playback_state === 'string') {
      var ps = req.body.playback_state === 'playing' ? 'playing' : 'paused';
      setClauses.push('playback_state=$' + idx++); vals.push(ps);
    }
    if (setClauses.length === 0) return res.status(400).json({ error: 'nothing to update' });
    vals.push(id); vals.push(req.user.id);
    var result = await db.query(
      'UPDATE streams SET ' + setClauses.join(', ') + ' WHERE id=$' + idx + ' AND creator_id=$' + (idx + 1) + ' RETURNING id, title, video_url, current_time, playback_state',
      vals
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'not found or forbidden' });
    return res.json({ ok: true, stream: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/streams/scheduled — upcoming scheduled streams from SQLite schedules table
router.get('/streams/scheduled', function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    var now = Date.now();
    var sdb = getRoutesDb();
    var rows = sdb.prepare(
      'SELECT id, title, category, desc, scheduled_at, creator_id FROM schedules WHERE scheduled_at > ? ORDER BY scheduled_at ASC LIMIT ?'
    ).all(now, limit);
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/users/creators — top creators by follower count
router.get('/users/creators', async function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    var rows = await db.query(
      'SELECT id, username, display_name, avatar_url, bio, follower_count FROM users WHERE account_type IN (\'host\', \'owner\') ORDER BY follower_count DESC NULLS LAST LIMIT $1',
      [limit]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/follows/my — IDs/details of creators the authenticated user follows
router.get('/follows/my', requireAuth, async function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 200, 500);
    var rows = await db.query(
      'SELECT f.following_id, u.username, u.display_name, u.avatar_url FROM follows f LEFT JOIN users u ON u.id = f.following_id WHERE f.follower_id = $1 ORDER BY f.created_at DESC LIMIT $2',
      [req.user.id, limit]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/follows/followers — users who follow the authenticated user
router.get('/follows/followers', requireAuth, async function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    var rows = await db.query(
      'SELECT f.follower_id, u.username, u.display_name, u.avatar_url FROM follows f LEFT JOIN users u ON u.id = f.follower_id WHERE f.following_id = $1 ORDER BY f.created_at DESC LIMIT $2',
      [req.user.id, limit]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── OVERLAY LAYOUTS (SQLite-backed) ─────────────────────────────────────────

function initOverlayTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS overlay_layouts (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT NOT NULL, elements TEXT DEFAULT \'[]\', is_active INTEGER DEFAULT 0, created_at INTEGER DEFAULT 0)').run();
}

router.get('/overlays', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initOverlayTable(sdb);
    var rows = sdb.prepare('SELECT id, creator_id, name, elements, is_active, created_at FROM overlay_layouts WHERE creator_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
    rows = rows.map(function(r) {
      var el; try { el = JSON.parse(r.elements); } catch (_) { el = []; }
      return Object.assign({}, r, { elements: el, is_active: !!r.is_active });
    });
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/overlays', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initOverlayTable(sdb);
    var id = req.body.id || require('crypto').randomUUID();
    var name = String(req.body.name || 'Untitled').slice(0, 80);
    var elements = JSON.stringify(Array.isArray(req.body.elements) ? req.body.elements : []);
    var now = Date.now();
    var existing = sdb.prepare('SELECT id FROM overlay_layouts WHERE id = ? AND creator_id = ?').get(id, req.user.id);
    if (existing) {
      sdb.prepare('UPDATE overlay_layouts SET name = ?, elements = ? WHERE id = ? AND creator_id = ?').run(name, elements, id, req.user.id);
    } else {
      sdb.prepare('INSERT INTO overlay_layouts (id, creator_id, name, elements, is_active, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(id, req.user.id, name, elements, now);
    }
    return res.json({ ok: true, id: id, name: name });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/overlays/:id/activate', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initOverlayTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    sdb.prepare('UPDATE overlay_layouts SET is_active = 0 WHERE creator_id = ?').run(req.user.id);
    sdb.prepare('UPDATE overlay_layouts SET is_active = 1 WHERE id = ? AND creator_id = ?').run(id, req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── SCENE TEMPLATES (SQLite-backed) ─────────────────────────────────────────

function initSceneTemplatesTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS scene_templates (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT \'\', base_layout TEXT DEFAULT \'single\', elements TEXT DEFAULT \'[]\', is_active INTEGER DEFAULT 0, created_at INTEGER DEFAULT 0)').run();
}

router.get('/scene-templates', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initSceneTemplatesTable(sdb);
    var rows = sdb.prepare('SELECT id, creator_id, name, description, base_layout, elements, is_active, created_at FROM scene_templates WHERE creator_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
    rows = rows.map(function(r) {
      var el; try { el = JSON.parse(r.elements); } catch (_) { el = []; }
      return Object.assign({}, r, { elements: el, is_active: !!r.is_active });
    });
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/scene-templates', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initSceneTemplatesTable(sdb);
    var id = require('crypto').randomUUID();
    var name = String(req.body.name || 'Untitled').slice(0, 80);
    var description = String(req.body.description || '').slice(0, 300);
    var baseLayout = String(req.body.base_layout || 'single').slice(0, 40);
    var elements = JSON.stringify(Array.isArray(req.body.elements) ? req.body.elements : []);
    sdb.prepare('INSERT INTO scene_templates (id, creator_id, name, description, base_layout, elements, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)').run(id, req.user.id, name, description, baseLayout, elements, Date.now());
    return res.json({ ok: true, id: id, name: name });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/scene-templates/:id', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initSceneTemplatesTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    var existing = sdb.prepare('SELECT id FROM scene_templates WHERE id = ? AND creator_id = ?').get(id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    var updates = [];
    var args = [];
    if (typeof req.body.name === 'string') { updates.push('name = ?'); args.push(req.body.name.slice(0, 80)); }
    if (typeof req.body.description === 'string') { updates.push('description = ?'); args.push(req.body.description.slice(0, 300)); }
    if (Array.isArray(req.body.elements)) { updates.push('elements = ?'); args.push(JSON.stringify(req.body.elements)); }
    if (!updates.length) return res.status(400).json({ error: 'nothing to update' });
    args.push(id); args.push(req.user.id);
    var stmt = sdb.prepare('UPDATE scene_templates SET ' + updates.join(', ') + ' WHERE id = ? AND creator_id = ?');
    stmt.run.apply(stmt, args);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/scene-templates/:id', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initSceneTemplatesTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    sdb.prepare('DELETE FROM scene_templates WHERE id = ? AND creator_id = ?').run(id, req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── ADMIN USER MANAGEMENT ────────────────────────────────────────────────────

router.get('/admin/users', requireAuth, async function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    var offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    var rows = await db.query(
      'SELECT id, username, display_name, email, account_type AS role, created_at, is_banned FROM users WHERE tenant_id = $3 ORDER BY created_at DESC LIMIT $1 OFFSET $2',
      [limit, offset, req.tenantId]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/admin/users/:id/role', requireAuth, async function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  var VALID_ROLES = ['host', 'cohost', 'guest', 'viewer', 'admin', 'owner', 'standard'];
  var role = String(req.body.role || '');
  if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: 'invalid role' });
  var targetId = String(req.params.id || '');
  if (targetId === req.user.id) return res.status(400).json({ error: 'you cannot change your own role' });
  try {
    // Same tenant only: an admin of one dashboard can't touch another's users.
    var result = await db.query(
      'UPDATE users SET account_type = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, username, account_type AS role',
      [role, targetId, req.tenantId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'user not found' });
    logger.info('[admin] role change', { actor: req.user.id, target: targetId, role: role, tenant: req.tenantId });
    return res.json({ ok: true, user: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── ANALYTICS routes ─────────────────────────────────────────────────────────

router.get('/creator/analytics', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    var _rawPeriod = req.query.period || 'month';
    var VALID_PERIODS = ['today', 'week', 'month'];
    if (!VALID_PERIODS.includes(_rawPeriod)) {
      return res.status(400).json({ error: 'period must be one of: today, week, month' });
    }
    var period = _rawPeriod;
    if (analytics) {
      var result = analytics.getCreatorAnalytics(creatorId, period, req.tenantId || null);
      return res.json(result);
    }
    var _fallback = {
      totalEarningsCents: 0,
      creatorCents: 0,
      platformCents: 0,
      byType: { tip: 0, subscription: 0, paywall: 0, gift: 0 },
      recentEarnings: [],
      topSupporters: [],
      streamCount: 0,
      avgViewersPerStream: 0,
      peakViewers: 0
    };
    try {
      var _sdb = getRoutesDb();
      var _now = Date.now();
      var _periodMs = period === 'today' ? 86400000 : period === 'week' ? 604800000 : 2592000000;
      var _since = _now - _periodMs;
      var _totRow = _sdb.prepare(
        'SELECT SUM(amount_cents) AS total, SUM(creator_cents) AS creator, SUM(platform_cents) AS platform ' +
        'FROM creator_earnings WHERE creator_id = ? AND created_at >= ?'
      ).get(creatorId, _since);
      if (_totRow) {
        _fallback.totalEarningsCents = Math.floor(_totRow.total || 0);
        _fallback.creatorCents = Math.floor(_totRow.creator || 0);
        _fallback.platformCents = Math.floor(_totRow.platform || 0);
      }
      var _typeRows = _sdb.prepare(
        'SELECT payment_type, SUM(creator_cents) AS total FROM creator_earnings ' +
        'WHERE creator_id = ? AND created_at >= ? GROUP BY payment_type'
      ).all(creatorId, _since);
      for (var _ti = 0; _ti < _typeRows.length; _ti++) {
        var _tr = _typeRows[_ti];
        if (_fallback.byType.hasOwnProperty(_tr.payment_type)) {
          _fallback.byType[_tr.payment_type] = Math.floor(_tr.total || 0);
        }
      }
      _fallback.recentEarnings = _sdb.prepare(
        'SELECT * FROM creator_earnings WHERE creator_id = ? ORDER BY created_at DESC LIMIT 20'
      ).all(creatorId);
      _fallback.topSupporters = _sdb.prepare(
        'SELECT username AS name, SUM(creator_cents) AS totalCents, COUNT(*) AS tipCount ' +
        'FROM super_chats WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) ' +
        'GROUP BY username ORDER BY totalCents DESC LIMIT 10'
      ).all(creatorId);
      var _streamRows = _sdb.prepare(
        'SELECT stream_id, MAX(viewer_count) AS peak, AVG(viewer_count) AS avg_viewers ' +
        'FROM stream_analytics WHERE host_id = ? AND recorded_at >= ? GROUP BY stream_id'
      ).all(creatorId, _since);
      _fallback.streamCount = _streamRows.length;
      var _peakV = 0;
      var _avgSum = 0;
      for (var _si = 0; _si < _streamRows.length; _si++) {
        _avgSum += _streamRows[_si].avg_viewers || 0;
        if ((_streamRows[_si].peak || 0) > _peakV) _peakV = _streamRows[_si].peak;
      }
      _fallback.peakViewers = _peakV;
      _fallback.avgViewersPerStream = _streamRows.length > 0 ? Math.floor(_avgSum / _streamRows.length) : 0;
    } catch (_e2) {}
    return res.json(_fallback);
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.get('/admin/metrics', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    if (analytics) {
      var metrics = analytics.getPlatformMetrics();
      return res.json(metrics);
    }
    return res.json({
      totalRevenueCents: 0,
      totalCreators: 0,
      totalStreams: 0,
      platformCutCents: 0
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ─── MODERATION routes ────────────────────────────────────────────────────────

router.get('/moderation/word-filters', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    if (moderation) {
      return res.json({ filters: moderation.getWordFilters(creatorId) });
    }
    var _wf = [];
    try { _wf = getRoutesDb().prepare('SELECT id, word FROM word_filters WHERE creator_id = ?').all(creatorId); } catch (_e) {}
    return res.json({ filters: _wf });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/moderation/word-filters', requireAuth, moderationRateLimit, function(req, res) {
  try {
    var word = String(req.body.word || '').slice(0, 200);
    var creatorId = req.user.id;
    if (!word) {
      return res.status(400).json({ error: 'word is required' });
    }
    if (moderation) {
      var filter = moderation.addWordFilter(creatorId, word);
      return res.json({ filter: filter, success: true });
    }
    return res.status(503).json({ error: 'moderation module unavailable' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/moderation/word-filters/:id', requireAuth, moderationRateLimit, function(req, res) {
  try {
    var creatorId = req.user.id;
    if (moderation) {
      moderation.removeWordFilterById(creatorId, String(req.params.id || '').slice(0, 200));
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/moderation/subscriber-only', requireAuth, moderationRateLimit, function(req, res) {
  if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    var roomId = String(req.body.roomId || '');
    if (!ROUTES_UUID_RE.test(roomId)) return res.status(400).json({ error: 'invalid roomId' });
    var creatorId = req.user.id;
    var enabled = req.body.enabled || false;
    if (moderation) {
      moderation.setSubscriberOnly(roomId, creatorId, enabled);
    }
    return res.json({ success: true, enabled: enabled });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Every signed-in creator keeps their own ban list (creator_id is the caller),
// which join-room checks for the rooms they host. Most creators have the
// 'standard' account role: only viewer-only and co-stream guest accounts are refused.
router.post('/moderation/ban', requireAuth, moderationRateLimit, function(req, res) {
  if (!req.user || req.user.role === 'viewer' || req.user.role === 'guest') return res.status(403).json({ error: 'forbidden' });
  try {
    var creatorId = req.user.id;
    var bannedUserId = String(req.body.bannedUserId || '');
    if (!ROUTES_UUID_RE.test(bannedUserId)) return res.status(400).json({ error: 'invalid bannedUserId' });
    if (bannedUserId === String(creatorId)) return res.status(400).json({ error: 'You cannot ban yourself' });
    var bannedUsername = String(req.body.bannedUsername || '').slice(0, 80);
    var reason = String(req.body.reason || '').slice(0, 200);
    if (moderation) {
      var ban = moderation.banUser(creatorId, bannedUserId, bannedUsername, reason);
      return res.json({ success: true, ban: ban });
    }
    return res.status(503).json({ error: 'moderation module unavailable' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/moderation/ban/:userId', requireAuth, moderationRateLimit, function(req, res) {
  if (!req.user || req.user.role === 'viewer' || req.user.role === 'guest') return res.status(403).json({ error: 'forbidden' });
  if (!ROUTES_UUID_RE.test(req.params.userId)) return res.status(400).json({ error: 'invalid userId' });
  try {
    var creatorId = req.user.id;
    if (moderation) {
      moderation.unbanUser(creatorId, req.params.userId);
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/moderation/bans', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    if (moderation) {
      return res.json({ bans: moderation.getBannedUsers(creatorId) });
    }
    var _bans = [];
    try { _bans = getRoutesDb().prepare('SELECT banned_user_id AS userId, banned_username AS username, reason, created_at AS createdAt FROM creator_bans WHERE creator_id = ? ORDER BY created_at DESC').all(creatorId); } catch (_e) {}
    return res.json({ bans: _bans });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/moderation/shadow-ban', requireAuth, moderationRateLimit, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    var userId = String(req.body.userId || '');
    if (!ROUTES_UUID_RE.test(userId)) return res.status(400).json({ error: 'invalid userId' });
    var reason = String(req.body.reason || '').slice(0, 200);
    var bannedBy = req.user.id;
    if (moderation) {
      moderation.shadowBanUser(userId, req.tenantId, reason, bannedBy);
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── STRIPE / PAYMENT routes ──────────────────────────────────────────────────

router.get('/creator/onboard/status', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    var availableCents = 0;
    try {
      var sdb = getRoutesDb();
      var balRow = sdb.prepare(
        'SELECT ' +
        '  COALESCE(SUM(CASE WHEN payment_type != ? THEN creator_cents ELSE 0 END), 0) - ' +
        '  COALESCE(SUM(CASE WHEN payment_type = ? THEN amount_cents ELSE 0 END), 0) AS avail ' +
        'FROM creator_earnings WHERE creator_id = ?'
      ).get('payout', 'payout', creatorId);
      if (balRow && typeof balRow.avail === 'number') {
        availableCents = Math.max(0, Math.floor(balRow.avail));
      }
    } catch (_e) {}
    return res.json({
      connected: !!(process.env.STRIPE_SECRET_KEY),
      accountId: null,
      availableCents: availableCents
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/creator/streams/recent', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    var limit = Math.min(parseInt(req.query.limit, 10) || 10, 50);
    var rows = getRoutesDb().prepare(
      'SELECT stream_id,' +
      '  MIN(recorded_at) AS started_at,' +
      '  MAX(recorded_at) AS ended_at,' +
      '  MAX(viewer_count) AS peak_viewers,' +
      '  SUM(earnings_cents) AS total_cents,' +
      '  COUNT(*) AS event_count' +
      ' FROM stream_analytics' +
      ' WHERE host_id = ?' +
      ' GROUP BY stream_id' +
      ' ORDER BY started_at DESC' +
      ' LIMIT ?'
    ).all(creatorId, limit);
    return res.json({ streams: rows || [] });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/creator/onboard/link', requireAuth, function(req, res) {
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var email = req.query.email ? String(req.query.email).slice(0, 254) : '';
  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'valid email query param is required' });
  }
  try {
    if (stripe) {
      stripe.createConnectAccount(email)
        .then(function(result) {
          res.json({ url: result.onboardingUrl });
        })
        .catch(function(err) {
          res.json({ url: 'https://stripe.com/connect' });
        });
      return;
    }
    return res.json({ url: 'https://stripe.com/connect' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/payments/tip', requireAuth, tipRateLimit, function(req, res) {
  try {
    var streamId = String(req.body.streamId || '');
    if (!ROUTES_UUID_RE.test(streamId)) return res.status(400).json({ success: false, error: 'invalid streamId' });
    var creatorId = String(req.body.creatorId || '');
    if (!ROUTES_UUID_RE.test(creatorId)) return res.status(400).json({ success: false, error: 'invalid creatorId' });
    var amountCents = req.body.amountCents || 0;
    var note = String(req.body.note || '').slice(0, 200);
    var fromUserId = req.user.id;
    var _tipSaRow;
    try {
      _tipSaRow = getRoutesDb().prepare('SELECT stripe_account_id FROM user_profiles WHERE user_id = ?').get(creatorId);
    } catch (_tipDbErr) {
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
    var creatorStripeAccountId = (_tipSaRow && _tipSaRow.stripe_account_id && /^acct_[A-Za-z0-9]{8,32}$/.test(_tipSaRow.stripe_account_id)) ? _tipSaRow.stripe_account_id : '';
    if (!creatorStripeAccountId) {
      return res.status(400).json({ success: false, error: 'Creator has not set up payments' });
    }

    if (!amountCents || Math.floor(amountCents) < 50) {
      return res.status(400).json({ success: false, error: 'Minimum tip amount is 50 cents' });
    }

    var amtCents = Math.floor(amountCents);
    if (!Number.isFinite(amtCents) || amtCents > 50000) {
      return res.status(400).json({ success: false, error: 'Tip amount exceeds maximum of $500.00' });
    }
    var creatorCents = Math.floor(amtCents * CREATOR_SPLIT);
    var platformCents = amtCents - creatorCents;

    if (stripe) {
      stripe.createGiftCharge(fromUserId, streamId, amtCents, creatorStripeAccountId)
        .then(function(result) {
          if (analytics && stripe.registerPaymentCallback) {
            stripe.registerPaymentCallback(result.paymentIntentId, function() {
              try { analytics.recordEarning(creatorId, streamId, 'tip', amtCents, note); } catch (e) { /* ignore */ }
            });
          }
          res.json({
            success: true,
            clientSecret: result.clientSecret || null,
            amountCents: amtCents,
            creatorCents: creatorCents,
            platformCents: platformCents
          });
        })
        .catch(function(err) {
          res.status(500).json({ success: false, error: 'Payment processing failed' });
        });
      return;
    }

    return res.status(503).json({ success: false, error: 'Payment processing unavailable' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/payments/payout', requireAuth, payoutRateLimit, function(req, res) {
  try {
    var creatorId = req.user.id;
    var amountCents = req.body.amountCents || 0;

    var flooredCents = Math.floor(amountCents);
    if (!Number.isFinite(flooredCents) || flooredCents < 1000) {
      return res.status(400).json({ success: false, error: 'Minimum payout is $10.00' });
    }
    if (flooredCents > 5000000) {
      return res.status(400).json({ success: false, error: 'Payout amount exceeds maximum' });
    }
    return res.json({
      success: true,
      amountCents: flooredCents,
      message: 'Payout of $' + (flooredCents / 100).toFixed(2) + ' initiated'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Creator subscription checkout — viewer subscribes to a creator's tier.
// Active subscription is only granted after Stripe confirms via webhook (checkout.session.completed).
// A same-site path to return to after checkout, or '/'.
function _subReturnPath(p) {
  var v = String(p || '');
  if (v.length > 200 || !/^\/[A-Za-z0-9\-._~\/?=&%]*$/.test(v) || v.indexOf('//') === 0) return '/';
  return v;
}

router.post('/payments/subscribe', requireAuth, subscribePayRateLimit, async function(req, res) {
  try {
    var stripe = require('./stripe');
    var subscriberId = req.user.id;
    var creatorId = String(req.body.creatorId || '');
    // From inside a live room: subscribe to whoever hosts it.
    var subRoomId = '';
    if (!creatorId && req.body.roomId && req.app.locals.liveRoomHost) {
      subRoomId = String(req.body.roomId).slice(0, 64);
      creatorId = String(req.app.locals.liveRoomHost(subRoomId) || '');
      if (!creatorId) return res.status(404).json({ error: 'This room has no host to subscribe to right now.' });
    }
    if (!ROUTES_UUID_RE.test(creatorId)) return res.status(400).json({ error: 'invalid creatorId' });
    if (creatorId === subscriberId) return res.status(400).json({ error: 'You cannot subscribe to yourself' });

    // The price always comes from the server, never from the request body:
    // either the creator's own saved tier (tierId) or the platform default tier.
    var tier, tierId = null, tierName, amountCents;
    var reqTierId = String(req.body.tierId || '');
    if (reqTierId) {
      if (!ROUTES_UUID_RE.test(reqTierId)) return res.status(400).json({ error: 'invalid tierId' });
      var tierRows = await db.query(
        'SELECT id, name, price FROM subscription_tiers WHERE id=$1 AND creator_id=$2 AND tenant_id=$3',
        [reqTierId, creatorId, req.tenantId]
      );
      var row = tierRows.rows[0];
      if (!row) return res.status(404).json({ error: 'tier not found' });
      tierId = row.id;
      tierName = String(row.name || 'Subscription');
      amountCents = Math.round(Number(row.price) * 100);
      // Subscriptions store one of three badge levels; a creator's own tier
      // gets the level whose default price it reaches.
      tier = amountCents >= 2499 ? 'ride_or_die' : amountCents >= 999 ? 'supporter' : 'fan';
    } else {
      var def = _DEFAULT_SUBSCRIBER_TIERS.find(function(t) { return t.tier === String(req.body.tier || 'fan'); });
      if (!def) return res.status(400).json({ error: 'tier must be fan, supporter, or ride_or_die' });
      tier = def.tier;
      tierName = def.name;
      amountCents = def.amountCents;
    }

    if (!Number.isFinite(amountCents) || amountCents < 100 || amountCents > 50000) {
      return res.status(400).json({ error: 'This tier\'s price is not between $1 and $500' });
    }

    // 90% of every invoice goes to the creator's connected Stripe account.
    var _subSaRow = null;
    try { _subSaRow = getRoutesDb().prepare('SELECT stripe_account_id FROM user_profiles WHERE user_id = ?').get(creatorId); } catch (_e) {}
    var creatorAcct = (_subSaRow && /^acct_[A-Za-z0-9]{8,32}$/.test(_subSaRow.stripe_account_id || '')) ? _subSaRow.stripe_account_id : '';
    if (!creatorAcct) return res.status(409).json({ error: 'This creator has not connected Stripe yet, so subscriptions are not open.' });
    var terms = stripe.creatorSubscriptionTerms(creatorAcct, subscriberId, amountCents);

    var origin = process.env.FRONTEND_ORIGIN || 'https://seewhylive.online';
    var stripeClient = stripe.getStripe();
    // Come back to the page the checkout started from (same site only).
    var back = _subReturnPath(req.body.returnPath);
    var sep = back.indexOf('?') >= 0 ? '&' : '?';

    var session = await stripeClient.checkout.sessions.create({
      mode: 'subscription',
      subscription_data: {
        application_fee_percent: terms.application_fee_percent,
        transfer_data: terms.transfer_data,
        metadata: Object.assign({ type: 'creator_subscription', subscriberId: subscriberId, creatorId: creatorId }, terms.metadata),
      },
      line_items: [{
        price_data: {
          currency: 'usd',
          unit_amount: amountCents,
          recurring: { interval: 'month' },
          product_data: { name: tierName + ' Subscription' },
        },
        quantity: 1,
      }],
      metadata: {
        type: 'creator_subscription',
        subscriberId: subscriberId,
        creatorId: creatorId,
        tier: tier,
        tierId: tierId || '',
        amountCents: String(amountCents),
        roomId: subRoomId,
      },
      success_url: origin + back + sep + 'sub=success&tier=' + encodeURIComponent(tier),
      cancel_url:  origin + back + sep + 'sub=cancel',
    });

    return res.json({ url: session.url });
  } catch (err) {
    return res.status(500).json({ error: 'Checkout session creation failed: ' + err.message });
  }
});

// Platform plan upgrade checkout — creator upgrades their own account tier.
var PLAN_PRICE_IDS = {
  creator: process.env.STRIPE_PRICE_PLAN_CREATOR,
  pro:     process.env.STRIPE_PRICE_PLAN_PRO,
  studio:  process.env.STRIPE_PRICE_PLAN_STUDIO,
};

router.post('/payments/subscription-checkout', requireAuth, subscribePayRateLimit, async function(req, res) {
  try {
    var stripe = require('./stripe');
    var userId = req.user.id;
    var VALID_PLANS = ['creator', 'pro', 'studio'];
    var plan = VALID_PLANS.includes(String(req.body.tier || '')) ? String(req.body.tier) : null;
    if (!plan) return res.status(400).json({ error: 'tier must be creator, pro, or studio' });

    var priceId = PLAN_PRICE_IDS[plan];
    if (!priceId) return res.status(503).json({ error: 'Subscription plans not yet configured — contact support.' });

    var origin = process.env.FRONTEND_ORIGIN || 'https://seewhylive.online';
    var stripeClient = stripe.getStripe();

    var session = await stripeClient.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: {
        type: 'platform_plan',
        userId: userId,
        tier: plan,
      },
      success_url: origin + '/?plan=success&tier=' + encodeURIComponent(plan),
      cancel_url:  origin + '/?plan=cancel',
    });

    return res.json({ url: session.url });
  } catch (err) {
    return res.status(500).json({ error: 'Checkout session creation failed: ' + err.message });
  }
});

// ─── USER routes ──────────────────────────────────────────────────────────────

var _DEFAULT_SUBSCRIBER_TIERS = [
  { name: 'Fan',         tier: 'fan',         amountCents: 499,  perks: ['Subscriber-only streams', 'Fan badge in chat'] },
  { name: 'Supporter',   tier: 'supporter',   amountCents: 999,  perks: ['All Fan perks', 'Supporter badge', 'Exclusive clips'] },
  { name: 'Ride or Die', tier: 'ride_or_die', amountCents: 2499, perks: ['All Supporter perks', 'Ride or Die badge', 'DM access', 'Monthly shoutout'] },
];

router.get('/users/:username', async function(req, res) {
  try {
    var username = String(req.params.username || '').slice(0, 80);

    // Look up user in Postgres
    var pgUser = null;
    try {
      var pgRes = await db.query(
        'SELECT id, display_name FROM users WHERE lower(username) = lower($1) AND tenant_id = $2 AND deleted_at IS NULL LIMIT 1',
        [username, req.tenantId]
      );
      pgUser = pgRes.rows[0] || null;
    } catch (_pgErr) {}

    // Read extended profile from SQLite (display_name, bio, avatar_emoji may be overridden here)
    var sdb = getRoutesDb();
    var sqliteProfile = null;
    if (pgUser) {
      try {
        sqliteProfile = sdb.prepare(
          'SELECT display_name, bio, avatar_emoji, tier FROM user_profiles WHERE user_id = ?'
        ).get(pgUser.id);
      } catch (_sErr) {}
    }

    var userId = pgUser ? pgUser.id : '';
    var recentStreams = [];
    var followerCount = 0;
    var isLive = false;
    try {
      var _streamsRes = await db.query(
        'SELECT id, title, peak_viewers, ended_at, is_live FROM streams WHERE creator_username = $1 AND tenant_id = $2 ORDER BY created_at DESC LIMIT 10',
        [username, req.tenantId]
      );
      var _allStreams = _streamsRes.rows || [];
      isLive = _allStreams.some(function(r) { return r.is_live; });
      recentStreams = _allStreams.filter(function(r) { return !r.is_live; }).slice(0, 5).map(function(r) {
        return { id: r.id, title: r.title, viewerPeak: r.peak_viewers || 0, endedAt: r.ended_at };
      });
    } catch (_dbErr) {}
    if (pgUser) {
      try {
        var _fcRes = await db.query('SELECT follower_count FROM users WHERE id = $1', [pgUser.id]);
        followerCount = (_fcRes.rows[0] && _fcRes.rows[0].follower_count) || 0;
      } catch (_fcErr) {}
    }

    return res.json({
      id:              userId,
      username:        username,
      displayName:     (sqliteProfile && sqliteProfile.display_name) || (pgUser && pgUser.display_name) || username,
      bio:             (sqliteProfile && sqliteProfile.bio)          || 'SeeWhy LIVE creator',
      avatarEmoji:     (sqliteProfile && sqliteProfile.avatar_emoji) || '🎙',
      tier:            (sqliteProfile && sqliteProfile.tier)         || 'free',
      followerCount:   followerCount,
      isLive:          isLive,
      recentStreams:   recentStreams,
      subscriberTiers: _DEFAULT_SUBSCRIBER_TIERS,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users/me/earnings', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    var sdb = getRoutesDb();
    // creator_earnings has no status column: "pending" is Stripe's word for
    // money not yet available, and lives in /creator/dashboard (payouts).
    var row = sdb.prepare(
      'SELECT ' +
      '  COALESCE(SUM(CASE WHEN payment_type != ? THEN creator_cents ELSE 0 END), 0) AS earned,' +
      '  COALESCE(SUM(CASE WHEN payment_type = ? THEN amount_cents ELSE 0 END), 0) AS paid_out ' +
      'FROM creator_earnings WHERE creator_id = ?'
    ).get('payout', 'payout', creatorId);
    var earned = Math.floor((row && row.earned) || 0);
    var paidOut = Math.floor((row && row.paid_out) || 0);
    return res.json({
      availableCents: Math.max(0, earned - paidOut),
      totalEarnedCents: earned,
      pendingCents: 0
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// The creator dashboard: earnings per stream / type / day, and Stripe payouts.
router.get('/creator/dashboard', requireAuth, async function(req, res) {
  var creatorId = req.user.id;
  var cd = require('./lib/creatorDashboard');
  var out;
  try {
    out = cd.earnings(getRoutesDb(), creatorId, { days: req.query.days, month: req.query.month, tz: req.query.tz });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
  var acct = null;
  try { var r = getRoutesDb().prepare('SELECT stripe_account_id FROM user_profiles WHERE user_id = ?').get(creatorId); acct = r && r.stripe_account_id; } catch (e) {}
  var client = null;
  try { client = stripe && process.env.STRIPE_SECRET_KEY ? stripe.getStripe() : null; } catch (e) { client = null; }
  out.payouts = await cd.payouts(client, acct);
  res.set('Cache-Control', 'no-store');
  res.json(out);
});

// ─── account soft-delete ────────────────────────────────────────────────────
router.delete('/users/me', requireAuth, async function(req, res) {
  var userId   = req.user.id;
  var tenantId = req.user.tenantId;
  if (!userId || userId === 'anon') return res.status(401).json({ error: 'Not authenticated' });
  try {
    await db.query(
      'UPDATE users SET deleted_at = NOW() WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL',
      [userId, tenantId]
    );
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// ─── NOTIFICATION routes ──────────────────────────────────────────────────────

router.post('/push/subscribe', requireAuth, pushSubscribeRateLimit, function(req, res) {
  try {
    var userId = req.user.id;
    var raw = req.body.subscription || {};
    var endpoint = String(raw.endpoint || '');
    // Endpoint must be a valid https:// URL — any other scheme (http, data, javascript)
    // would cause the server to make outbound requests to an attacker-controlled host (SSRF)
    // when push notifications are dispatched.
    if (!endpoint || !/^https:\/\//.test(endpoint) || endpoint.length > 2048) {
      return res.status(400).json({ success: false, error: 'invalid push subscription endpoint' });
    }
    // Hostname guard: push notifications are dispatched as server-initiated HTTPS requests;
    // a private-IP endpoint would let any authenticated user trigger SSRF on every go-live event.
    var _PUSH_PRIV = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
    var _pushParsed;
    try { _pushParsed = new URL(endpoint); } catch (_) {
      return res.status(400).json({ success: false, error: 'invalid push subscription endpoint' });
    }
    if (!_pushParsed.hostname || _PUSH_PRIV.test(_pushParsed.hostname)) {
      return res.status(400).json({ success: false, error: 'invalid push subscription endpoint' });
    }
    var subscription = { endpoint: endpoint, keys: raw.keys || {} };
    if (!_pushSubscriptions[userId] && Object.keys(_pushSubscriptions).length >= 50000) {
      return res.status(503).json({ success: false, error: 'Server at capacity' });
    }
    _pushSubscriptions[userId] = subscription;
    if (notifications) {
      try {
        notifications.subscribeToNotifications(userId, subscription);
      } catch (e) { /* ignore notifications error */ }
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Return VAPID public key so the browser can subscribe
router.get('/push/key', function(req, res) {
  var key = process.env.VAPID_PUBLIC_KEY || '';
  if (!key) return res.status(503).json({ error: 'Push notifications not configured' });
  return res.json({ publicKey: key });
});

// Remove a push subscription
router.delete('/push/subscription', requireAuth, function(req, res) {
  var userId = req.user.id;
  delete _pushSubscriptions[userId];
  if (notifications) {
    try {
      var db2 = require('better-sqlite3')(process.env.DB_PATH || '/opt/seewhy/data/seewhy.db');
      db2.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(String(userId));
      db2.close();
    } catch (_) {}
  }
  return res.json({ success: true });
});

// ─── METRICS / LEADERBOARD routes ────────────────────────────────────────────

router.get('/metrics', requireAuth, function(req, res) {
  try {
    var roomId = req.query.roomId || req.user.id;
    if (roomId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (!ROUTES_UUID_RE.test(roomId)) {
      return res.status(400).json({ error: 'invalid roomId' });
    }
    if (analytics) {
      var result = analytics.getCreatorAnalytics(roomId, 'month', req.tenantId || null);
      return res.json({
        roomId: roomId,
        viewerCount: 0,
        totalEarningsCents: result.totalEarningsCents || 0,
        creatorCents: result.creatorCents || 0,
        platformCents: result.platformCents || 0,
        topSupporters: result.topSupporters || [],
        recentEarnings: result.recentEarnings || []
      });
    }
    var _mFallback = {
      roomId: roomId,
      viewerCount: 0,
      totalEarningsCents: 0,
      creatorCents: 0,
      platformCents: 0,
      topSupporters: [],
      recentEarnings: []
    };
    try {
      var _sdb2 = getRoutesDb();
      var _mTotRow = _sdb2.prepare(
        'SELECT SUM(amount_cents) AS total, SUM(creator_cents) AS creator, SUM(platform_cents) AS platform ' +
        'FROM creator_earnings WHERE creator_id = ?'
      ).get(roomId);
      if (_mTotRow) {
        _mFallback.totalEarningsCents = Math.floor(_mTotRow.total || 0);
        _mFallback.creatorCents = Math.floor(_mTotRow.creator || 0);
        _mFallback.platformCents = Math.floor(_mTotRow.platform || 0);
      }
      _mFallback.recentEarnings = _sdb2.prepare(
        'SELECT * FROM creator_earnings WHERE creator_id = ? ORDER BY created_at DESC LIMIT 20'
      ).all(roomId);
      _mFallback.topSupporters = _sdb2.prepare(
        'SELECT username AS name, SUM(creator_cents) AS totalCents, COUNT(*) AS tipCount ' +
        'FROM super_chats WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) ' +
        'GROUP BY username ORDER BY totalCents DESC LIMIT 10'
      ).all(roomId);
    } catch (_e3) {}
    return res.json(_mFallback);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/leaderboard', function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
    if (analytics && analytics.getTopCreators) {
      var top = analytics.getTopCreators(limit);
      return res.json({ leaderboard: top, updatedAt: Date.now() });
    }
    var _lbRows = [];
    try {
      _lbRows = getRoutesDb().prepare(
        'SELECT creator_id, SUM(creator_cents) AS total_cents, COUNT(*) AS txn_count ' +
        'FROM creator_earnings GROUP BY creator_id ORDER BY total_cents DESC LIMIT ?'
      ).all(limit).map(function(r) {
        return { creatorId: r.creator_id, totalCents: Math.floor(r.total_cents || 0), txnCount: r.txn_count || 0 };
      });
    } catch (_le) {}
    return res.json({ leaderboard: _lbRows, updatedAt: Date.now() });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── CHAT top-chatters route ─────────────────────────────────────────────────

router.get('/creator/top-chatters', requireAuth, function(req, res) {
  try {
    var creatorId = req.user.id;
    var roomId = req.query.roomId || null;
    var limit = Math.min(parseInt(req.query.limit || '10', 10), 50);
    var chatters = [];
    try {
      var _ctDb = getRoutesDb();
      if (roomId) {
        chatters = _ctDb.prepare(
          'SELECT username, COUNT(*) AS messageCount FROM chat_history WHERE room_id = ? GROUP BY username ORDER BY messageCount DESC LIMIT ?'
        ).all(roomId, limit);
      } else {
        chatters = _ctDb.prepare(
          'SELECT username, COUNT(*) AS messageCount FROM chat_history WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) GROUP BY username ORDER BY messageCount DESC LIMIT ?'
        ).all(creatorId, limit);
      }
    } catch (_ce) {}
    return res.json({ chatters: chatters });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── PPV routes ───────────────────────────────────────────────────────────────

var _ppvTokens = {};

// Evict expired PPV tokens every 30 minutes
setInterval(function() {
  var now = Date.now();
  Object.keys(_ppvTokens).forEach(function(k) {
    if (_ppvTokens[k] && now > _ppvTokens[k].expiresAt) delete _ppvTokens[k];
  });
}, 30 * 60 * 1000);

router.post('/ppv/create', requireAuth, ppvCreateRateLimit, async function(req, res) {
  try {
    var streamId = String(req.body.streamId || '');
    if (!streamId || !ROUTES_UUID_RE.test(streamId)) {
      return res.status(400).json({ success: false, error: 'valid streamId is required' });
    }
    var priceCents = Math.floor(req.body.priceCents || 499);
    if (!Number.isFinite(priceCents) || priceCents < 100 || priceCents > 50000) {
      return res.status(400).json({ success: false, error: 'priceCents must be between 100 and 50000' });
    }
    // Verify the caller owns this stream
    var ownerResp = await fetch(SUPA_URL + '/rest/v1/streams?id=eq.' + encodeURIComponent(streamId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId || '') + '&select=host_user_id&limit=1', {
      headers: { 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY }
    });
    if (!ownerResp.ok) {
      var _ppvOwnerErr = await ownerResp.json().catch(function() { return {}; });
      return res.status(502).json({ success: false, error: 'upstream error' });
    }
    var ownerData = await ownerResp.json();
    if (!Array.isArray(ownerData) || !ownerData[0] || ownerData[0].host_user_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'forbidden' });
    }
    if (Object.keys(_ppvTokens).length >= 1000) {
      return res.status(429).json({ success: false, error: 'Too many active PPV tokens — try again later' });
    }
    var token = require('crypto').randomBytes(16).toString('hex');
    var expiresAt = Date.now() + (24 * 60 * 60 * 1000);
    _ppvTokens[token] = { streamId: streamId, priceCents: priceCents, expiresAt: expiresAt };
    return res.json({ token: token, priceCents: priceCents, expiresAt: expiresAt });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/ppv/verify', requireAuth, moderationRateLimit, function(req, res) {
  try {
    var token = String(req.body.token || '');
    if (!token || !/^[0-9a-f]{32}$/i.test(token)) {
      return res.status(400).json({ valid: false, error: 'invalid token format' });
    }
    var streamId = String(req.body.streamId || '');
    if (!streamId || !ROUTES_UUID_RE.test(streamId)) {
      return res.status(400).json({ valid: false, error: 'invalid streamId' });
    }
    var entry = _ppvTokens[token];
    if (!entry) {
      return res.json({ valid: false, error: 'Invalid or expired PPV token' });
    }
    if (Date.now() > entry.expiresAt) {
      delete _ppvTokens[token];
      return res.json({ valid: false, error: 'PPV token expired' });
    }
    if (!streamId || entry.streamId !== streamId) {
      return res.json({ valid: false, error: 'Token not valid for this stream' });
    }
    delete _ppvTokens[token];
    return res.json({ valid: true, streamId: entry.streamId, priceCents: entry.priceCents });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── N8N / AUTOMATION routes ──────────────────────────────────────────────────

router.post('/n8n/test', requireAuth, webhookTestRateLimit, async function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ success: false, error: 'forbidden' });
  try {
    var webhookUrl  = req.body.webhookUrl || '';
    var workflowId  = req.body.workflowId || '';
    var _rawPayload = req.body.payload || { test: true, source: 'seewhy-live', event: req.body.event || 'test', ts: req.body.ts || Date.now() };
    var _payloadStr = JSON.stringify(_rawPayload);
    if (_payloadStr.length > 10240) {
      return res.status(400).json({ success: false, error: 'payload exceeds 10 KB limit' });
    }
    var payload = JSON.parse(_payloadStr);
    if (!webhookUrl) {
      if (workflowId) {
        return res.json({ success: true, simulated: true, workflowId: workflowId, message: 'Simulated test — configure a real webhookUrl to test live delivery.' });
      }
      return res.status(400).json({ error: 'webhookUrl is required' });
    }
    var https = require('https');
    var url = require('url');
    var dns = require('dns');
    var parsed = url.parse(webhookUrl);
    var isHttps = parsed.protocol === 'https:';
    if (!isHttps) {
      return res.status(400).json({ success: false, error: 'webhookUrl must use https://' });
    }
    var PRIVATE_HOST = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
    if (!parsed.hostname || PRIVATE_HOST.test(parsed.hostname)) {
      return res.status(400).json({ success: false, error: 'webhookUrl hostname not allowed' });
    }
    // DNS rebinding guard: resolve hostname and verify the IP is not private
    var lookupResult;
    try {
      lookupResult = await dns.promises.lookup(parsed.hostname);
    } catch (dnsErr) {
      return res.status(400).json({ success: false, error: 'DNS lookup failed' });
    }
    if (PRIVATE_HOST.test(lookupResult.address)) {
      return res.status(400).json({ success: false, error: 'webhookUrl resolves to disallowed IP' });
    }
    var bodyStr = JSON.stringify(payload);
    var options = {
      hostname: lookupResult.address,  // use resolved IP to prevent TOCTOU re-resolution
      servername: parsed.hostname,     // preserve SNI for TLS certificate validation
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) }
    };
    var reqLib = https;
    var outReq = reqLib.request(options, function(outRes) {
      outRes.resume(); // drain response body to free the TCP connection
      if (!res.headersSent) return res.json({ success: true, statusCode: outRes.statusCode, webhookUrl: webhookUrl });
    });
    outReq.setTimeout(10000, function() { outReq.destroy(); });
    outReq.on('error', function(e) {
      if (!res.headersSent) return res.status(502).json({ error: 'Webhook request failed' });
    });
    outReq.write(bodyStr);
    outReq.end();
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});


// ── STREAM SYNC → Supabase ────────────────────────────────────
var SUPA_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
var SUPA_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

router.post('/stream-sync', requireAuth, streamWriteRateLimit, async function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'forbidden' });
    }
    var b = req.body;
    var creatorId = req.user.id;
    var STREAM_STATUSES = ['live', 'offline'];
    var safeStatus = STREAM_STATUSES.includes(b.status) ? b.status : 'live';
    var safeTitle = String(b.title || '').slice(0, 120);
    var safeCategory = String(b.category || 'live').slice(0, 40);
    var safeViewerCount = Math.max(0, Math.min(Math.floor(Number(b.viewer_count) || 0), 1000000));
    // PATCH any existing live row for this creator first — prevents duplicate rows on reconnect
    var patchPayload = { title: safeTitle, viewer_count: safeViewerCount, category: safeCategory };
    var patchResp = await fetch(SUPA_URL + '/rest/v1/streams?creator_id=eq.' + encodeURIComponent(creatorId) + '&status=eq.live', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY, 'Prefer': 'return=representation' },
      body: JSON.stringify(patchPayload)
    });
    if (patchResp.ok) {
      var patchData = await patchResp.json().catch(function() { return []; });
      if (Array.isArray(patchData) && patchData.length > 0) {
        return res.json({ ok: true, stream: patchData });
      }
    }
    // No existing live row — insert a new one
    var payload = { title: safeTitle, status: safeStatus, viewer_count: safeViewerCount, started_at: new Date().toISOString(), category: safeCategory, is_live: true, host_user_id: creatorId, creator_id: creatorId, tenant_id: req.tenantId || null };
    var resp = await fetch(SUPA_URL + '/rest/v1/streams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY, 'Prefer': 'return=representation' },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) {
      var errBody = await resp.json().catch(function() { return {}; });
      return res.status(502).json({ ok: false, error: 'upstream error' });
    }
    var data = await resp.json();
    res.json({ ok: true, stream: data });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});

router.post('/stream-end', requireAuth, streamWriteRateLimit, async function(req, res) {
  try {
    var stream_id = String(req.body.stream_id || '');
    if (!stream_id || !ROUTES_UUID_RE.test(stream_id)) {
      return res.status(400).json({ ok: false, error: 'Invalid stream_id' });
    }
    var ownerResp = await fetch(SUPA_URL + '/rest/v1/streams?id=eq.' + encodeURIComponent(stream_id) + '&select=host_user_id&limit=1', {
      headers: { 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY }
    });
    if (!ownerResp.ok) {
      var _ownerErr = await ownerResp.json().catch(function() { return {}; });
      return res.status(502).json({ ok: false, error: 'upstream error' });
    }
    var ownerData = await ownerResp.json();
    if (!Array.isArray(ownerData) || !ownerData[0] || ownerData[0].host_user_id !== req.user.id) {
      return res.status(403).json({ ok: false, error: 'forbidden' });
    }
    var endResp = await fetch(SUPA_URL + '/rest/v1/streams?id=eq.' + encodeURIComponent(stream_id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY },
      body: JSON.stringify({ status: 'ended', ended_at: new Date().toISOString() })
    });
    if (!endResp.ok) {
      var _endErr = await endResp.json().catch(function() { return {}; });
      return res.status(502).json({ ok: false, error: 'upstream error' });
    }
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});


// ── VAULT PRO KEY ENDPOINTS ───────────────────────────────────
// /vault/save-key  — client posts plaintext key once; server encrypts and stores
// /vault/key-exists — client can check presence without getting the raw key
// /vault/delete-key — remove stored key when destination is deleted

router.post('/vault/save-key', requireAuth, vaultWriteRateLimit, function(req, res) {
  if (!vault) return res.status(501).json({ ok: false, error: 'Vault not available on this server' });
  try {
    var destId   = String(req.body.dest_id  || '').slice(0, 200);
    var plainKey = String(req.body.plain_key || '').slice(0, 2000);
    if (!destId || !plainKey) {
      return res.status(400).json({ ok: false, error: 'dest_id, plain_key are required' });
    }
    vault.saveKey(req.user.id, destId, plainKey);
    res.json({ ok: true, stored: true });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});

router.get('/vault/key-exists', requireAuth, function(req, res) {
  if (!vault) return res.json({ ok: true, exists: false });
  try {
    var exists = vault.hasKey(req.user.id, req.query.dest_id || '');
    res.json({ ok: true, exists: exists });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});

router.post('/vault/delete-key', requireAuth, function(req, res) {
  if (!vault) return res.json({ ok: true });
  try {
    vault.deleteKey(req.user.id, req.body.dest_id || '');
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});

router.get('/vault/key-meta', requireAuth, function(req, res) {
  if (!vault) return res.json({ ok: true, keys: [] });
  try {
    var meta = vault.listGuestKeyMeta(req.user.id);
    res.json({ ok: true, keys: meta });
  } catch(e) { res.status(500).json({ ok: false, error: 'Internal server error' }); }
});

// Dedicated health check — tests whether VAULT_SECRET is configured and
// encryption is operational without reading or writing any real key data.
router.get('/vault/health', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'forbidden' });
  if (!vault) {
    return res.status(503).json({ ok: false, ready: false, reason: 'vault module not loaded' });
  }
  var secret = process.env.VAULT_SECRET || '';
  if (!secret || secret.length !== 64) {
    return res.status(503).json({ ok: false, ready: false, reason: 'VAULT_SECRET not configured (need 64-char hex)' });
  }
  try {
    // Round-trip a test value to confirm encrypt/decrypt works
    var testCipher = vault.encrypt('__vault_health_check__');
    var testPlain  = vault.decrypt(testCipher);
    if (testPlain !== '__vault_health_check__') throw new Error('round-trip mismatch');
    res.json({ ok: true, ready: true, reason: 'AES-256-GCM operational' });
  } catch(e) {
    res.status(503).json({ ok: false, ready: false, reason: 'vault health check failed' });
  }
});

// ── RTMP FANOUT ENGINE ────────────────────────────────────────
// Each guest gets their own isolated FFmpeg process (failure isolation).
// Keys are resolved from Vault Pro; plaintext keys in body are only a fallback.
// Transmuxing only: -c copy (no re-encoding), <2s startup latency.

var spawn = require('./lib/childReaper').spawn; // tracked: never outlives the server
var redactKeys = require('./lib/redactKeys');

// Map of streamId → { process, restarts, destCount, startedAt }
var activeFanouts = Object.create(null); // null prototype prevents __proto__ pollution
var FANOUT_KEY_BLOCKLIST = new Set(['__proto__', 'constructor', 'prototype']);
var MAX_RESTARTS = 3;
var RESTART_DELAY_MS = 5000;

function buildFfmpegArgs(ingestUrl, resolvedDests) {
  var args = ['-re', '-i', ingestUrl, '-loglevel', 'warning'];
  resolvedDests.forEach(function(d) {
    // transmux only — no re-encoding; separate url and key with / if needed
    var url = d.url.replace(/\/$/, '');
    var dest = url + '/' + d.key;
    args.push('-c', 'copy', '-f', 'flv', dest);
  });
  return args;
}

function spawnFanout(streamId, ingestUrl, resolvedDests, restartCount) {
  restartCount = restartCount || 0;
  var args = buildFfmpegArgs(ingestUrl, resolvedDests);
  var ffmpeg = spawn('ffmpeg', args, { detached: false });
  var entry = activeFanouts[streamId] || {};
  entry.process = ffmpeg;
  entry.restarts = restartCount;
  entry.destCount = resolvedDests.length;
  entry.startedAt = Date.now();
  activeFanouts[streamId] = entry;

  // FFmpeg errors name the output URL, key included: redact before logging.
  var keys = resolvedDests.map(function(d) { return d.key; });
  ffmpeg.stderr.pipe(redactKeys.stream(keys)).on('data', function(data) {
    // Only log errors, not progress
    var msg = data.toString();
    if (msg.includes('Error') || msg.includes('error')) {
      logger.error('[fanout] ffmpeg stderr', { streamId: streamId, msg: msg.trim().substring(0, 120) });
    }
  });

  ffmpeg.on('exit', function(code, signal) {
    logger.info('[fanout:' + streamId + '] exited code=' + code + ' signal=' + signal + ' restarts=' + restartCount);
    if (activeFanouts[streamId] && activeFanouts[streamId].process === ffmpeg) {
      // Auto-restart on unexpected exit (not manual kill)
      if (signal !== 'SIGTERM' && restartCount < MAX_RESTARTS) {
        logger.info('[fanout:' + streamId + '] restarting in ' + RESTART_DELAY_MS + 'ms (attempt ' + (restartCount + 1) + '/' + MAX_RESTARTS + ')');
        setTimeout(function() {
          if (activeFanouts[streamId]) {
            spawnFanout(streamId, ingestUrl, resolvedDests, restartCount + 1);
          }
        }, RESTART_DELAY_MS);
      } else {
        delete activeFanouts[streamId];
      }
    }
  });

  return ffmpeg;
}

// MediaMTX HTTP auth (authMethod: http). 2xx = allow, anything else = deny.
// The callback secret comes as ?secret= on authHTTPAddress (MediaMTX can't
// send headers) or as X-Rtmp-Secret. Decision logic: lib/ingestAuth.js.
router.post('/rtmp/authorize', async function(req, res) {
  if (!ingestAuth.callbackSecretOk(req, process.env.RTMP_CALLBACK_SECRET, process.env.NODE_ENV === 'production')) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try {
    var _creatorId = null;
    var verdict = await ingestAuth.decide(req.body, async function(streamId) {
      var result = await db.query('SELECT stream_key, creator_id FROM streams WHERE id = $1', [streamId]);
      if (result.rowCount) _creatorId = result.rows[0].creator_id || null;
      return result.rowCount ? result.rows[0].stream_key : null;
    }, {
      isGated: req.app.locals.isRoomGated,
      readTokenOk: function(id, t) { return !!(req.app.locals.embedTokenOk && req.app.locals.embedTokenOk(id, t)); },
      personalKeyOwner: function(id, key) {
        var pi = req.app.locals.personalIngest;
        return pi ? pi.publishOwner(id, key) : null;
      }
    });
    if (verdict.reason === 'personal-key') _creatorId = verdict.ownerId;
    if (!verdict.allow) {
      logger.warn('[rtmp/authorize] denied', { reason: verdict.reason, streamId: verdict.streamId, action: req.body && req.body.action, protocol: req.body && req.body.protocol });
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    }
    // Publishing with a stream key is hosting: the key's owner must be 21+.
    var _ages = req.app.locals.ageAssurance;
    var _keyed = verdict.reason === 'key-ok' || verdict.reason === 'personal-key';
    if (_keyed && _ages && !_ages.status(_creatorId).canBroadcast) {
      logger.warn('[rtmp/authorize] denied: host age check', { streamId: verdict.streamId });
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    }
    if (_keyed) logger.info('[rtmp/authorize] publish allowed', { streamId: verdict.streamId, via: verdict.reason });
    return res.status(200).json({ ok: true });
  } catch (e) {
    logger.error('[rtmp/authorize] error', { err: e.message });
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
});

// POST /api/ingest-credentials/test — "Test my key". Body { stream_key }:
// what the creator pastes into OBS ("<room>?key=<secret>"). Answers whether
// the ingest server would accept it (the creator's personal key on a room
// they host, or a room's own key) and whether the RTMP port answers.
// The key is never echoed back or logged.
var keyCheck = require('./lib/keyCheck');
var keyTestAllowed = keyCheck.createLimiter(3000);
router.post('/ingest-credentials/test', requireAuth, async function(req, res) {
  res.set('Cache-Control', 'no-store');
  var userId = req.user && (req.user.userId || req.user.id);
  var pi = req.app.locals.personalIngest;
  if (!userId || !pi) return res.status(401).json({ ok: false, error: 'not signed in' });
  if (!keyTestAllowed(String(userId))) return res.status(429).json({ ok: false, error: 'Give it a few seconds before testing again.' });
  var creds = pi.credentials(userId);
  var input = (req.body && typeof req.body.stream_key === 'string' && req.body.stream_key.trim())
    ? req.body.stream_key
    : pi.info(creds).obs_stream_key;
  var verdict = await keyCheck.verifyKey(input, userId, {
    creds: creds,
    hostOf: pi.roomHost,
    streamRow: async function(id) {
      if (!ROUTES_UUID_RE.test(id)) return null;
      var r = await db.query('SELECT creator_id, stream_key FROM streams WHERE id = $1 AND tenant_id = $2', [id, req.tenantId]);
      return r.rows[0] || null;
    }
  });
  var probe = await keyCheck.probeTcp(process.env.RTMP_PROBE_HOST || '127.0.0.1', process.env.RTMP_PORT || 1935, 1500);
  return res.json({
    ok: true,
    key_ok: verdict.key_ok,
    kind: verdict.kind,
    reason: verdict.reason,
    message: keyCheck.MESSAGES[verdict.reason],
    server_up: probe.reachable,
    server_ms: probe.ms,
    tested_at: Date.now()
  });
});

router.get('/streams/:id/ingest', requireAuth, async function(req, res) {
  if (!ROUTES_UUID_RE.test(req.params.id)) return res.status(400).json({ ok: false, error: 'invalid stream id' });
  try {
    var result = await db.query('SELECT id, creator_id, stream_key FROM streams WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]);
    if (result.rowCount === 0) {
      // A live room with no stream record: the host's personal key works here.
      var pi = req.app.locals.personalIngest;
      var rid = req.params.id.toLowerCase();
      if (!pi || pi.roomHost(rid) !== req.user.id) return res.status(404).json({ ok: false, error: 'not found' });
      var p = pi.info(pi.credentials(req.user.id), rid);
      return res.status(200).json({ ok: true, stream_id: rid, personal: true, obs_server: p.obs_server, obs_stream_key: p.obs_stream_key, ingest_url: p.ingest_url, stream_key: p.key });
    }
    var row = result.rows[0];
    if (row.creator_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'forbidden' });
    }
    var info = ingestAuth.ingestInfo(row.id, row.stream_key, process.env.RTMP_PUBLIC_HOST || req.hostname, process.env.RTMP_PUBLIC_PORT);
    return res.status(200).json(Object.assign({ ok: true, stream_id: row.id }, info));
  } catch (e) {
    logger.error('[streams/ingest] error', { err: e.message });
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

router.post('/streams/:id/rotate-key', requireAuth, async function(req, res) {
  if (!ROUTES_UUID_RE.test(req.params.id)) return res.status(400).json({ ok: false, error: 'invalid stream id' });
  try {
    var check = await db.query('SELECT creator_id FROM streams WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]);
    if (!check.rows[0]) {
      // A room published with the host's personal key: rotate that key.
      var pi2 = req.app.locals.personalIngest;
      var rid2 = req.params.id.toLowerCase();
      if (!pi2 || typeof req.app.locals.rotatePersonalIngest !== 'function' || pi2.roomHost(rid2) !== req.user.id) {
        return res.status(404).json({ ok: false, error: 'not found' });
      }
      var rot = await req.app.locals.rotatePersonalIngest(req.user.id, [rid2]);
      var p2 = pi2.info(rot.row, rid2);
      return res.status(200).json({ ok: true, stream_id: rid2, personal: true, encoder_disconnected: rot.disconnected, obs_server: p2.obs_server, obs_stream_key: p2.obs_stream_key, ingest_url: p2.ingest_url, stream_key: p2.key });
    }
    if (check.rows[0].creator_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'forbidden' });
    }
    var newKey = crypto.randomBytes(16).toString('hex');
    await db.query('UPDATE streams SET stream_key = $2 WHERE id = $1', [req.params.id, newKey]);
    // A rotated key may be a leaked one: drop any encoder still publishing
    // with the old key now, rather than whenever it next reconnects.
    var kick = await mtxKick.kickPublisher(req.params.id.toLowerCase());
    if (kick.kicked) logger.info('[streams/rotate-key] disconnected publisher', { streamId: req.params.id.toLowerCase() });
    else if (kick.reason !== 'not-publishing' && kick.reason !== 'local-publisher') logger.warn('[streams/rotate-key] could not check publisher', { streamId: req.params.id.toLowerCase(), reason: kick.reason });
    var info = ingestAuth.ingestInfo(req.params.id.toLowerCase(), newKey, process.env.RTMP_PUBLIC_HOST || req.hostname, process.env.RTMP_PUBLIC_PORT);
    return res.status(200).json(Object.assign({ ok: true, stream_id: req.params.id.toLowerCase(), encoder_disconnected: kick.kicked }, info));
  } catch (e) {
    logger.error('[streams/rotate-key] error', { err: e.message });
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

// MediaMTX runOnReady hook: an authorised publisher is now live on live/<id>.
// The SFU go-live bridge publishes with ?src=sfu; its room state is owned by
// the socket layer, so it is ignored here.
router.post('/rtmp/auth', async function(req, res) {
  if (!ingestAuth.callbackSecretOk(req, process.env.RTMP_CALLBACK_SECRET, process.env.NODE_ENV === 'production')) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try {
    var parsed = ingestAuth.parseRequest(req.body);
    if (!parsed.streamId) return res.status(200).json({ ok: true, note: 'path not a stream, ignored' });
    if (ingestAuth.isSfuQuery(req.body && req.body.query)) return res.status(200).json({ ok: true, note: 'sfu bridge, ignored' });
    var result = await db.query(
      "UPDATE streams SET is_live = true, status = 'live', started_at = now() WHERE id = $1 RETURNING id",
      [parsed.streamId]
    );
    var _pi = req.app.locals.personalIngest;
    if (result.rowCount === 0 && !(_pi && _pi.roomHost(parsed.streamId))) {
      logger.warn('[rtmp/auth] unknown stream_id', { streamId: parsed.streamId });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    logger.error('[rtmp/auth] error', { err: e.message });
    return res.status(200).json({ ok: true });
  }
});

// MediaMTX runOnNotReady hook: the external encoder disconnected.
router.post('/rtmp/done', async function(req, res) {
  if (!ingestAuth.callbackSecretOk(req, process.env.RTMP_CALLBACK_SECRET, process.env.NODE_ENV === 'production')) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try {
    var parsed = ingestAuth.parseRequest(req.body);
    if (!parsed.streamId) return res.status(200).json({ ok: true });
    // A bridge restart must not end a live mediasoup room for its viewers.
    if (ingestAuth.isSfuQuery(req.body && req.body.query)) return res.status(200).json({ ok: true, note: 'sfu bridge, ignored' });
    var streamId = parsed.streamId;
    var upd = await db.query(
      "UPDATE streams SET is_live = false, status = 'ended', ended_at = now() WHERE id = $1 AND is_live = true RETURNING id",
      [streamId]
    );
    if (upd.rowCount === 0) return res.status(200).json({ ok: true, note: 'not an active ingest stream' });
    // Notify connected clients that the RTMP feed dropped
    var ioInst = req.app.get('io');
    if (ioInst) {
      ioInst.to(streamId).emit('broadcast-ended', { roomId: streamId, ts: Math.floor(Date.now() / 1000), reason: 'rtmp_done' });
    }
    // Remove stale HLS segments — execFile avoids any shell interpretation of streamId
    require('child_process').execFile('rm', ['-rf', '/var/www/html/hls/' + streamId, '/var/www/html/hls/live/' + streamId],
      function(err) { if (err) logger.warn('[rtmp/done] HLS cleanup failed', { err: err.message }); }
    );
    return res.status(200).json({ ok: true });
  } catch (e) {
    logger.error('[rtmp/done] error', { err: e.message });
    return res.status(200).json({ ok: true });
  }
});

router.post('/fanout-start', requireAuth, fanoutStartRateLimit, async function(req, res) {
  // Multistreaming your own room is part of hosting: anyone allowed to
  // broadcast (21+, the same check as going live) may, within their plan's
  // destination cap. Ownership of the room is checked below.
  var _isStaff = req.user.role === 'admin' || req.user.role === 'owner';
  if (!_isStaff) {
    if (!req.user.id || String(req.user.id).startsWith('anon')) {
      return res.status(401).json({ ok: false, error: 'sign in to multistream' });
    }
    var _fanAges = req.app.locals && req.app.locals.ageAssurance;
    if (!_fanAges || !_fanAges.status(req.user.id).canBroadcast) {
      return res.status(403).json({ ok: false, error: 'you need to be verified as 21+ to stream to other platforms', ageRequired: 21 });
    }
  }
  try {
    var b = req.body;
    var streamId = b.stream_id || 'default';
    if (!/^[\w.\-]{1,128}$/.test(streamId) || FANOUT_KEY_BLOCKLIST.has(streamId)) {
      return res.status(400).json({ ok: false, error: 'invalid stream_id' });
    }
    var guestId  = req.user.id;
    var rtmpHost  = process.env.RTMP_INGEST_HOST || 'localhost';
    var rtmpPort  = process.env.RTMP_INGEST_PORT || '1935';
    var rawPathSeg = b.room_id || b.stream_key || '';
    if (!b.ingest_url) {
      if (!/^[\w.\-]{1,128}$/.test(rawPathSeg)) {
        return res.status(400).json({ ok: false, error: 'room_id is required' });
      }
      // Only your own feed: a room you host (claimed on first use, as on
      // join-room) or your own ingest key. Otherwise anyone could restream
      // another creator's room from the local ingest, no token needed.
      var _locals = req.app.locals || {};
      var _isAdmin = req.user.role === 'admin';
      var _owns = b.room_id
        ? (typeof _locals.claimRoomHost === 'function' && _locals.claimRoomHost(String(b.room_id), req.user.id))
        : (typeof _locals.ingestKeyOwner === 'function' && _locals.ingestKeyOwner(b.stream_key) === req.user.id);
      if (!_owns && !_isAdmin) {
        return res.status(403).json({ ok: false, error: 'You can only multistream your own stream' });
      }
    }
    var ingestUrl = b.ingest_url || ('rtmp://' + rtmpHost + ':' + rtmpPort + '/live/' + rawPathSeg);
    if (b.ingest_url) {
      var parsedIngest;
      try { parsedIngest = new URL(b.ingest_url); } catch (_) { return res.status(400).json({ ok: false, error: 'ingest_url is not a valid URL' }); }
      if (!/^rtmps?:$/i.test(parsedIngest.protocol)) {
        return res.status(400).json({ ok: false, error: 'ingest_url must use rtmp:// or rtmps://' });
      }
      var PRIV = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
      if (!parsedIngest.hostname || PRIV.test(parsedIngest.hostname)) {
        return res.status(400).json({ ok: false, error: 'ingest_url hostname not allowed' });
      }
      // Our own ingest goes through room_id (ownership-checked), never ingest_url.
      var _ownHosts = [rtmpHost, 'seewhylive.online'].concat(String(process.env.RTMP_PUBLIC_HOSTS || '').split(',')).filter(Boolean)
        .map(function(h) { return String(h).toLowerCase(); });
      var _ih = parsedIngest.hostname.toLowerCase();
      if (_ownHosts.some(function(h) { return _ih === h || _ih.endsWith('.' + h); })) {
        return res.status(400).json({ ok: false, error: 'use room_id for SeeWhy streams' });
      }
      // Resolve hostname to guard against DNS rebinding (FFmpeg re-resolves on connect)
      var _dnsLookup;
      try { _dnsLookup = await require('dns').promises.lookup(parsedIngest.hostname); } catch(_) { return res.status(400).json({ ok: false, error: 'ingest_url hostname DNS resolution failed' }); }
      if (PRIV.test(_dnsLookup.address)) {
        return res.status(400).json({ ok: false, error: 'ingest_url hostname resolves to disallowed address' });
      }
    }
    var destinations = b.destinations || [];
    if (destinations.length > 10) {
      return res.status(400).json({ ok: false, error: 'maximum 10 destinations per fanout' });
    }
    // Plan cap on multistream destinations (Infinity unless PLAN_ENFORCEMENT=on).
    var _billing = req.app && req.app.locals && req.app.locals.billing;
    var _destCap = _billing ? _billing.limit(req.user.id, 'destinations') : Infinity;
    if (_billing && _billing.note) _billing.note(req.user.id, 'destinations', destinations.length);
    if (destinations.length > _destCap) {
      return res.status(402).json({ ok: false, error: 'Your plan streams to ' + _destCap + ' destination' + (_destCap === 1 ? '' : 's') + ' at once. Upgrade for more.', upgrade: true });
    }

    // Per-user fanout cap checked BEFORE claiming the stream-ID entry.
    // Checking after the claim leaves orphaned entries that permanently block the user
    // from starting any new fanout (concurrent requests each claim a slot then all fail).
    var userFanoutCount = Object.keys(activeFanouts).filter(function(id) {
      return activeFanouts[id] && activeFanouts[id].ownerId === req.user.id;
    }).length;
    if (userFanoutCount >= 5) {
      return res.status(429).json({ ok: false, error: 'Maximum 5 active fanout streams per user' });
    }

    // Ownership check and atomic reservation (JS event loop: no await here, so race-free)
    if (activeFanouts[streamId]) {
      if (activeFanouts[streamId].ownerId && activeFanouts[streamId].ownerId !== req.user.id && req.user.role !== 'admin') {
        return res.status(403).json({ ok: false, error: 'forbidden' });
      }
      if (activeFanouts[streamId].process) {
        activeFanouts[streamId].process.kill('SIGTERM');
        delete activeFanouts[streamId];
      }
    }
    // Claim this stream_id before async dest-resolution to prevent first-come-first-served bypass
    if (!activeFanouts[streamId]) {
      activeFanouts[streamId] = { ownerId: req.user.id };
    }

    // Resolve stream keys: the caller's saved destination (Multistream page)
    // first — its stored URL and on/off switch win over the request — then
    // Vault Pro, then a key in the body.
    var resolvedDests = [];
    for (var i = 0; i < destinations.length; i++) {
      var d = destinations[i];
      var saved = null;
      if (d && d.dest_id) {
        try { saved = await destinationKeys.resolve(db, req.user.id, d.dest_id); } catch (_) { saved = null; }
      }
      if (saved) {
        if (!saved.enabled) continue;
        d = { url: saved.url, enabled: true, key: saved.key, label: d.label || saved.label, dest_id: null };
      }
      if (!d.url || !d.enabled) continue;
      var resolvedKey = d.key || '';
      if (vault && d.dest_id && guestId) {
        try {
          var vaultKey = vault.getDecryptedKey(guestId, d.dest_id);
          if (vaultKey) resolvedKey = vaultKey;
        } catch (_) { /* key not in vault, use body key */ }
      }
      if (!resolvedKey) continue;
      // Validate destination URL to prevent SSRF via FFmpeg output targets
      var destParsed;
      try { destParsed = new URL(d.url); } catch (_) { continue; }
      if (!/^rtmps?:$/i.test(destParsed.protocol)) continue;
      var PRIV2 = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
      if (!destParsed.hostname || PRIV2.test(destParsed.hostname)) continue;
      try {
        var _destDns = await require('dns').promises.lookup(destParsed.hostname);
        if (PRIV2.test(_destDns.address)) continue;
      } catch(_) { continue; }
      resolvedDests.push({ url: d.url, key: resolvedKey, label: d.label || d.platform || 'custom' });
    }

    if (resolvedDests.length === 0) {
      // Clean up the claim slot so the user's cap count is not inflated
      if (activeFanouts[streamId] && !activeFanouts[streamId].process) delete activeFanouts[streamId];
      return res.json({ ok: false, error: 'none of your switched-on destinations has a stream key saved (add one on the Multistream page)' });
    }

    spawnFanout(streamId, ingestUrl, resolvedDests, 0);
    activeFanouts[streamId] = activeFanouts[streamId] || { ownerId: req.user.id };
    activeFanouts[streamId].destinations = resolvedDests.map(function(d) { return d.label || d.url || ''; });
    logger.info('[fanout:' + streamId + '] started → ' + resolvedDests.length + ' destinations (guest=' + guestId + ')');
    res.json({ ok: true, stream_id: streamId, destinations: resolvedDests.length });
  } catch(e) {
    if (activeFanouts[streamId] && !activeFanouts[streamId].process) delete activeFanouts[streamId];
    res.status(500).json({ ok: false, error: 'Internal server error' });
  }
});

router.post('/fanout-stop', requireAuth, function(req, res) {
  var streamId = req.body.stream_id || 'default';
  if (!/^[\w.\-]{1,128}$/.test(streamId) || FANOUT_KEY_BLOCKLIST.has(streamId)) {
    return res.status(400).json({ ok: false, error: 'invalid stream_id' });
  }
  var entry = activeFanouts[streamId];
  if (!entry) return res.json({ ok: false, error: 'No active fanout for ' + streamId });
  if (entry.ownerId && entry.ownerId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  if (entry.process) {
    entry.process.kill('SIGTERM');
    delete activeFanouts[streamId];
    res.json({ ok: true, stopped: streamId });
  } else {
    res.json({ ok: false, error: 'No active fanout for ' + streamId });
  }
});

// Kill every active FFmpeg fanout process — admin/cleanup endpoint.
router.post('/fanout-stop-all', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  var ids = Object.keys(activeFanouts);
  var killed = 0;
  ids.forEach(function(id) {
    var entry = activeFanouts[id];
    if (entry && entry.process) {
      entry.process.kill('SIGTERM');
      killed++;
    }
    delete activeFanouts[id];
  });
  logger.info('[fanout] stop-all: killed ' + killed + ' processes');
  res.json({ ok: true, killed: killed, stream_ids: ids });
});

// Returns active fanout sessions visible to the caller (own sessions, or all for admin).
router.get('/fanout-active', requireAuth, function(req, res) {
  var isAdmin = req.user.role === 'admin';
  var result = [];
  Object.keys(activeFanouts).forEach(function(sid) {
    var entry = activeFanouts[sid];
    if (!entry) return;
    if (!isAdmin && entry.ownerId !== req.user.id) return;
    result.push({
      stream_id: sid,
      dest_count: entry.destCount || (entry.destinations ? entry.destinations.length : 0),
      destinations: entry.destinations || [],
      restarts: entry.restarts || 0,
      started_at: entry.startedAt || null,
      running: !!(entry.process && !entry.process.killed),
    });
  });
  return res.json({ ok: true, fanouts: result });
});

router.get('/fanout-status', requireAuth, function(req, res) {
  var isAdmin = req.user.role === 'admin';
  var streamId = req.query.stream_id;
  if (streamId) {
    var entry = activeFanouts[streamId];
    if (entry) {
      if (!isAdmin && entry.ownerId !== req.user.id) {
        return res.status(403).json({ ok: false, error: 'forbidden' });
      }
      res.json({ ok: true, active: true, stream_id: streamId, destinations: entry.destCount, restarts: entry.restarts, uptime_ms: Date.now() - entry.startedAt });
    } else {
      res.json({ ok: true, active: false, stream_id: streamId });
    }
  } else {
    if (!isAdmin) return res.status(403).json({ ok: false, error: 'admin only' });
    var active = Object.keys(activeFanouts).map(function(id) {
      var e = activeFanouts[id];
      return { stream_id: id, destinations: e.destCount, restarts: e.restarts, uptime_ms: Date.now() - e.startedAt };
    });
    res.json({ ok: true, active_streams: active, count: active.length });
  }
});

// ── Media upload ──────────────────────────────────────────────────────────────
var MEDIA_ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/avi', 'video/x-matroska', 'image/jpeg', 'image/png', 'image/gif', 'image/webp'];
var MEDIA_ALLOWED_EXTS  = ['.mp4', '.webm', '.mov', '.avi', '.mkv', '.jpg', '.jpeg', '.png', '.gif', '.webp'];

var mediaUploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Upload limit reached — maximum 20 uploads per hour.' },
});

var mediaUpload = multer({
  storage: multer.diskStorage({ destination: os.tmpdir() }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: function(req, file, cb) {
    var ext = require('path').extname(file.originalname).toLowerCase();
    if (MEDIA_ALLOWED_TYPES.indexOf(file.mimetype) !== -1 || MEDIA_ALLOWED_EXTS.indexOf(ext) !== -1) {
      return cb(null, true);
    }
    return cb(new Error('Unsupported file type'));
  },
});

function sbStorageUpload(bucketPath, filePath, fileSize, contentType, cb) {
  var key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  var supaUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (!key || !supaUrl) return cb(new Error('storage not configured'));
  var urlParsed;
  try { urlParsed = require('url').parse(supaUrl); } catch(e) { return cb(e); }
  var opts = {
    hostname: urlParsed.hostname,
    path:     '/storage/v1/object/' + bucketPath,
    method:   'POST',
    headers: {
      'Authorization': 'Bearer ' + key,
      'Content-Type': contentType,
      'Content-Length': fileSize,
      'x-upsert': 'true',
    },
  };
  var req = https.request(opts, function(res) {
    var chunks = [];
    res.on('data', function(c) { chunks.push(c); });
    res.on('end', function() {
      var raw = Buffer.concat(chunks).toString();
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch(e) { parsed = raw; }
      cb(null, res.statusCode, parsed);
    });
  });
  req.on('error', function(e) { cb(e); });
  fs.createReadStream(filePath).pipe(req);
}

router.post('/media/upload', requireAuth, mediaUploadRateLimit, mediaUpload.single('file'), function(req, res) {
  if (!req.file) return res.status(400).json({ error: 'file is required' });
  var userId   = req.user.id;
  var safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);
  var bucket   = 'media-uploads';
  var storagePath = userId + '/' + Date.now() + '-' + safeName;
  var contentType = req.file.mimetype || 'application/octet-stream';
  var supaUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');

  sbStorageUpload(bucket + '/' + storagePath, req.file.path, req.file.size, contentType, function(err, status, data) {
    fs.unlink(req.file.path, function() {});
    if (err || status >= 400) {
      return res.status(500).json({ error: 'Upload failed — storage unavailable' });
    }
    var publicUrl = supaUrl + '/storage/v1/object/public/' + bucket + '/' + storagePath;
    return res.json({ ok: true, url: publicUrl, name: req.file.originalname, size: req.file.size, type: contentType });
  });
});

// ─── DISCOVER routes ──────────────────────────────────────────────────────────

var discoverRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: function(req) { return req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many requests' },
});

router.get('/discover/live', discoverRateLimit, async function(req, res) {
  try {
    var limit = Math.min(Math.max(parseInt(req.query.limit || '20', 10), 1), 50);
    var result = await db.query(
      'SELECT id, creator_id, creator_username, title, viewer_count, peak_viewers, thumbnail_url, started_at ' +
      'FROM streams WHERE is_live = true AND tenant_id = $2 AND (privacy IS NULL OR privacy != $3) ORDER BY viewer_count DESC NULLS LAST LIMIT $1',
      [limit, req.tenantId, 'private']
    );
    var streams = (result.rows || []).map(function(r) {
      return {
        id:              r.id,
        creatorUsername: r.creator_username,
        title:           r.title,
        viewerCount:     r.viewer_count || 0,
        peakViewers:     r.peak_viewers || 0,
        thumbnailUrl:    r.thumbnail_url || null,
        startedAt:       r.started_at || null,
      };
    });
    return res.json({ streams: streams });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── MERCH routes ─────────────────────────────────────────────────────────────

var _getMerchDb = (function() {
  var _mdb = null;
  return function() {
    if (!_mdb) {
      _mdb = require('better-sqlite3')(process.env.DB_PATH || '/opt/seewhy/data/seewhy.db');
      _mdb.pragma('journal_mode = WAL');
      _mdb.exec(
        'CREATE TABLE IF NOT EXISTS merch_items (' +
        '  id TEXT PRIMARY KEY,' +
        '  creator_id TEXT NOT NULL,' +
        '  name TEXT NOT NULL,' +
        '  price_cents INTEGER NOT NULL,' +
        '  stock INTEGER NOT NULL DEFAULT 0,' +
        '  emoji TEXT NOT NULL DEFAULT \'🛍\',' +
        '  color TEXT NOT NULL DEFAULT \'#C9A84C\',' +
        '  limited INTEGER NOT NULL DEFAULT 0,' +
        '  sold INTEGER NOT NULL DEFAULT 0,' +
        '  cat TEXT NOT NULL DEFAULT \'accessories\',' +
        '  active INTEGER NOT NULL DEFAULT 1,' +
        '  created_at INTEGER NOT NULL,' +
        '  updated_at INTEGER NOT NULL' +
        ')'
      );
    }
    return _mdb;
  };
})();

var merchRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'too many requests' },
});

router.get('/merch/items', merchRateLimit, function(req, res) {
  try {
    var creator = String(req.query.creator || '').slice(0, 80);
    var mdb = _getMerchDb();
    var creatorId;
    if (req.query.roomId && req.app.locals.liveRoomHost) {
      // The shop of whoever hosts this room.
      creatorId = req.app.locals.liveRoomHost(String(req.query.roomId).slice(0, 64));
      if (!creatorId) return res.json({ items: [] });
    } else {
      if (!creator) return res.json({ items: [] });
      // creator param is a display name; look up the UUID from user_profiles
      var profile = mdb.prepare('SELECT user_id FROM user_profiles WHERE username = ? OR display_name = ? LIMIT 1').get(creator, creator);
      creatorId = profile ? profile.user_id : creator;
    }
    var rows = mdb.prepare('SELECT * FROM merch_items WHERE creator_id = ? AND active = 1 ORDER BY created_at ASC').all(creatorId);
    var items = rows.map(function(r) {
      return {
        id:      r.id,
        name:    r.name,
        price:   r.price_cents / 100,
        stock:   r.stock,
        emoji:   r.emoji,
        color:   r.color,
        limited: Boolean(r.limited),
        sold:    r.sold,
        cat:     r.cat,
      };
    });
    return res.json({ items: items });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/merch/items', requireAuth, merchRateLimit, function(req, res) {
  try {
    var VALID_CATS = ['apparel', 'accessories', 'collectibles', 'digital'];
    var name  = String(req.body.name  || '').slice(0, 120);
    var price = Number(req.body.price || 0);
    var stock = Number(req.body.stock || 0);
    var emoji = String(req.body.emoji || '🛍').slice(0, 8);
    var color = /^#[0-9a-fA-F]{3,8}$/.test(req.body.color || '') ? String(req.body.color) : '#C9A84C';
    var cat   = VALID_CATS.indexOf(String(req.body.cat || '')) !== -1 ? String(req.body.cat) : 'accessories';
    var limited = req.body.limited ? 1 : 0;

    if (!name) return res.status(400).json({ error: 'name is required' });
    if (!Number.isFinite(price) || price < 0.01 || price > 9999) return res.status(400).json({ error: 'price must be between 0.01 and 9999' });
    if (!Number.isFinite(stock) || stock < 0 || stock > 99999) return res.status(400).json({ error: 'invalid stock' });

    var mdb = _getMerchDb();
    var id  = uuidv4();
    var now = Math.floor(Date.now() / 1000);
    mdb.prepare(
      'INSERT INTO merch_items (id, creator_id, name, price_cents, stock, emoji, color, limited, sold, cat, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?)'
    ).run(id, req.user.id, name, Math.floor(price * 100), Math.floor(stock), emoji, color, limited, cat, now, now);
    return res.status(201).json({ id: id, name: name, price: price, stock: Math.floor(stock), emoji: emoji, color: color, limited: Boolean(limited), sold: 0, cat: cat });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/merch/items/:itemId/stock', requireAuth, merchRateLimit, function(req, res) {
  try {
    var itemId = String(req.params.itemId || '').slice(0, 64);
    var delta  = Number(req.body.delta || 0);
    if (!Number.isFinite(delta) || delta === 0) return res.status(400).json({ error: 'delta must be a non-zero number' });
    var mdb  = _getMerchDb();
    var row  = mdb.prepare('SELECT * FROM merch_items WHERE id = ? AND creator_id = ?').get(itemId, req.user.id);
    if (!row) return res.status(404).json({ error: 'item not found' });
    var newStock = Math.max(0, row.stock + Math.floor(delta));
    var newSold  = delta < 0 ? row.sold + Math.floor(-delta) : row.sold;
    var now = Math.floor(Date.now() / 1000);
    mdb.prepare('UPDATE merch_items SET stock = ?, sold = ?, updated_at = ? WHERE id = ?').run(newStock, newSold, now, itemId);
    return res.json({ id: itemId, stock: newStock, sold: newSold });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/merch/items/:itemId/active — toggle active state
router.patch('/merch/items/:itemId/active', requireAuth, merchRateLimit, function(req, res) {
  try {
    var itemId = String(req.params.itemId || '').slice(0, 64);
    var mdb = _getMerchDb();
    var row = mdb.prepare('SELECT id, active FROM merch_items WHERE id = ? AND creator_id = ?').get(itemId, req.user.id);
    if (!row) return res.status(404).json({ error: 'item not found' });
    var newActive = typeof req.body.active === 'boolean' ? (req.body.active ? 1 : 0) : (row.active ? 0 : 1);
    mdb.prepare('UPDATE merch_items SET active = ?, updated_at = ? WHERE id = ?').run(newActive, Math.floor(Date.now() / 1000), itemId);
    return res.json({ id: itemId, active: !!newActive });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/notifications/broadcast — tell followers the creator went live.
// Body: { stream_id }. Only for the caller's own live stream; the type is
// always 'creator_live' and the text comes from the stream row, so the
// endpoint can't be used to send arbitrary (or official-looking) messages.
// One broadcast per creator per 10 minutes.
var BROADCAST_COOLDOWN_MS = 10 * 60 * 1000;
var _broadcastLastAt = {};
router.post('/notifications/broadcast', requireAuth, async function(req, res) {
  try {
    var streamId = String(req.body.stream_id || '').trim();
    if (!ROUTES_UUID_RE.test(streamId)) return res.status(400).json({ error: 'stream_id required' });

    var streamRes = await db.query(
      "SELECT id, title FROM streams WHERE id=$1 AND creator_id=$2 AND status='live' LIMIT 1",
      [streamId, req.user.id]
    );
    var stream = streamRes.rows[0];
    if (!stream) return res.status(403).json({ error: 'only for your own live stream' });

    var key = (req.tenantId || '') + ':' + req.user.id;
    var last = _broadcastLastAt[key] || 0;
    if (Date.now() - last < BROADCAST_COOLDOWN_MS) {
      return res.status(429).json({ error: 'followers were already notified recently' });
    }
    _broadcastLastAt[key] = Date.now();

    var title = String(stream.title || 'Live now').slice(0, 120);
    var result = await db.query(
      "INSERT INTO notifications (user_id, tenant_id, type, body, related_id, created_at) " +
      "SELECT follower_id, $2, 'creator_live', $3, $4, $5 FROM follows WHERE following_id=$1 AND tenant_id=$2 LIMIT 1000",
      [req.user.id, req.tenantId, title, streamId, new Date().toISOString()]
    );
    return res.json({ ok: true, sent: result.rowCount || 0 });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});
router._resetBroadcastCooldown = function() { _broadcastLastAt = {}; }; // tests only

// ── Creator subscription tiers ──────────────────────────────────────────────

// GET /api/subscriptions/tiers — creator's own tiers (or ?creator_id=X for public view)
router.get('/subscriptions/tiers', requireAuth, async function(req, res) {
  try {
    var creatorId = (req.query.creator_id && String(req.query.creator_id).trim()) || req.user.id;
    var rows = await db.query(
      'SELECT id, creator_id, name, price, description, perks, is_featured, sort_order FROM subscription_tiers WHERE creator_id=$1 AND tenant_id=$2 ORDER BY sort_order, price',
      [creatorId, req.tenantId]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/subscriptions/tiers — creator creates a tier
router.post('/subscriptions/tiers', requireAuth, async function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var name = String(req.body.name || '').slice(0, 60).trim();
    var price = parseFloat(req.body.price) || 0;
    if (!name || price < 0) return res.status(400).json({ error: 'name and price required' });
    var perks = Array.isArray(req.body.perks) ? req.body.perks.slice(0, 20) : [];
    var result = await db.query(
      'INSERT INTO subscription_tiers (creator_id, tenant_id, name, price, description, perks, is_featured) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [req.user.id, req.tenantId, name, price, String(req.body.description || '').slice(0, 300), JSON.stringify(perks), !!req.body.is_featured]
    );
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/subscriptions/tiers/:id — update a tier (host/owner/admin only)
router.patch('/subscriptions/tiers/:id', requireAuth, async function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var id = String(req.params.id || '').trim();
    if (!id || !ROUTES_UUID_RE.test(id)) return res.status(400).json({ error: 'invalid id' });
    var body = req.body || {};
    var fields = [];
    var vals = [];
    function add(col, val) { vals.push(val); fields.push(col + '=$' + vals.length); }
    if (body.name        !== undefined) add('name',        String(body.name).slice(0, 60).trim());
    if (body.price       !== undefined) add('price',       Math.max(0, parseFloat(body.price) || 0));
    if (body.description !== undefined) add('description', String(body.description).slice(0, 300));
    if (body.is_featured !== undefined) add('is_featured', !!body.is_featured);
    if (body.is_active   !== undefined) add('is_active',   !!body.is_active);
    if (body.sort_order  !== undefined) add('sort_order',  parseInt(body.sort_order) || 0);
    if (!fields.length) return res.status(400).json({ error: 'no changes' });
    var pId = vals.length + 1; var pCreator = vals.length + 2; var pTenant = vals.length + 3;
    vals.push(id); vals.push(req.user.id); vals.push(req.tenantId);
    var result = await db.query(
      'UPDATE subscription_tiers SET ' + fields.join(', ') + ' WHERE id=$' + pId + ' AND creator_id=$' + pCreator + ' AND tenant_id=$' + pTenant + ' RETURNING id, name, price, is_featured',
      vals
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/subscriptions/tiers/:id — delete a tier (creator/owner/admin only)
router.delete('/subscriptions/tiers/:id', requireAuth, async function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var id = String(req.params.id || '').trim();
    if (!id || !ROUTES_UUID_RE.test(id)) return res.status(400).json({ error: 'invalid id' });
    var result = await db.query(
      'DELETE FROM subscription_tiers WHERE id=$1 AND creator_id=$2 AND tenant_id=$3 RETURNING id',
      [id, req.user.id, req.tenantId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'not found' });
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/subscriptions — list subscriptions (?user_id=X, ?creator_id=Y)
router.get('/subscriptions', requireAuth, async function(req, res) {
  try {
    var conditions = ['s.tenant_id=$1'];
    var vals = [req.tenantId];
    var idx = 2;
    var isAdmin = req.user.role === 'admin' || req.user.role === 'owner';
    var qCreator = req.query.creator_id ? String(req.query.creator_id).trim() : '';
    var qUser    = req.query.user_id ? String(req.query.user_id).trim() : '';
    // Privacy: you may list your own subscriptions, or your own subscribers.
    // Asking about another user's subscriptions is refused; asking about another
    // creator only answers "am I subscribed to them".
    if (qUser && qUser !== req.user.id && !isAdmin) return res.status(403).json({ error: 'forbidden' });
    if (qCreator && qCreator !== req.user.id && !isAdmin) qUser = req.user.id;
    if (qCreator) { conditions.push('s.creator_id=$' + idx++); vals.push(qCreator); }
    if (qUser)    { conditions.push('s.user_id=$' + idx++);    vals.push(qUser); }
    if (!qCreator && !qUser) { conditions.push('(s.creator_id=$' + idx++ + ' OR s.user_id=$' + idx++ + ')'); vals.push(req.user.id); vals.push(req.user.id); }
    var rows = await db.query(
      'SELECT s.id, s.user_id, s.creator_id, s.tier_id, s.tier_name, s.price, s.status, s.start_date, s.end_date, u.display_name AS user_name FROM creator_subscriptions s LEFT JOIN users u ON u.id=s.user_id WHERE ' + conditions.join(' AND ') + ' ORDER BY s.created_at DESC LIMIT 200',
      vals
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/subscriptions — no longer creates subscriptions.
// It used to insert an 'active' subscription at a client-chosen price with no
// payment. Paid subscriptions go through POST /api/payments/subscribe (Stripe
// Checkout); the Stripe webhook activates them.
router.post('/subscriptions', requireAuth, function(req, res) {
  return res.status(402).json({ error: 'Subscriptions require payment', checkout: '/api/payments/subscribe' });
});


// DELETE /api/subscriptions/:id — cancel subscription
router.delete('/subscriptions/:id', requireAuth, async function(req, res) {
  try {
    var id = String(req.params.id || '').trim();
    if (!id || !ROUTES_UUID_RE.test(id)) return res.status(400).json({ error: 'invalid id' });
    var result = await db.query(
      "UPDATE creator_subscriptions SET status='cancelled' WHERE id=$1 AND user_id=$2 AND tenant_id=$3 RETURNING id",
      [id, req.user.id, req.tenantId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'not found' });
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── LOYALTY REWARDS (SQLite-backed) ─────────────────────────────────────────

function initLoyaltyRewardsTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS loyalty_rewards (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT \'\', points_required INTEGER DEFAULT 100, is_active INTEGER DEFAULT 1, created_at INTEGER DEFAULT 0)').run();
}

router.get('/loyalty/rewards', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initLoyaltyRewardsTable(sdb);
    var creatorId = req.query.creator_id ? String(req.query.creator_id).trim() : req.user.id;
    var rows = sdb.prepare('SELECT id, creator_id, name, description, points_required, is_active, created_at FROM loyalty_rewards WHERE creator_id = ? ORDER BY points_required ASC LIMIT 50').all(creatorId);
    return res.json(rows.map(function(r) { return Object.assign({}, r, { is_active: !!r.is_active }); }));
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/loyalty/rewards', requireAuth, function(req, res) {
  try {
    if (req.user.role !== 'host' && req.user.role !== 'owner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var sdb = getRoutesDb();
    initLoyaltyRewardsTable(sdb);
    var id = require('crypto').randomUUID();
    var name = String(req.body.name || '').slice(0, 80).trim();
    if (!name) return res.status(400).json({ error: 'name required' });
    var description = String(req.body.description || '').slice(0, 300);
    var pointsRequired = Math.max(1, parseInt(req.body.points_required, 10) || 100);
    sdb.prepare('INSERT INTO loyalty_rewards (id, creator_id, name, description, points_required, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, req.user.id, name, description, pointsRequired, Date.now());
    return res.status(201).json({ ok: true, id: id, name: name, points_required: pointsRequired });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/loyalty/rewards/:id', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initLoyaltyRewardsTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    var existing = sdb.prepare('SELECT id FROM loyalty_rewards WHERE id = ? AND creator_id = ?').get(id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    if (typeof req.body.is_active === 'boolean' || typeof req.body.is_active === 'number') {
      sdb.prepare('UPDATE loyalty_rewards SET is_active = ? WHERE id = ?').run(req.body.is_active ? 1 : 0, id);
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/loyalty/rewards/:id', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initLoyaltyRewardsTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    sdb.prepare('DELETE FROM loyalty_rewards WHERE id = ? AND creator_id = ?').run(id, req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// --- Merch Orders (SQLite) ---
function initMerchOrdersTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS merch_orders (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, buyer_id TEXT NOT NULL, item_id TEXT NOT NULL, item_name TEXT DEFAULT \'\', quantity INTEGER DEFAULT 1, total_cents INTEGER DEFAULT 0, status TEXT DEFAULT \'pending\', created_at INTEGER DEFAULT 0)').run();
}

router.get('/merch/orders', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initMerchOrdersTable(sdb);
    var creatorId = req.query.creator_id ? String(req.query.creator_id).slice(0, 128) : req.user.id;
    var rows = sdb.prepare('SELECT * FROM merch_orders WHERE creator_id = ? ORDER BY created_at DESC LIMIT 200').all(creatorId);
    return res.json(rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// --- Analytics Performance ---
router.get('/analytics/performance', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    var userId = req.user.id;
    var days = Math.min(parseInt(req.query.days) || 30, 90);
    var nowMs = Date.now();
    var sinceMs = nowMs - days * 24 * 60 * 60 * 1000;

    // Check tables exist
    var vsExists = sdb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='viewer_sessions'").get();
    var saExists = sdb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='stream_analytics'").get();

    var metrics = [];

    if (vsExists) {
      // Daily unique viewer counts (user_engagement) for host's streams
      // viewer_sessions records viewers who joined streams belonging to this host
      // We join via stream_analytics to identify the host's streams
      var engRows;
      if (saExists) {
        engRows = sdb.prepare(
          'SELECT date(datetime(vs.joined_at / 1000, \'unixepoch\')) AS day,' +
          '       COUNT(DISTINCT vs.user_id) AS unique_viewers' +
          ' FROM viewer_sessions vs' +
          ' INNER JOIN (SELECT DISTINCT stream_id FROM stream_analytics WHERE host_id = ?) sa ON sa.stream_id = vs.stream_id' +
          ' WHERE vs.joined_at >= ?' +
          ' GROUP BY day ORDER BY day ASC'
        ).all(userId, sinceMs);
      } else {
        engRows = [];
      }

      engRows.forEach(function(r) {
        metrics.push({ metric_type: 'user_engagement', timestamp: r.day + 'T00:00:00Z', value: r.unique_viewers });
      });
    }

    if (saExists) {
      // Daily peak viewer counts (peak_viewers)
      var peakRows = sdb.prepare(
        'SELECT date(datetime(recorded_at / 1000, \'unixepoch\')) AS day,' +
        '       MAX(viewer_count) AS peak' +
        ' FROM stream_analytics' +
        ' WHERE host_id = ? AND recorded_at >= ?' +
        ' GROUP BY day ORDER BY day ASC'
      ).all(userId, sinceMs);

      peakRows.forEach(function(r) {
        metrics.push({ metric_type: 'peak_viewers', timestamp: r.day + 'T00:00:00Z', value: r.peak });
      });

      // Daily earnings (earnings_cents)
      var earningsRows = sdb.prepare(
        'SELECT date(datetime(recorded_at / 1000, \'unixepoch\')) AS day,' +
        '       SUM(earnings_cents) AS total_earnings' +
        ' FROM stream_analytics' +
        ' WHERE host_id = ? AND recorded_at >= ? AND earnings_cents > 0' +
        ' GROUP BY day ORDER BY day ASC'
      ).all(userId, sinceMs);

      earningsRows.forEach(function(r) {
        metrics.push({ metric_type: 'earnings_cents', timestamp: r.day + 'T00:00:00Z', value: r.total_earnings });
      });
    }

    return res.json(metrics);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// --- PPV My Access (SQLite) ---
// GET /api/ppv/my-access — streams the caller has paid for.
// Reads ppv_unlocks (written by stripe.js on confirmed payment). It used to
// read a separate ppv_access table that nothing writes, so buyers saw none.
router.get('/ppv/my-access', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    var exists = sdb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ppv_unlocks'").get();
    if (!exists) return res.json([]);
    var rows = sdb.prepare(
      "SELECT room_id, amount_cents, COALESCE(completed_at, created_at) AS purchased_at FROM ppv_unlocks " +
      "WHERE viewer_id = ? AND status = 'succeeded' ORDER BY purchased_at DESC LIMIT 100"
    ).all(req.user.id);
    return res.json(rows.map(function(r) {
      return { event_id: r.room_id, amount_cents: r.amount_cents, purchased_at: r.purchased_at };
    }));
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// --- Moderation Logs (SQLite) ---
function initModerationLogsTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS moderation_logs (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, message_id TEXT DEFAULT \'\', user_name TEXT DEFAULT \'\', violation_type TEXT DEFAULT \'\', ai_confidence REAL DEFAULT 0, action TEXT DEFAULT \'none\', room_id TEXT DEFAULT \'\', created_at INTEGER DEFAULT 0)').run();
}

router.get('/moderation/logs', requireAuth, function(req, res) {
  try {
    if (req.user.role !== 'admin' && req.user.role !== 'owner' && req.user.role !== 'host') {
      return res.status(403).json({ error: 'forbidden' });
    }
    var sdb = getRoutesDb();
    initModerationLogsTable(sdb);
    var rows = sdb.prepare('SELECT * FROM moderation_logs WHERE creator_id = ? ORDER BY created_at DESC LIMIT 200').all(req.user.id);
    return res.json(rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/moderation/log', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initModerationLogsTable(sdb);
    var id = require('crypto').randomUUID();
    var messageId = String(req.body.message_id || '').slice(0, 128);
    var userName = String(req.body.user_name || '').slice(0, 100);
    var violationType = String(req.body.violation_type || '').slice(0, 50);
    var aiConfidence = parseFloat(req.body.ai_confidence) || 0;
    var action = String(req.body.action || 'none').slice(0, 50);
    var roomId = String(req.body.room_id || '').slice(0, 128);
    sdb.prepare('INSERT INTO moderation_logs (id, creator_id, message_id, user_name, violation_type, ai_confidence, action, room_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, req.user.id, messageId, userName, violationType, aiConfidence, action, roomId, Date.now());
    return res.status(201).json({ ok: true, id: id });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /api/moderation/action used to answer { ok: true } without doing
// anything, so a host could "ban" someone who stayed in the room. It now
// says so; use the real endpoints, which check the caller's role.
router.post('/moderation/action', requireAuth, function(req, res) {
  return res.status(501).json({
    error: 'Not implemented. Use POST /api/moderation/ban or /api/moderation/shadow-ban.',
  });
});

// --- Stream Reactions ---
router.get('/streams/reactions', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    var creatorId = req.query.creator_id ? String(req.query.creator_id).slice(0, 128) : req.user.id;
    var exists = sdb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='stream_reactions'").get();
    if (!exists) return res.json([]);
    var rows = sdb.prepare(
      'SELECT emoji, COUNT(*) AS count FROM stream_reactions WHERE host_id = ? GROUP BY emoji ORDER BY count DESC LIMIT 50'
    ).all(creatorId);
    return res.json(rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// --- Stream Comments ---
var commentRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true, legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many comments — please slow down.' },
});

function initStreamCommentsTable(sdb) {
  sdb.prepare(
    'CREATE TABLE IF NOT EXISTS stream_comments (' +
    '  id TEXT PRIMARY KEY,' +
    '  stream_id TEXT NOT NULL,' +
    '  user_id TEXT NOT NULL,' +
    '  username TEXT NOT NULL DEFAULT \'viewer\',' +
    '  body TEXT NOT NULL,' +
    '  created_at INTEGER NOT NULL' +
    ')'
  ).run();
  try { sdb.prepare('CREATE INDEX IF NOT EXISTS idx_sc_stream ON stream_comments(stream_id, created_at DESC)').run(); } catch(_) {}
}

// The comment's name is the poster's own account username, never one the
// client sends (anyone could post as the host or another viewer).
router.post('/streams/:id/comments', requireAuth, commentRateLimit, async function(req, res) {
  try {
    var streamId = String(req.params.id || '').trim().slice(0, 128);
    var body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 500) : '';
    if (!streamId || !body) return res.status(400).json({ error: 'stream id and body required' });
    var sdb = getRoutesDb();
    initStreamCommentsTable(sdb);
    var id = require('crypto').randomUUID ? require('crypto').randomUUID() : require('uuid').v4();
    var now = Date.now();
    var username = 'viewer';
    try {
      var _cu = await db.query('SELECT username FROM users WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL', [req.user.id, req.tenantId]);
      if (_cu.rows[0] && _cu.rows[0].username) username = String(_cu.rows[0].username).slice(0, 64);
    } catch (_) {}
    sdb.prepare('INSERT INTO stream_comments (id, stream_id, user_id, username, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, streamId, req.user.id, username, body, now);
    return res.status(201).json({ id: id, stream_id: streamId, user_id: req.user.id, username: username, body: body, created_at: now });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

router.get('/streams/:id/comments', function(req, res) {
  try {
    var streamId = String(req.params.id || '').trim().slice(0, 128);
    if (!streamId) return res.status(400).json({ error: 'stream id required' });
    var sdb = getRoutesDb();
    initStreamCommentsTable(sdb);
    var limit = Math.min(parseInt(req.query.limit) || 50, 200);
    var rows = sdb.prepare('SELECT id, stream_id, user_id, username, body, created_at FROM stream_comments WHERE stream_id = ? ORDER BY created_at DESC LIMIT ?').all(streamId, limit);
    return res.json(rows.reverse());
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// --- Poll Templates (SQLite) ---
function initPollTemplatesTable(sdb) {
  sdb.prepare('CREATE TABLE IF NOT EXISTS poll_templates (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT NOT NULL, question TEXT NOT NULL, options TEXT DEFAULT \'[]\', timeout_seconds INTEGER DEFAULT 60, allow_re_vote INTEGER DEFAULT 0, category TEXT DEFAULT \'custom\', created_at INTEGER DEFAULT 0)').run();
}

router.get('/polls/templates', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initPollTemplatesTable(sdb);
    var rows = sdb.prepare('SELECT id, creator_id, name, question, options, timeout_seconds, allow_re_vote, category, created_at FROM poll_templates WHERE creator_id = ? ORDER BY created_at DESC LIMIT 100').all(req.user.id);
    return res.json(rows.map(function(r) { return Object.assign({}, r, { allow_re_vote: !!r.allow_re_vote, options: JSON.parse(r.options || '[]') }); }));
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/polls/templates', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initPollTemplatesTable(sdb);
    var id = require('crypto').randomUUID();
    var name = String(req.body.name || '').slice(0, 100).trim();
    var question = String(req.body.question || '').slice(0, 300).trim();
    if (!name || !question) return res.status(400).json({ error: 'name and question required' });
    var options = JSON.stringify(Array.isArray(req.body.options) ? req.body.options.slice(0, 10) : []);
    var timeoutSeconds = Math.max(10, Math.min(3600, parseInt(req.body.timeout_seconds, 10) || 60));
    var allowReVote = req.body.allow_re_vote ? 1 : 0;
    var category = String(req.body.category || 'custom').slice(0, 50);
    sdb.prepare('INSERT INTO poll_templates (id, creator_id, name, question, options, timeout_seconds, allow_re_vote, category, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, req.user.id, name, question, options, timeoutSeconds, allowReVote, category, Date.now());
    return res.status(201).json({ ok: true, id: id, name: name });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/polls/templates/:id', requireAuth, function(req, res) {
  try {
    var sdb = getRoutesDb();
    initPollTemplatesTable(sdb);
    var id = req.params.id;
    if (!id || id.length > 128) return res.status(400).json({ error: 'invalid id' });
    sdb.prepare('DELETE FROM poll_templates WHERE id = ? AND creator_id = ?').run(id, req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;

