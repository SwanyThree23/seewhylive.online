'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');

var VALID_STATUSES = ['draft', 'scheduled', 'published', 'archived'];

// GET /api/content-library
router.get('/', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var tenantId = req.tenantId || null;
    var params = [userId];
    var where = 'creator_id = $1';
    if (tenantId) { params.push(tenantId); where += ' AND tenant_id = $' + params.length; }
    var result = await db.query(
      'SELECT id, content_type, platform, tone, input_prompt, output_content, scheduled_status, scheduled_for, created_at FROM content_library WHERE ' + where + ' ORDER BY created_at DESC LIMIT 200',
      params
    );
    return res.json(result.rows);
  } catch (e) {
    console.error('[content-library GET]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// POST /api/content-library
router.post('/', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var tenantId = req.tenantId || null;
    var body = req.body || {};
    var contentType    = String(body.content_type    || 'post').slice(0, 60);
    var platform       = String(body.platform        || 'general').slice(0, 60);
    var tone           = String(body.tone            || 'casual').slice(0, 60);
    var inputPrompt    = String(body.input_prompt    || '').slice(0, 2000);
    var outputContent  = String(body.output_content  || '').slice(0, 50000);
    var status         = VALID_STATUSES.includes(body.scheduled_status) ? body.scheduled_status : 'draft';

    if (!outputContent.trim()) return res.status(400).json({ error: 'output_content_required' });

    var result = await db.query(
      'INSERT INTO content_library (creator_id, tenant_id, content_type, platform, tone, input_prompt, output_content, scheduled_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, content_type, platform, scheduled_status, created_at',
      [userId, tenantId, contentType, platform, tone, inputPrompt, outputContent, status]
    );
    return res.status(201).json(result.rows[0]);
  } catch (e) {
    console.error('[content-library POST]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// PATCH /api/content-library/:id/schedule
router.patch('/:id/schedule', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });

    var owned = await db.query('SELECT id FROM content_library WHERE id = $1 AND creator_id = $2', [id, userId]);
    if (!owned.rows.length) return res.status(404).json({ error: 'not_found' });

    var body = req.body || {};
    var scheduledFor = body.scheduled_for ? new Date(body.scheduled_for).toISOString() : null;

    var result = await db.query(
      'UPDATE content_library SET scheduled_for = $1, scheduled_status = $2, updated_at = NOW() WHERE id = $3 RETURNING id, scheduled_for, scheduled_status',
      [scheduledFor, scheduledFor ? 'scheduled' : 'draft', id]
    );
    return res.json(result.rows[0]);
  } catch (e) {
    console.error('[content-library/:id/schedule PATCH]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// DELETE /api/content-library/:id
router.delete('/:id', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });
    var result = await db.query('DELETE FROM content_library WHERE id = $1 AND creator_id = $2 RETURNING id', [id, userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'not_found' });
    return res.json({ ok: true });
  } catch (e) {
    console.error('[content-library DELETE]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

module.exports = router;
