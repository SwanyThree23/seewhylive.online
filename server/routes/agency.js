'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');
var logger = require('../lib/logger');
var crypto = require('crypto');
var notifications = require('../notifications');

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

    var origin = process.env.FRONTEND_ORIGIN || 'https://seewhylive.online';
    var inviteUrl = origin + '/accept-invite?token=' + token;

    // Fetch tenant name and inviter display name for the email
    var tenantRow = await db.query('SELECT name FROM tenants WHERE id = $1', [tenantId])
      .catch(function() { return { rows: [] }; });
    var inviterRow = await db.query('SELECT display_name, username FROM users WHERE id = $1', [req.user.id])
      .catch(function() { return { rows: [] }; });
    var tenantName = (tenantRow.rows[0] && tenantRow.rows[0].name) || 'SeeWhy LIVE';
    var inviterName = (inviterRow.rows[0] && (inviterRow.rows[0].display_name || inviterRow.rows[0].username)) || 'Your team owner';

    // Fire-and-forget — email failure must not block the API response
    notifications.sendTeamInviteEmail(email, {
      tenantName: tenantName,
      inviterName: inviterName,
      role: role,
      inviteUrl: inviteUrl,
    }).catch(function(e) { logger.warn('invite email failed', { err: e.message }); });

    res.json({ ok: true, invite_url: inviteUrl, email: email, role: role });
  } catch (err) {
    logger.error('POST /agency/invite error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// GET /api/agency/invite/validate?token= — preview invite before accepting (unauthenticated)
router.get('/invite/validate', async function(req, res) {
  var token = String(req.query.token || '');
  if (!token || token.length !== 64) return res.status(400).json({ error: 'invalid token' });
  try {
    var result = await db.query(
      `SELECT ti.id, ti.email, ti.role, ti.expires_at, ti.accepted_at,
              t.name AS tenant_name, t.subdomain, t.theme_config,
              u.display_name AS inviter_name
       FROM team_invites ti
       JOIN tenants t ON t.id = ti.tenant_id
       LEFT JOIN users u ON u.id = ti.invited_by
       WHERE ti.token = $1`,
      [token]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'invite not found or expired' });
    var row = result.rows[0];
    if (row.accepted_at) return res.status(410).json({ error: 'invite already used' });
    if (new Date(row.expires_at) < new Date()) return res.status(410).json({ error: 'invite expired' });
    res.json({
      valid: true,
      email: row.email,
      role: row.role,
      tenant_name: row.tenant_name,
      subdomain: row.subdomain,
      theme_config: row.theme_config || {},
      inviter_name: row.inviter_name || 'Team owner',
    });
  } catch (err) {
    logger.error('GET /agency/invite/validate error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// POST /api/agency/invite/accept — redeem token and create/join account
router.post('/invite/accept', async function(req, res) {
  var body = req.body || {};
  var token    = typeof body.token === 'string' ? body.token.trim() : '';
  var password = typeof body.password === 'string' ? body.password : '';
  var username = typeof body.username === 'string' ? body.username.trim() : '';

  if (!token || token.length !== 64) return res.status(400).json({ error: 'invalid token' });
  if (!username || username.length < 3) return res.status(400).json({ error: 'username required (min 3 chars)' });
  if (!password || password.length < 8) return res.status(400).json({ error: 'password required (min 8 chars)' });

  try {
    var result = await db.query(
      `SELECT ti.*, t.id AS tenant_id_fk, t.subdomain
       FROM team_invites ti
       JOIN tenants t ON t.id = ti.tenant_id
       WHERE ti.token = $1`,
      [token]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'invite not found' });
    var invite = result.rows[0];
    if (invite.accepted_at) return res.status(410).json({ error: 'invite already used' });
    if (new Date(invite.expires_at) < new Date()) return res.status(410).json({ error: 'invite expired' });

    var bcrypt = require('bcryptjs');
    var jwt    = require('jsonwebtoken');
    var hash   = await bcrypt.hash(password, 12);
    var userId = require('crypto').randomUUID();

    // Upsert: if the email already has an account, update their tenant and role
    var existing = await db.query('SELECT id FROM users WHERE email = $1', [invite.email]);
    if (existing.rows.length) {
      userId = existing.rows[0].id;
      await db.query(
        'UPDATE users SET tenant_id = $1, role = $2, account_type = $3 WHERE id = $4',
        [invite.tenant_id_fk, invite.role, invite.role, userId]
      );
    } else {
      var un = username.replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'user' + userId.slice(0, 6);
      await db.query(
        `INSERT INTO users (id, tenant_id, email, username, display_name, password_hash, role, account_type, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [userId, invite.tenant_id_fk, invite.email, un, un, hash, invite.role, invite.role]
      );
    }

    // Mark invite as accepted
    await db.query('UPDATE team_invites SET accepted_at = NOW(), accepted_by = $1 WHERE id = $2', [userId, invite.id]);

    var jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) return res.status(500).json({ error: 'server misconfigured' });
    var authToken = jwt.sign({ id: userId, userId: userId, role: invite.role }, jwtSecret, { expiresIn: '30d' });

    res.json({ ok: true, token: authToken, userId: userId, role: invite.role, subdomain: invite.subdomain });
  } catch (err) {
    logger.error('POST /agency/invite/accept error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

module.exports = router;
