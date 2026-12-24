'use strict';
var express = require('express');
var router = express.Router();
var db = require('../db');
var panelService = require('../services/panelService');
var requireAuth  = require('../middleware/auth');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validateId(req, res, next) {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'invalid id' });
  next();
}

// GET /api/rooms/by-slug/:slug — look up a stream by its shareable slug (public, no auth)
router.get('/by-slug/:slug', async function(req, res) {
  var slug = String(req.params.slug || '').trim().toLowerCase().slice(0, 80);
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return res.status(400).json({ error: 'invalid slug' });
  try {
    var result = await db.query(
      'SELECT id, title, is_live, viewer_count, privacy FROM streams WHERE slug = $1 AND tenant_id = $2 LIMIT 1',
      [slug, req.tenantId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'panel not found' });
    res.json(result.rows[0]);
  } catch (err) {
    // 42703: the database has no streams.slug column yet, so no panel has this link.
    if (err && err.code === '42703') return res.status(404).json({ error: 'panel not found' });
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/privacy', requireAuth, validateId, async function(req, res) {
  try {
    var isPrivate = req.body.isPrivate === true || req.body.isPrivate === 'true';
    var ALLOWED_GATING_MODES = ['invite_code', 'approval'];
    var rawGatingMode = req.body.gatingMode;
    var gatingMode = ALLOWED_GATING_MODES.includes(rawGatingMode) ? rawGatingMode : null;
    var ownerCheck = await db.query(
      'SELECT creator_id FROM streams WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]
    );
    if (!ownerCheck.rows[0] || ownerCheck.rows[0].creator_id !== req.user.id) {
      return res.status(403).json({ error: 'forbidden' });
    }
    var result = await panelService.setPrivacy({ tenantId: req.tenantId, roomId: req.params.id, isPrivate: isPrivate, gatingMode: gatingMode });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/join-requests', requireAuth, validateId, async function(req, res) {
  try {
    var ownerCheck = await db.query(
      'SELECT creator_id FROM streams WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]
    );
    if (!ownerCheck.rows[0] || ownerCheck.rows[0].creator_id !== req.user.id) {
      return res.status(403).json({ error: 'forbidden' });
    }
    var result = await db.query(
      `SELECT r.id, r.user_id, r.requested_at, u.display_name, u.avatar_url
       FROM room_join_requests r JOIN users u ON u.id = r.user_id
       WHERE r.stream_id = $1 AND r.tenant_id = $2 AND r.status = 'pending' AND u.deleted_at IS NULL ORDER BY r.requested_at`,
      [req.params.id, req.tenantId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/rooms/:id/join-requests — viewer requests to join a panel/room
router.post('/:id/join-requests', requireAuth, validateId, async function(req, res) {
  try {
    var now = new Date().toISOString();
    var body = req.body || {};
    var safeMsg = typeof body.message === 'string' ? body.message.slice(0, 500) : '';
    // Upsert — if a pending request already exists, return it
    var existing = await db.query(
      "SELECT id, status FROM room_join_requests WHERE stream_id=$1 AND user_id=$2 AND tenant_id=$3 AND status='pending' LIMIT 1",
      [req.params.id, req.user.id, req.tenantId]
    );
    if (existing.rows[0]) return res.status(200).json(existing.rows[0]);
    var result = await db.query(
      'INSERT INTO room_join_requests (stream_id, user_id, tenant_id, status, message, requested_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, status',
      [req.params.id, req.user.id, req.tenantId, 'pending', safeMsg, now]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/rooms/:id/join-requests/:requestId — viewer polls their own request status
router.get('/:id/join-requests/:requestId', requireAuth, validateId, async function(req, res) {
  if (!UUID_RE.test(req.params.requestId)) return res.status(400).json({ error: 'invalid request id' });
  try {
    var result = await db.query(
      'SELECT id, status FROM room_join_requests WHERE id=$1 AND stream_id=$2 AND user_id=$3 AND tenant_id=$4 LIMIT 1',
      [req.params.requestId, req.params.id, req.user.id, req.tenantId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/rooms/:id/join-requests/:requestId — viewer cancels their request
router.delete('/:id/join-requests/:requestId', requireAuth, validateId, async function(req, res) {
  if (!UUID_RE.test(req.params.requestId)) return res.status(400).json({ error: 'invalid request id' });
  try {
    var result = await db.query(
      "DELETE FROM room_join_requests WHERE id=$1 AND stream_id=$2 AND user_id=$3 AND tenant_id=$4 AND status='pending' RETURNING id",
      [req.params.requestId, req.params.id, req.user.id, req.tenantId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'not found or already processed' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/panel', requireAuth, validateId, async function(req, res) {
  try {
    var privacyResult = await db.query(
      'SELECT privacy, private_gating_mode, creator_id FROM streams WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]
    );
    if (!privacyResult.rows[0]) return res.status(404).json({ error: 'not found' });
    var row = privacyResult.rows[0];
    var slots = await panelService.getPanelState(req.params.id);
    var isCreator = row.creator_id === req.user.id;
    var isOccupant = slots.some(function(s) { return s.user_id === req.user.id; });
    if (!isCreator && !isOccupant) return res.status(403).json({ error: 'forbidden' });
    var gatingMode = row.privacy === 'private' ? (row.private_gating_mode || null) : null;
    res.json({ slots: slots, gatingMode: gatingMode });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
