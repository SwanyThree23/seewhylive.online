'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');
var logger = require('../lib/logger');
var crypto = require('crypto');

// All agency routes require owner or admin
function requireOwner(req, res, next) {
  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'owner or admin required' });
  }
  next();
}

// GET /api/agency/creators — list all users in this tenant with their live status and revenue
router.get('/creators', requireAuth, requireOwner, async function(req, res) {
  try {
    var tenantId = req.tenantId;

    var result = await db.query(
      `SELECT
         u.id, u.username, u.display_name, u.avatar_emoji, u.role,
         u.created_at,
         COALESCE(SUM(sc.amount_cents), 0)::int AS revenue_cents,
         COUNT(DISTINCT sc.id)::int             AS tip_count
       FROM users u
       LEFT JOIN super_chats sc ON sc.creator_id = u.id
         AND sc.created_at > NOW() - INTERVAL '30 days'
       WHERE u.tenant_id = $1
         AND u.account_type NOT IN ('owner')
         AND u.deleted_at IS NULL
       GROUP BY u.id
       ORDER BY revenue_cents DESC, u.created_at DESC
       LIMIT 200`,
      [tenantId]
    );

    // Check live status via active_rooms (best-effort)
    var liveResult = await db.query(
      'SELECT host_id FROM streams WHERE tenant_id = $1 AND ended_at IS NULL AND started_at IS NOT NULL',
      [tenantId]
    ).catch(function() { return { rows: [] }; });
    var liveSet = new Set(liveResult.rows.map(function(r) { return r.host_id; }));

    var now = Date.now();
    var creators = result.rows.map(function(u) {
      var joinedMs = u.created_at ? new Date(u.created_at).getTime() : now;
      var days = Math.floor((now - joinedMs) / 86400000);
      var joined_ago = days < 1 ? 'today' : days < 30 ? days + 'd ago' : Math.floor(days / 30) + 'mo ago';
      return {
        id: u.id,
        username: u.username,
        display_name: u.display_name || u.username,
        avatar_emoji: u.avatar_emoji || null,
        role: u.role,
        joined_ago: joined_ago,
        is_live: liveSet.has(u.id),
        revenue_cents: u.revenue_cents,
        tip_count: u.tip_count,
        total_viewers: 0,
      };
    });

    res.json(creators);
  } catch (err) {
    logger.error('GET /agency/creators error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// GET /api/agency/analytics — aggregate stats for the whole tenant
router.get('/analytics', requireAuth, requireOwner, async function(req, res) {
  try {
    var tenantId = req.tenantId;

    var revenueResult = await db.query(
      `SELECT COALESCE(SUM(amount_cents), 0)::int AS total_revenue_cents
       FROM super_chats
       WHERE tenant_id = $1 AND created_at > NOW() - INTERVAL '30 days'`,
      [tenantId]
    ).catch(function() { return { rows: [{ total_revenue_cents: 0 }] }; });

    var creatorCount = await db.query(
      'SELECT COUNT(*)::int AS n FROM users WHERE tenant_id = $1 AND deleted_at IS NULL',
      [tenantId]
    ).catch(function() { return { rows: [{ n: 0 }] }; });

    var liveCount = await db.query(
      'SELECT COUNT(*)::int AS n FROM streams WHERE tenant_id = $1 AND ended_at IS NULL AND started_at IS NOT NULL',
      [tenantId]
    ).catch(function() { return { rows: [{ n: 0 }] }; });

    res.json({
      total_revenue_cents: revenueResult.rows[0].total_revenue_cents,
      creator_count: creatorCount.rows[0].n,
      live_count: liveCount.rows[0].n,
      total_viewers: 0,
      total_watch_hours: 0,
    });
  } catch (err) {
    logger.error('GET /agency/analytics error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// POST /api/agency/invite — send an invitation to join this tenant
router.post('/invite', requireAuth, requireOwner, async function(req, res) {
  var body = req.body || {};
  var email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  var role  = ['host', 'cohost', 'viewer'].includes(body.role) ? body.role : 'host';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'valid email required' });
  }

  try {
    var tenantId = req.tenantId;
    var inviteId = crypto.randomUUID();
    var token    = crypto.randomBytes(32).toString('hex');
    var expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // Store invite in postgres (best-effort — table may not exist in every deploy)
    await db.query(
      `INSERT INTO team_invites (id, tenant_id, email, role, token, invited_by, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (tenant_id, email) DO UPDATE
         SET role = EXCLUDED.role, token = EXCLUDED.token, expires_at = EXCLUDED.expires_at, invited_by = EXCLUDED.invited_by`,
      [inviteId, tenantId, email, role, token, req.user.id, expiresAt]
    );

    // In production this would trigger an email (n8n webhook or nodemailer).
    // For now we return the invite link so the owner can share it manually.
    var origin = process.env.FRONTEND_ORIGIN || 'https://seewhylive.online';
    var inviteUrl = origin + '/accept-invite?token=' + token;

    res.json({ ok: true, invite_url: inviteUrl, email: email, role: role });
  } catch (err) {
    logger.error('POST /agency/invite error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

module.exports = router;
