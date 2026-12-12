'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');
var logger = require('../lib/logger');
var crypto = require('crypto');
var notifications = require('../notifications');

// All agency routes require the owner or an admin of THIS workspace (checked in the database).
var access = require('../lib/workspaceAccess').create({ db: db });
var requireOwner = access.requireManager;

var TEAM_DAYS = 30;
function statsOf(req) { return (req.app && req.app.locals && req.app.locals.broadcastStats) || null; }
function teamSince() { return Date.now() - TEAM_DAYS * 86400000; }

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

    var stats = statsOf(req);
    var ids = result.rows.map(function(u) { return String(u.id); });
    var totals = stats ? stats.teamTotals(ids, teamSince()) : {};
    var liveNow = stats ? stats.liveHosts(ids) : {};

    var now = Date.now();
    var creators = result.rows.map(function(u) {
      var t = totals[String(u.id)] || {};
      var l = liveNow[String(u.id)] || null;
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
        is_live: liveSet.has(u.id) || !!l,
        watching_now: l ? l.watchingNow : 0,
        revenue_cents: u.revenue_cents,
        tip_count: u.tip_count,
        total_viewers: t.viewers || 0,
        watch_hours: t.watchHours || 0,
        broadcasts: t.broadcasts || 0,
        avg_peak: t.avgPeak || 0,
        last_live_at: t.lastLiveAt || null,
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

    var viewers = 0, watchHours = 0, broadcasts = 0, liveFromStats = 0;
    var stats = statsOf(req);
    if (stats) {
      var members = await db.query(
        'SELECT id FROM users WHERE tenant_id = $1 AND deleted_at IS NULL LIMIT 500', [tenantId]
      ).catch(function() { return { rows: [] }; });
      var ids = members.rows.map(function(r) { return String(r.id); });
      var totals = stats.teamTotals(ids, teamSince());
      Object.keys(totals).forEach(function(k) {
        viewers += totals[k].viewers; watchHours += totals[k].watchHours; broadcasts += totals[k].broadcasts;
      });
      liveFromStats = Object.keys(stats.liveHosts(ids)).length;
    }

    res.json({
      total_revenue_cents: revenueResult.rows[0].total_revenue_cents,
      creator_count: creatorCount.rows[0].n,
      live_count: Math.max(liveCount.rows[0].n, liveFromStats),
      total_viewers: viewers,
      total_watch_hours: Math.round(watchHours * 10) / 10,
      total_broadcasts: broadcasts,
      period_days: TEAM_DAYS,
    });
  } catch (err) {
    logger.error('GET /agency/analytics error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// GET /api/agency/live — every creator in this workspace who is live right now, for the team wall.
router.get('/live', requireAuth, requireOwner, async function(req, res) {
  try {
    var stats = statsOf(req);
    if (!stats) return res.json({ channels: [] });
    var result = await db.query(
      `SELECT id, username, display_name, avatar_emoji FROM users
       WHERE tenant_id = $1 AND deleted_at IS NULL LIMIT 500`,
      [req.tenantId]
    );
    var byId = {};
    result.rows.forEach(function(u) { byId[String(u.id)] = u; });
    var live = stats.liveHosts(Object.keys(byId));
    var channels = Object.keys(live).map(function(id) {
      var u = byId[id], l = live[id];
      return {
        id: id,
        username: u.username,
        display_name: u.display_name || u.username,
        avatar_emoji: u.avatar_emoji || null,
        title: l.title,
        started_at: l.startedAt,
        duration_sec: l.durationSec,
        watching_now: l.watchingNow,
        peak_viewers: l.peakViewers,
        unique_viewers: l.uniqueViewers,
        chat_messages: l.chatMessages,
        samples: l.samples,
      };
    }).sort(function(a, b) { return b.watching_now - a.watching_now; });
    res.set('Cache-Control', 'no-store');
    res.json({ channels: channels });
  } catch (err) {
    logger.error('GET /agency/live error', { err: err.message });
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
//
// An invite for an email that already has an account can only be accepted by
// that account, signed in (Authorization: Bearer). Otherwise whoever holds the
// link (the inviter gets it back from POST /invite) could take the account over.
var PROTECTED_ROLES = ['owner', 'admin', 'superadmin'];

function signedInUserId(req) {
  var h = String(req.get('authorization') || '');
  var m = /^Bearer\s+(.+)$/i.exec(h);
  if (!m || !process.env.JWT_SECRET) return null;
  try {
    var d = require('jsonwebtoken').verify(m[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    return String(d.userId || d.sub || d.id || '') || null;
  } catch (e) { return null; }
}

router.post('/invite/accept', async function(req, res) {
  var body = req.body || {};
  var token    = typeof body.token === 'string' ? body.token.trim() : '';
  var password = typeof body.password === 'string' ? body.password : '';
  var username = typeof body.username === 'string' ? body.username.trim() : '';

  if (!token || token.length !== 64) return res.status(400).json({ error: 'invalid token' });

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

    var jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) return res.status(500).json({ error: 'server misconfigured' });

    var existing = await db.query('SELECT id, role FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL', [invite.email]);
    var userId, role = invite.role;

    if (existing.rows.length) {
      // Existing account: only that account, signed in, may accept.
      userId = String(existing.rows[0].id);
      if (signedInUserId(req) !== userId) {
        return res.status(409).json({ error: 'This email already has a SeeWhy account. Sign in to it, then open the invite link again.', signInRequired: true });
      }
      if (!(await claim(invite.id))) return res.status(410).json({ error: 'invite already used' });
      // Never lower an owner's or admin's role by accepting an invite.
      if (PROTECTED_ROLES.indexOf(String(existing.rows[0].role)) !== -1) role = existing.rows[0].role;
      await db.query('UPDATE users SET tenant_id = $1, role = $2, account_type = $3 WHERE id = $4', [invite.tenant_id_fk, role, role, userId]);
    } else {
      if (!username || username.length < 3) return res.status(400).json({ error: 'username required (min 3 chars)' });
      if (!password || password.length < 8) return res.status(400).json({ error: 'password required (min 8 chars)' });
      if (!(await claim(invite.id))) return res.status(410).json({ error: 'invite already used' });
      var hash = await require('bcrypt').hash(password, 12);
      userId = require('crypto').randomUUID();
      var un = username.replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'user' + userId.slice(0, 6);
      await db.query(
        `INSERT INTO users (id, tenant_id, email, username, display_name, password_hash, role, account_type, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [userId, invite.tenant_id_fk, invite.email, un, un, hash, role, role]
      );
    }

    await db.query('UPDATE team_invites SET accepted_by = $1 WHERE id = $2', [userId, invite.id]);
    // Scope the session to the workspace that invited them, like routes/login.js
    // does: middleware/auth only rejects a token used on another workspace when
    // the token names one. 7 days, as at login.
    var authToken = require('jsonwebtoken').sign({ id: userId, userId: userId, role: role, tenantId: invite.tenant_id_fk }, jwtSecret, { expiresIn: '7d' });
    res.json({ ok: true, token: authToken, userId: userId, role: role, subdomain: invite.subdomain });
  } catch (err) {
    logger.error('POST /agency/invite/accept error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// Mark an invite used before acting on it, so one link cannot be redeemed twice
// by two requests racing each other.
async function claim(inviteId) {
  var r = await db.query('UPDATE team_invites SET accepted_at = NOW() WHERE id = $1 AND accepted_at IS NULL', [inviteId]);
  return r && r.rowCount === 1;
}

module.exports = router;
