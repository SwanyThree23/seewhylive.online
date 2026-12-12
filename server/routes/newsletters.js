'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');

var VALID_STATUSES = ['draft', 'sent', 'archived'];

// GET /api/newsletters[?community_id=]
router.get('/', requireAuth, async function(req, res) {
  try {
    var userId   = req.user.id;
    var tenantId = req.tenantId || null;
    var commId   = req.query.community_id || null;

    var params = [userId];
    var where  = 'creator_id = $1';
    if (tenantId) { params.push(tenantId); where += ' AND tenant_id = $' + params.length; }
    if (commId)   { params.push(commId);   where += ' AND community_id = $' + params.length; }

    var result = await db.query(
      'SELECT id, title, preview_text, status, source_type, sent_at, recipient_count, created_at, updated_at FROM newsletters WHERE ' +
        where + ' ORDER BY created_at DESC LIMIT 100',
      params
    );
    return res.json({ newsletters: result.rows });
  } catch (e) {
    console.error('[newsletters GET]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// POST /api/newsletters
router.post('/', requireAuth, async function(req, res) {
  try {
    var userId   = req.user.id;
    var tenantId = req.tenantId || null;
    var body     = req.body || {};

    var title       = String(body.title       || '').slice(0, 300).trim();
    var content     = String(body.content     || '').slice(0, 100000).trim();
    var previewText = String(body.preview_text|| '').slice(0, 500).trim();
    var commId      = body.community_id ? String(body.community_id).slice(0, 36) : null;
    var sourceType  = (body.source_type === 'ai_generated') ? 'ai_generated' : 'manual';

    if (!title) return res.status(400).json({ error: 'title_required' });
    if (!content) return res.status(400).json({ error: 'content_required' });

    var result = await db.query(
      'INSERT INTO newsletters (creator_id, tenant_id, community_id, title, content, preview_text, source_type, status) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,\'draft\') RETURNING id, title, status, created_at',
      [userId, tenantId, commId, title, content, previewText, sourceType]
    );
    return res.status(201).json(result.rows[0]);
  } catch (e) {
    console.error('[newsletters POST]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// PATCH /api/newsletters/:id
router.patch('/:id', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id     = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });

    var owned = await db.query('SELECT id, status FROM newsletters WHERE id = $1 AND creator_id = $2', [id, userId]);
    if (!owned.rows.length) return res.status(404).json({ error: 'not_found' });

    var body   = req.body || {};
    var fields = [];
    var params = [];

    function add(col, val) { params.push(val); fields.push(col + ' = $' + params.length); }

    if (body.title        !== undefined) add('title',        String(body.title).slice(0, 300).trim());
    if (body.content      !== undefined) add('content',      String(body.content).slice(0, 100000).trim());
    if (body.preview_text !== undefined) add('preview_text', String(body.preview_text).slice(0, 500).trim());
    if (body.status       !== undefined && VALID_STATUSES.includes(body.status)) {
      add('status', body.status);
      if (body.status === 'sent' && owned.rows[0].status !== 'sent') {
        add('sent_at', new Date().toISOString());
      }
    }
    if (!fields.length) return res.status(400).json({ error: 'no_changes' });

    add('updated_at', new Date().toISOString());
    params.push(id);
    var result = await db.query(
      'UPDATE newsletters SET ' + fields.join(', ') + ' WHERE id = $' + params.length + ' RETURNING id, title, status, updated_at',
      params
    );
    return res.json(result.rows[0]);
  } catch (e) {
    console.error('[newsletters PATCH]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

// DELETE /api/newsletters/:id
router.delete('/:id', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var id     = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' });

    var result = await db.query('DELETE FROM newsletters WHERE id = $1 AND creator_id = $2 RETURNING id', [id, userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'not_found' });
    return res.json({ ok: true });
  } catch (e) {
    console.error('[newsletters DELETE]', e.message);
    return res.status(500).json({ error: 'server_error' });
  }
});

module.exports = router;
