'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');

var RTMP_RE = /^rtmps?:\/\/.+/i;
var VALID_PLATFORMS = ['youtube', 'twitch', 'facebook', 'tiktok', 'kick', 'instagram', 'custom'];

function validateRtmpUrl(url) {
  return typeof url === 'string' && RTMP_RE.test(url.trim());
}

// GET /api/rtmp/destinations
router.get('/', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var tenantId = req.tenantId || null;
    var params = [userId];
    var where = 'creator_id = $1';
    if (tenantId) { params.push(tenantId); where += ' AND tenant_id = $' + params.length; }
    var result = await db.query(
      'SELECT id, label, platform, rtmp_url, is_active, created_at FROM rtmp_destinations WHERE ' + where + ' ORDER BY created_at DESC',
      params
    );
    return res.json(result.rows);
  } catch (e) {
    console.error('[rtmp/destinations GET]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// POST /api/rtmp/destinations
router.post('/', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var tenantId = req.tenantId || null;
    var body = req.body || {};
    var label = String(body.label || '').slice(0, 100).trim();
    var platform = VALID_PLATFORMS.includes(body.platform) ? body.platform : 'custom';
    var rtmpUrl = String(body.rtmp_url || '').trim();
    var streamKey = String(body.stream_key || '').slice(0, 500).trim();

    if (!label) return res.status(400).json({ error: 'label_required' });
    if (!validateRtmpUrl(rtmpUrl)) return res.status(400).json({ error: 'invalid_rtmp_url' });

    var result = await db.query(
      'INSERT INTO rtmp_destinations (creator_id, tenant_id, label, platform, rtmp_url, stream_key) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, label, platform, rtmp_url, is_active, created_at',
      [userId, tenantId, label, platform, rtmpUrl, streamKey]
    );
    return res.status(201).json(result.rows[0]);
  } catch (e) {
    console.error('[rtmp/destinations POST]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// PATCH /api/rtmp/destinations/:id
router.patch('/:id', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });

    var owned = await db.query('SELECT id FROM rtmp_destinations WHERE id = $1 AND creator_id = $2', [id, userId]);
    if (!owned.rows.length) return res.status(404).json({ error: 'not_found' });

    var body = req.body || {};
    var fields = [];
    var params = [];

    function add(col, val) { params.push(val); fields.push(col + ' = $' + params.length); }

    if (body.label !== undefined) add('label', String(body.label).slice(0, 100).trim());
    if (body.platform !== undefined && VALID_PLATFORMS.includes(body.platform)) add('platform', body.platform);
    if (body.rtmp_url !== undefined) {
      if (!validateRtmpUrl(body.rtmp_url)) return res.status(400).json({ error: 'invalid_rtmp_url' });
      add('rtmp_url', String(body.rtmp_url).trim());
    }
    if (body.stream_key !== undefined) add('stream_key', String(body.stream_key).slice(0, 500).trim());
    if (body.is_active !== undefined) add('is_active', !!body.is_active);

    if (!fields.length) return res.status(400).json({ error: 'no_changes' });
    add('updated_at', new Date().toISOString());
    params.push(id);
    var result = await db.query(
      'UPDATE rtmp_destinations SET ' + fields.join(', ') + ' WHERE id = $' + params.length + ' RETURNING id, label, platform, rtmp_url, is_active, updated_at',
      params
    );
    return res.json(result.rows[0]);
  } catch (e) {
    console.error('[rtmp/destinations PATCH]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// DELETE /api/rtmp/destinations/:id
router.delete('/:id', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });
    var result = await db.query('DELETE FROM rtmp_destinations WHERE id = $1 AND creator_id = $2 RETURNING id', [id, userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'not_found' });
    return res.json({ ok: true });
  } catch (e) {
    console.error('[rtmp/destinations DELETE]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

module.exports = router;
