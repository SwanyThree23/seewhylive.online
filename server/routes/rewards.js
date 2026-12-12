'use strict';
var express = require('express');
var logger = require('../lib/logger');
var router = express.Router();
var { rateLimit } = require('express-rate-limit');
var rewardsService = require('../services/rewardsService');
var requireAuth    = require('../middleware/auth');
var requireRole    = requireAuth.requireRole;
var requireOwnerOrSelf = requireAuth.requireOwnerOrSelf;
var pgDb = require('../db');

var challengeCompleteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many completion attempts — please slow down.' },
});

router.get('/leaderboard', requireAuth, async function(req, res) {
  try {
    var period = req.query.period === 'weekly' ? 'weekly' : 'alltime';
    var rows = await rewardsService.getLeaderboard(period, req.tenantId);

    var userIds = rows.map(function(r) { return r.user_id; }).filter(Boolean);
    var nameMap = {};
    if (userIds.length > 0 && pgDb.isPgUp()) {
      try {
        var result = await pgDb.pool.query(
          'SELECT id, display_name FROM users WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL',
          [userIds]
        );
        result.rows.forEach(function(u) { if (u.display_name) nameMap[u.id] = u.display_name; });
      } catch (_e) {}
    }

    var data = rows.map(function(r) {
      return {
        user_id: r.user_id,
        display_name: nameMap[r.user_id] || null,
        total_points: r.total_points || r.points || 0,
        level: r.level || 1,
      };
    });
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

var REWARDS_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/me', requireAuth, async function(req, res) {
  try {
    var data = await rewardsService.getUserPoints(req.user.id, req.tenantId);
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Loyalty points summary for the calling user
router.get('/my-points', requireAuth, async function(req, res) {
  try {
    var data = await rewardsService.getUserPoints(req.user.id, req.tenantId);
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/me/:userId', requireAuth, requireOwnerOrSelf('userId'), async function(req, res) {
  if (!REWARDS_UUID_RE.test(req.params.userId)) return res.status(400).json({ error: 'invalid userId' });
  try {
    var data = await rewardsService.getUserPoints(req.params.userId, req.tenantId);
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/tiers', requireAuth, async function(req, res) {
  try {
    var data = await rewardsService.getTiers(req.tenantId);
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/challenges', requireAuth, async function(req, res) {
  try {
    var data = await rewardsService.getActiveChallenges(req.tenantId);
    res.json(data);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/challenges/:id/complete', requireAuth, challengeCompleteRateLimit, async function(req, res) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) return res.status(400).json({ error: 'invalid challenge id' });
  try {
    var result = await rewardsService.completeChallenge(req.user.id, req.params.id, req.tenantId);
    res.json(result);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    var USER_ERRS = ['challenge is not active', 'challenge has expired'];
    var isUserErr = USER_ERRS.includes(err.message);
    res.status(isUserErr ? 400 : 500).json({ error: isUserErr ? err.message : 'Internal server error' });
  }
});

router.get('/my-tier', requireAuth, async function(req, res) {
  try {
    var data = await rewardsService.getSelectedTier(req.user.id, req.tenantId);
    res.json({ tier: data });
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

var redeemRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return req.user ? req.user.id : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many redemption attempts — please slow down.' },
});

// POST /rewards/redeem — spend points on a reward
router.post('/redeem', requireAuth, redeemRateLimit, async function(req, res) {
  var body = req.body || {};
  var rewardId   = typeof body.reward_id === 'string' ? body.reward_id.trim().slice(0, 64) : '';
  var pointsCost = parseInt(body.points_cost, 10);

  if (!rewardId) return res.status(400).json({ error: 'reward_id required' });
  if (isNaN(pointsCost) || pointsCost < 1) return res.status(400).json({ error: 'points_cost must be a positive integer' });

  var userId   = req.user.id;
  var tenantId = req.tenantId || null;

  try {
    // Check current points balance
    var balanceResult = await pgDb.query(
      'SELECT total_points FROM user_loyalty WHERE user_id = $1',
      [userId]
    );
    var currentPoints = balanceResult.rows.length ? (balanceResult.rows[0].total_points || 0) : 0;
    if (currentPoints < pointsCost) {
      return res.status(422).json({ error: 'insufficient points', current: currentPoints, required: pointsCost });
    }

    // Deduct points via a negative loyalty_point_events entry
    if (tenantId) {
      await pgDb.query(
        'INSERT INTO loyalty_point_events (user_id, tenant_id, points, source, source_id) VALUES ($1, $2, $3, $4, $5)',
        [userId, tenantId, -pointsCost, 'redeem', rewardId]
      );
    } else {
      await pgDb.query(
        'INSERT INTO loyalty_point_events (user_id, points, source, source_id) VALUES ($1, $2, $3, $4)',
        [userId, -pointsCost, 'redeem', rewardId]
      );
    }

    // Update user_loyalty total
    await pgDb.query(
      'UPDATE user_loyalty SET total_points = GREATEST(0, total_points - $1), updated_at = NOW() WHERE user_id = $2',
      [pointsCost, userId]
    );

    // Record redemption
    var redemptionResult = await pgDb.query(
      'INSERT INTO reward_redemptions (user_id, tenant_id, reward_id, points_cost, status, created_at) VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING id',
      [userId, tenantId, rewardId, pointsCost, 'pending']
    );

    res.json({
      ok: true,
      redemption_id: redemptionResult.rows[0].id,
      points_spent: pointsCost,
      new_balance: Math.max(0, currentPoints - pointsCost),
    });
  } catch (err) {
    logger.error('[POST /rewards/redeem]', { err: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/my-tier', requireAuth, async function(req, res) {
  try {
    var tierId = req.body && req.body.tierId;
    var data = await rewardsService.setSelectedTier(req.user.id, tierId, req.tenantId);
    res.json({ tier: data });
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    var msg = err && err.message;
    var isUserErr = msg === 'invalid tier id' || msg === 'tierId is required';
    res.status(isUserErr ? 400 : 500).json({ error: isUserErr ? msg : 'Internal server error' });
  }
});

module.exports = router;
