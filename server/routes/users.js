'use strict';
var express = require('express');
var logger = require('../lib/logger');
var router = express.Router();
var db = require('../db');
var requireAuth = require('../middleware/auth');
var { createClient } = require('@supabase/supabase-js');

var supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false }, realtime: { transport: 'ws' } }
);

// Personal fields wiped on account deletion besides name/email/avatar/bio.
var EXTRA_PII = ['profile_photo_url', 'cashapp_handle', 'paypal_handle', 'venmo_handle', 'zelle_contact',
  'chime_link', 'stream_key_encrypted', 'ingest_url'];

router.delete('/me', requireAuth, async function(req, res) {
  var userId   = req.user && req.user.id;
  var tenantId = req.tenantId;
  if (!userId) return res.status(401).json({ success: false, error: 'Not authenticated' });

  // Step 1: Fetch original row so we can roll back if Supabase auth delete fails.
  var original = null;
  try {
    var origResult = await db.pool.query(
      'SELECT display_name, email, avatar_url, bio, deleted_at FROM users WHERE id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );
    original = origResult.rows[0] || null;
  } catch (e) {
    logger.warn('[delete-account] could not fetch original row for rollback; continuing anyway');
  }

  // Step 2: Soft-delete first — anonymize PII. If this fails nothing has changed.
  var now = new Date().toISOString();
  var anonName = 'deleted_' + userId.slice(0, 8);
  try {
    var upd = await db.pool.query(
      'UPDATE users SET display_name = $1, email = NULL, avatar_url = NULL, bio = NULL, deleted_at = $2 WHERE id = $3 AND tenant_id = $4 AND deleted_at IS NULL',
      [anonName, now, userId, tenantId]
    );
    if (upd && upd.rowCount === 0) {
      return original && original.deleted_at
        ? res.json({ success: true, alreadyDeleted: true })
        : res.status(404).json({ success: false, error: 'Account not found' });
    }
  } catch (e) {
    logger.error('[delete-account] soft-delete failed: ' + e.message);
    return res.status(500).json({ success: false, error: 'Could not delete account' });
  }

  // Step 2b: Clear the other personal fields this database has (payout
  // handles, photo, stream key). Columns differ between deployments, so only
  // the ones that exist are touched; a failure here doesn't stop deletion.
  try {
    var have = await db.pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = ANY($1)",
      [EXTRA_PII]
    );
    var cols = have.rows.map(function(r) { return r.column_name; }).filter(function(c) { return EXTRA_PII.indexOf(c) >= 0; });
    if (cols.length) {
      await db.pool.query(
        'UPDATE users SET ' + cols.map(function(c) { return c + ' = NULL'; }).join(', ') + ' WHERE id = $1 AND tenant_id = $2',
        [userId, tenantId]
      );
    }
  } catch (e) {
    logger.warn('[delete-account] extra fields not cleared: ' + e.message);
  }

  // Step 3: Revoke Supabase auth. If this fails, roll back the soft-delete so
  // the user's data is restored and they can retry.
  try {
    var delResult = await supabaseAdmin.auth.admin.deleteUser(userId);
    // Accounts made by an agency or with a password may have no Supabase
    // sign-in at all: nothing to revoke, so the deletion stands.
    if (delResult.error && !(delResult.error.status === 404 || /not.?found/i.test(String(delResult.error.message || '')))) throw delResult.error;
  } catch (e) {
    logger.error('[delete-account] supabase auth delete failed userId=%s err=%s', userId, e.message);
    if (original) {
      try {
        await db.pool.query(
          'UPDATE users SET display_name = $1, email = $2, avatar_url = $3, bio = $4, deleted_at = $5 WHERE id = $6 AND tenant_id = $7',
          [original.display_name, original.email, original.avatar_url, original.bio, original.deleted_at, userId, tenantId]
        );
      } catch (rbErr) {
        logger.error('[delete-account] rollback failed userId=%s — data anonymized but auth still active', userId, rbErr.message);
      }
    }
    return res.status(500).json({ success: false, error: 'Could not delete account' });
  }

  return res.json({ success: true });
});

// GET /api/users/search?q=<term> — search users by display_name (public, no auth)
router.get('/search', async function(req, res) {
  var q = String(req.query.q || '').trim().slice(0, 64);
  if (!q || q.length < 2) return res.json({ users: [] });
  try {
    var result = await db.pool.query(
      "SELECT id, display_name, avatar_url, account_type FROM users WHERE display_name ILIKE $1 AND tenant_id = $2 AND deleted_at IS NULL LIMIT 20",
      ['%' + q + '%', req.tenantId]
    );
    return res.json({ users: result.rows.map(function(u) {
      return { id: u.id, displayName: u.display_name, avatarUrl: u.avatar_url, accountType: u.account_type };
    }) });
  } catch (e) {
    return res.status(500).json({ users: [] });
  }
});

// GET /api/users/creators — recent/active creators (public, no auth). Only people
// who have streamed: viewers' accounts are never listed as creators.
router.get('/creators', async function(req, res) {
  try {
    var result = await db.pool.query(
      "SELECT u.id, u.display_name, u.avatar_url, u.account_type, COUNT(s.id) AS stream_count FROM users u LEFT JOIN streams s ON s.creator_id = u.id WHERE u.tenant_id = $1 AND u.deleted_at IS NULL GROUP BY u.id HAVING COUNT(s.id) > 0 ORDER BY stream_count DESC LIMIT 30",
      [req.tenantId]
    );
    return res.json({ creators: result.rows.map(function(u) {
      return { id: u.id, displayName: u.display_name, avatarUrl: u.avatar_url, accountType: u.account_type, streamCount: parseInt(u.stream_count, 10) || 0 };
    }) });
  } catch (e) {
    return res.status(500).json({ creators: [] });
  }
});

// GET /api/users/me — authenticated user's own profile (served by index.js using SQLite user_profiles).
// This stub runs first to prevent /:username from capturing 'me' as a username.
router.get('/me', requireAuth, function(req, res, next) {
  return next('router');
});

// GET /api/users/:username — public profile by username (must be after all fixed-path /api/users/* routes)
router.get('/:username', async function(req, res) {
  var username = String(req.params.username || '').trim().slice(0, 64);
  if (!username) return res.status(400).json({ error: 'username required' });
  try {
    var result = await db.pool.query(
      "SELECT u.id, u.display_name, u.avatar_url, u.account_type, u.bio, u.created_at, u.follower_count, COUNT(s.id) AS stream_count FROM users u LEFT JOIN streams s ON s.creator_id = u.id WHERE u.display_name ILIKE $1 AND u.tenant_id = $2 AND u.deleted_at IS NULL GROUP BY u.id LIMIT 1",
      [username, req.tenantId]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'not found' });
    var u = result.rows[0];
    return res.json({
      id:            u.id,
      username:      u.display_name,
      displayName:   u.display_name,
      avatarUrl:     u.avatar_url || null,
      accountType:   u.account_type || 'standard',
      bio:           u.bio || '',
      streamCount:   parseInt(u.stream_count, 10) || 0,
      followerCount: parseInt(u.follower_count, 10) || 0,
      createdAt:     u.created_at
    });
  } catch (e) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
