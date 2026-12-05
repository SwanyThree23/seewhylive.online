'use strict';
var express = require('express');
var logger = require('../lib/logger');
var { createClient } = require('@supabase/supabase-js');
var { rateLimit } = require('express-rate-limit');
var ws = require('ws');
var jwt = require('jsonwebtoken');
var router = express.Router();
var db = require('../db');

var supabaseAuth = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY,
  { realtime: { transport: ws } }
);

var loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many login attempts — please wait 15 minutes.' },
});

async function claimOwnershipIfEligible(tenantId, userId, email) {
  var client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    var tenantRes = await client.query(
      'SELECT owner_id, owner_email FROM tenants WHERE id = $1 FOR UPDATE',
      [tenantId]
    );
    var tenant = tenantRes.rows[0];
    var eligible = tenant && !tenant.owner_id && tenant.owner_email &&
      tenant.owner_email.toLowerCase() === email.toLowerCase();

    if (!eligible) {
      await client.query('ROLLBACK');
      return null;
    }

    var userRes = await client.query(
      `INSERT INTO users (id, tenant_id, email, account_type, display_name)
       VALUES ($1, $2, $3, 'owner', $4)
       ON CONFLICT (id) DO NOTHING
       RETURNING account_type`,
      [userId, tenantId, email, email.split('@')[0]]
    );

    await client.query(
      'UPDATE tenants SET owner_id = $1, owner_email = NULL WHERE id = $2',
      [userId, tenantId]
    );

    await client.query('COMMIT');
    // If the INSERT was skipped (user already exists with a different role), don't grant owner.
    return userRes.rows[0] || null;
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error('[login] ownership claim failed', err.message);
    return null;
  } finally {
    client.release();
  }
}

router.post('/login', loginRateLimit, async function(req, res) {
  try {
    var email    = String(req.body.email    || '').slice(0, 254).trim();
    var password = String(req.body.password || '').slice(0, 1000);
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    var authResult = await supabaseAuth.auth.signInWithPassword({ email: email, password: password });
    if (authResult.error) {
      return res.status(401).json({ error: authResult.error.message });
    }

    var user = authResult.data.user;

    var profileResult = await db.query(
      'SELECT account_type, deleted_at FROM users WHERE id = $1 AND tenant_id = $2',
      [user.id, req.tenantId]
    );

    var finalProfile = profileResult.rows[0] || null;
    if (finalProfile && finalProfile.deleted_at) {
      return res.status(403).json({ error: 'This account has been deleted' });
    }
    if (!finalProfile) {
      finalProfile = await claimOwnershipIfEligible(req.tenantId, user.id, email);
    }
    if (!finalProfile) {
      return res.status(403).json({ error: 'This account is not registered on this dashboard' });
    }

    var role = finalProfile.account_type || 'standard';

    return res.json({
      token: jwt.sign(
        { userId: user.id, role: role, tenantId: req.tenantId },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
      ),
      role: role,
      userId: user.id,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/register', loginRateLimit, async function(req, res) {
  try {
    var email    = String(req.body.email    || '').slice(0, 254).trim();
    var password = String(req.body.password || '').slice(0, 1000);
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }
    var signUpResult = await supabaseAuth.auth.signUp({ email: email, password: password });
    if (signUpResult.error) {
      return res.status(400).json({ error: signUpResult.error.message });
    }
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[register]', err.message);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/forgot-password', loginRateLimit, async function(req, res) {
  try {
    var email = String(req.body.email || '').slice(0, 254).trim();
    if (!email) return res.status(400).json({ error: 'Email required' });
    await supabaseAuth.auth.resetPasswordForEmail(email);
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[forgot-password]', err.message);
    return res.json({ ok: true }); // Don't leak whether email exists
  }
});

router.post('/reset-password', loginRateLimit, async function(req, res) {
  try {
    var resetToken  = String(req.body.resetToken  || '');
    var newPassword = String(req.body.newPassword || '').slice(0, 1000);
    if (!resetToken || !newPassword) {
      return res.status(400).json({ error: 'Reset token and new password required' });
    }
    var result = await supabaseAuth.auth.updateUser({ password: newPassword });
    if (result.error) {
      return res.status(400).json({ error: result.error.message });
    }
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[reset-password]', err.message);
    return res.status(500).json({ error: 'Password reset failed' });
  }
});

router.post('/verify-otp', loginRateLimit, async function(req, res) {
  try {
    var email = String(req.body.email || '').slice(0, 254).trim().toLowerCase();
    var token = String(req.body.token || '').trim();
    if (!email || !token) return res.status(400).json({ error: 'email and token are required' });
    var result = await supabaseAuth.auth.verifyOtp({ email: email, token: token, type: 'email' });
    if (result.error) return res.status(400).json({ error: result.error.message });
    var session = result.data && result.data.session;
    var accessToken = session && session.access_token;
    if (!accessToken) return res.status(400).json({ error: 'Verification succeeded but no session returned' });
    return res.json({ ok: true, access_token: accessToken });
  } catch (err) {
    logger.error('[verify-otp]', err.message);
    return res.status(500).json({ error: 'Verification failed' });
  }
});

router.post('/resend-otp', loginRateLimit, async function(req, res) {
  try {
    var email = String(req.body.email || '').slice(0, 254).trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'email is required' });
    var result = await supabaseAuth.auth.resend({ type: 'signup', email: email });
    if (result.error) return res.status(400).json({ error: result.error.message });
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[resend-otp]', err.message);
    return res.status(500).json({ error: 'Failed to resend code' });
  }
});

module.exports = router;
