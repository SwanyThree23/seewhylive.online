'use strict';

var express     = require('express');
var logger = require('../lib/logger');
var https       = require('https');
var fs          = require('fs');
var os          = require('os');
var path        = require('path');
var router      = express.Router();
var requireAuth = require('../middleware/auth');
var { rateLimit } = require('express-rate-limit');

var vodUploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Upload limit reached — maximum 5 uploads per hour.' },
});

var ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
var ALLOWED_VIDEO_EXTS  = ['.mp4', '.webm', '.mov'];
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var multer = require('multer');
var upload = multer({
  storage: multer.diskStorage({ destination: os.tmpdir() }),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: function(req, file, cb) {
    var ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_VIDEO_TYPES.includes(file.mimetype) || !ALLOWED_VIDEO_EXTS.includes(ext)) {
      return cb(new Error('unsupported file type'));
    }
    cb(null, true);
  }
});

var SB_HOST = (function() {
  try {
    var h = new URL(process.env.SUPABASE_URL || '').hostname;
    if (!h) throw new Error('empty hostname');
    return h;
  } catch (e) {
    logger.error('[vod] SUPABASE_URL ' + (process.env.SUPABASE_URL ? 'is malformed' : 'is not set') + ' — VOD storage will fail');
    return '';
  }
}());

function sbReq(method, path, body, cb) {
  var key     = process.env.SUPABASE_SERVICE_ROLE_KEY;
  var payload = body ? JSON.stringify(body) : null;
  var opts = {
    hostname: SB_HOST,
    port:     443,
    path:     path,
    method:   method,
    headers: {
      'apikey':        key,
      'Authorization': 'Bearer ' + key,
      'Content-Type':  'application/json',
      'Prefer':        'return=representation',
    },
  };
  if (payload) opts.headers['Content-Length'] = Buffer.byteLength(payload);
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
  if (payload) req.write(payload);
  req.end();
}

function sbUploadStream(bucketPath, filePath, fileSize, contentType, cb) {
  var key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  var opts = {
    hostname: SB_HOST,
    port: 443,
    path: '/storage/v1/object/' + bucketPath,
    method: 'POST',
    headers: {
      'apikey': key,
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
      try { parsed = JSON.parse(raw); } catch (e) { parsed = raw; }
      cb(null, res.statusCode, parsed);
    });
  });
  req.on('error', function(e) { cb(e); });
  fs.createReadStream(filePath).pipe(req);
}

router.post('/start', requireAuth, function(req, res) {
  var body      = req.body || {};
  var streamId  = body.stream_id  || '';
  var creatorId = req.user.id;
  var tenantId  = req.tenantId;
  var title     = String(body.title || 'Live Recording').slice(0, 200);

  if (!streamId || !UUID_RE.test(streamId)) return res.status(400).json({ error: 'stream_id must be a valid UUID' });

  sbReq('GET', '/rest/v1/streams?id=eq.' + encodeURIComponent(streamId) + '&creator_id=eq.' + encodeURIComponent(creatorId) +
    '&tenant_id=eq.' + encodeURIComponent(tenantId) + '&select=id&limit=1', null, function(chkErr, chkStatus, chkData) {
    if (chkErr || chkStatus >= 400) return res.status(500).json({ error: 'Database error' });
    var stream = Array.isArray(chkData) ? chkData[0] : chkData;
    if (!stream || !stream.id) return res.status(403).json({ error: 'forbidden' });
    doStartVod(res, streamId, creatorId, tenantId, title);
  });
});
function doStartVod(res, streamId, creatorId, tenantId, title) {
  var row = {
    tenant_id:    tenantId,
    stream_id:    streamId,
    creator_id:   creatorId,
    title:        title,
    storage_path: 'pending/' + streamId + '/' + Date.now(),
    is_public:    false,
    view_count:   0,
  };
  sbReq('POST', '/rest/v1/vods', row, function(err, status, data) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
    var created = Array.isArray(data) ? data[0] : data;
    return res.json(created);
  });
}

function checkVodOwner(req, res, next) {
  var vodId = req.params.id || '';
  if (!vodId || !UUID_RE.test(vodId)) return res.status(400).json({ error: 'invalid vod id' });
  sbReq('GET', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&select=creator_id&limit=1', null,
    function(chkErr, chkStatus, chkData) {
      if (chkErr || chkStatus >= 400) return res.status(500).json({ error: 'Database error' });
      var vod = Array.isArray(chkData) ? chkData[0] : chkData;
      if (!vod || vod.creator_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
      next();
    }
  );
}
router.post('/:id/upload', requireAuth, vodUploadRateLimit, checkVodOwner, upload.single('video'), function(req, res) {
  if (!req.file) return res.status(400).json({ error: 'video file is required' });
  doUpload(req, res, req.params.id);
});
function doUpload(req, res, vodId) {
  var bucket = 'vods';
  var safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  var storagePath = req.tenantId + '/' + vodId + '/' + Date.now() + '-' + safeName;
  var contentType = req.file.mimetype || 'video/mp4';
  var tmpPath = req.file.path;

  var fileSize = req.file.size;
  sbUploadStream(bucket + '/' + storagePath, tmpPath, fileSize, contentType, function(err, status, data) {
    fs.unlink(tmpPath, function() {});
    if (err) return res.status(500).json({ error: 'Upload error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });

    var publicUrl = 'https://' + SB_HOST + '/storage/v1/object/public/' + bucket + '/' + storagePath;
    var patch = { storage_path: storagePath, playback_url: publicUrl };

    sbReq('PATCH', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&creator_id=eq.' + encodeURIComponent(req.user.id), patch, function(err2, status2, data2) {
      if (err2) return res.status(500).json({ error: 'Database error' });
      if (status2 >= 400) return res.status(500).json({ error: 'Internal server error' });
      var updated = Array.isArray(data2) ? data2[0] : data2;
      return res.json(updated || { ok: true, storage_path: storagePath, playback_url: publicUrl });
    });
  });
}

router.post('/stop', requireAuth, function(req, res) {
  var body        = req.body || {};
  var vodId       = body.vod_id            || '';
  var durationSec = body.duration_seconds  || body.duration_sec || 0;
  var playbackUrl = body.playback_url      || '';

  if (!vodId || !UUID_RE.test(vodId)) return res.status(400).json({ error: 'invalid vod id' });
  sbReq('GET', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&select=creator_id&limit=1', null, function(chkErr, chkStatus, chkData) {
    if (chkErr || chkStatus >= 400) return res.status(500).json({ error: 'Database error' });
    var vod = Array.isArray(chkData) ? chkData[0] : chkData;
    if (!vod || vod.creator_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    doStop(res, vodId, req.tenantId, req.user.id, durationSec, playbackUrl);
  });
});
function doStop(res, vodId, tenantId, creatorId, durationSec, playbackUrl) {
  var patch = {
    duration_seconds: Math.min(Math.max(0, Math.floor(durationSec)), 86400 * 30),
    is_public:        true,
  };
  if (playbackUrl) {
    var parsedPb;
    try { parsedPb = new URL(String(playbackUrl)); } catch (e) { return res.status(400).json({ error: 'invalid playback_url' }); }
    if (parsedPb.protocol !== 'https:') return res.status(400).json({ error: 'playback_url must begin with https://' });
    if (parsedPb.hostname !== SB_HOST) return res.status(400).json({ error: 'playback_url host not allowed' });
    var _expectedPrefix = '/storage/v1/object/public/vods/' + tenantId + '/';
    if (!parsedPb.pathname.startsWith(_expectedPrefix)) {
      return res.status(400).json({ error: 'playback_url path not within your storage namespace' });
    }
    patch.playback_url = String(playbackUrl).slice(0, 2000);
  }

  sbReq('PATCH', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(tenantId) + '&creator_id=eq.' + encodeURIComponent(creatorId), patch, function(err, status, data) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
    var updated = Array.isArray(data) ? data[0] : data;
    return res.json(updated || { ok: true });
  });
}

router.get('/list', requireAuth, function(req, res) {
  var streamId = req.query.stream_id || '';
  var limit    = Math.min(parseInt(req.query.limit, 10) || 20, 100);

  if (!streamId || !UUID_RE.test(streamId)) return res.status(400).json({ error: 'stream_id must be a valid UUID' });

  var path = '/rest/v1/vods'
           + '?select=' + PUBLIC_COLS.replace(/\s+/g, '')
           + '&stream_id=eq.' + encodeURIComponent(streamId)
           + '&tenant_id=eq.' + encodeURIComponent(req.tenantId)
           + '&is_public=eq.true'
           + '&order=created_at.desc'
           + '&limit=' + limit;

  sbReq('GET', path, null, function(err, status, data) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
    return res.json(Array.isArray(data) ? data : []);
  });
});

router.get('/public', function(req, res) {
  var tenantId = req.tenantId;
  var limit    = Math.min(parseInt(req.query.limit, 10) || 20, 50);

  if (!tenantId) return res.status(400).json({ error: 'tenant required' });

  var sbPath = '/rest/v1/vods'
    + '?select=' + PUBLIC_COLS.replace(/\s+/g, '')
    + '&tenant_id=eq.' + encodeURIComponent(tenantId)
    + '&is_public=eq.true'
    + '&order=created_at.desc'
    + '&limit=' + limit;

  sbReq('GET', sbPath, null, function(err, status, data) {
    if (!err && status < 400) return res.json({ vods: Array.isArray(data) ? data : [] });
    // The storage API refused (e.g. a wrong service key): read the same rows
    // straight from the database, so the public list still works.
    logger.warn('[vod] public list via the storage API failed (' + (err ? err.message : status) + '); reading the database');
    publicFromDb(tenantId, limit).then(function(rows) { res.json({ vods: rows }); }, function(e2) {
      logger.warn('[vod] public list from the database failed: ' + e2.message);
      res.status(500).json({ error: 'Could not load replays' });
    });
  });
});

// Public replays of this workspace (rows from before workspaces count as the default one).
var PUBLIC_COLS = 'id, stream_id, creator_id, title, playback_url, thumbnail_url, duration_seconds, view_count, is_public, created_at, tenant_id';
function publicFromDb(tenantId, limit) {
  var pg = require('../db');
  return pg.query('SELECT ' + PUBLIC_COLS + " FROM vods WHERE is_public = true AND (tenant_id = $1::uuid OR (tenant_id IS NULL AND $1::uuid = '00000000-0000-0000-0000-000000000001'::uuid)) ORDER BY created_at DESC LIMIT $2", [tenantId, limit])
    .then(function(r) { return (r && r.rows) || []; });
}
router._publicFromDb = publicFromDb;

router.get('/mine', requireAuth, function(req, res) {
  var limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
  var sbPath = '/rest/v1/vods'
    + '?creator_id=eq.' + encodeURIComponent(req.user.id)
    + '&tenant_id=eq.' + encodeURIComponent(req.tenantId)
    + '&order=created_at.desc'
    + '&limit=' + limit;
  sbReq('GET', sbPath, null, function(err, status, data) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
    return res.json(Array.isArray(data) ? data : []);
  });
});

router.patch('/:id', requireAuth, checkVodOwner, function(req, res) {
  var vodId = req.params.id;
  var body = req.body || {};
  var patch = {};
  if (typeof body.title === 'string') patch.title = body.title.slice(0, 200);
  if (typeof body.description === 'string') patch.description = body.description.slice(0, 2000);
  if (body.is_public === true || body.is_public === false) patch.is_public = body.is_public;
  if (body.status === 'published' || body.status === 'draft' || body.status === 'processing') patch.status = body.status;
  if (!Object.keys(patch).length) return res.status(400).json({ error: 'no updatable fields provided' });
  sbReq('PATCH', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&creator_id=eq.' + encodeURIComponent(req.user.id), patch, function(err, status, data) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
    var updated = Array.isArray(data) ? data[0] : data;
    return res.json(updated || { ok: true });
  });
});

router.delete('/:id', requireAuth, function(req, res) {
  var vodId = req.params.id || '';
  if (!vodId || !UUID_RE.test(vodId)) return res.status(400).json({ error: 'invalid vod id' });
  sbReq('GET', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&select=creator_id&limit=1', null, function(chkErr, chkStatus, chkData) {
    if (chkErr || chkStatus >= 400) return res.status(500).json({ error: 'Database error' });
    var vod = Array.isArray(chkData) ? chkData[0] : chkData;
    if (!vod || vod.creator_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    sbReq('DELETE', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(req.tenantId) + '&creator_id=eq.' + encodeURIComponent(req.user.id), null, function(err, status, data) {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (status >= 400) return res.status(500).json({ error: 'Internal server error' });
      return res.json({ ok: true, deleted: vodId });
    });
  });
});

// A replay's creator and visibility, for the replay discussion (routes/replayThread.js).
// cb(err, { creatorId, isPublic } | null)
router.lookupVod = function(vodId, tenantId, cb) {
  if (!UUID_RE.test(String(vodId || ''))) return cb(null, null);
  sbReq('GET', '/rest/v1/vods?id=eq.' + encodeURIComponent(vodId) + '&tenant_id=eq.' + encodeURIComponent(tenantId) + '&select=creator_id,is_public&limit=1', null,
    function(err, status, data) {
      if (err || status >= 400) return cb(err || new Error('vod lookup ' + status));
      var v = Array.isArray(data) ? data[0] : null;
      cb(null, v ? { creatorId: String(v.creator_id), isPublic: v.is_public === true } : null);
    });
};

module.exports = router;
