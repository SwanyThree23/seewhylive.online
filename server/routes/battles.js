'use strict';
var express = require('express');
var logger = require('../lib/logger');
var router = express.Router();
var battleService = require('../services/battleService');
var requireAuth   = require('../middleware/auth');
var db            = require('../db');
var { rateLimit } = require('express-rate-limit');

var VALID_GIFT_CENTS = new Set([100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]);

var battleVoteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many vote requests — please slow down.' },
});

var battleCreateRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many challenge requests — please slow down.' },
});

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validateId(req, res, next) {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'invalid battle id' });
  next();
}

router.post('/', requireAuth, battleCreateRateLimit, async function(req, res) {
  try {
    var defenderId = req.body.defenderId;
    var roomId = req.body.roomId;
    if (!UUID_RE.test(defenderId)) return res.status(400).json({ error: 'invalid defenderId' });
    if (defenderId === req.user.id) return res.status(400).json({ error: 'cannot challenge yourself' });
    if (roomId && !UUID_RE.test(roomId)) return res.status(400).json({ error: 'invalid roomId' });
    var challengerName = String(req.body.challengerName || '').slice(0, 80);
    var defenderName   = String(req.body.defenderName  || '').slice(0, 80);
    var rawDuration = Math.floor(Number(req.body.durationMinutes) || 5);
    var durationMinutes = Math.min(Math.max(rawDuration, 1), 60);
    var battle = await battleService.createChallenge({
      tenantId: req.tenantId,
      challengerId: req.user.id,
      defenderId: defenderId,
      challengerName: challengerName,
      defenderName: defenderName,
      roomId: roomId,
      durationMinutes: durationMinutes,
    });
    res.status(201).json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    var isUserErr = err.status === 409 || err.status === 400;
    res.status(isUserErr ? err.status : 500).json({ error: isUserErr ? err.message : 'Internal server error' });
  }
});

router.post('/:id/accept', requireAuth, validateId, async function(req, res) {
  try {
    var existing = await battleService.getBattle(req.params.id, req.tenantId);
    if (!existing) return res.status(404).json({ error: 'battle not found' });
    if (existing.defender_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    var roomId = req.body.roomId;
    if (roomId && !UUID_RE.test(roomId)) return res.status(400).json({ error: 'invalid roomId' });
    var battle = await battleService.acceptChallenge(req.params.id, roomId, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found or not pending' });
    res.json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/decline', requireAuth, validateId, async function(req, res) {
  try {
    var existing = await battleService.getBattle(req.params.id, req.tenantId);
    if (!existing) return res.status(404).json({ error: 'battle not found' });
    if (existing.defender_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    var battle = await battleService.declineBattle(req.params.id, req.user.id, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found or not pending' });
    res.json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/start', requireAuth, validateId, async function(req, res) {
  try {
    var existing = await battleService.getBattle(req.params.id, req.tenantId);
    if (!existing) return res.status(404).json({ error: 'battle not found' });
    if (existing.challenger_id !== req.user.id && existing.defender_id !== req.user.id) {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (existing.status !== 'accepted') {
      return res.status(400).json({ error: 'battle must be accepted before starting' });
    }
    var battle = await battleService.startBattle(req.params.id, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found or not pending' });
    res.json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/vote', requireAuth, battleVoteRateLimit, validateId, async function(req, res) {
  try {
    var side = req.body.side;
    if (side !== 'challenger' && side !== 'defender') {
      return res.status(400).json({ error: 'side must be challenger or defender' });
    }
    var giftValueCents = Math.floor(req.body.giftValueCents);
    if (!Number.isFinite(giftValueCents) || giftValueCents < 1 || giftValueCents > 50000) {
      return res.status(400).json({ error: 'giftValueCents must be between 1 and 50000' });
    }
    if (!VALID_GIFT_CENTS.has(giftValueCents)) {
      return res.status(400).json({ error: 'giftValueCents is not a valid gift denomination' });
    }
    var battle = await battleService.castVote({
      tenantId: req.tenantId,
      battleId: req.params.id,
      voterId: req.user.id,
      side: side,
      giftValueCents: giftValueCents,
    });
    res.json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    var VOTE_USER_ERRS = new Set(['battle not active', 'battle participants may not vote', 'already voted in this battle or battle no longer active', 'invalid side']);
    var isVoteUserErr = VOTE_USER_ERRS.has(err.message);
    res.status(isVoteUserErr ? 400 : 500).json({ error: isVoteUserErr ? err.message : 'Internal server error' });
  }
});

router.get('/active', requireAuth, async function(req, res) {
  try {
    var battles = await battleService.getActiveBattles(req.tenantId);
    res.json(battles);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/leaderboard', async function(req, res) {
  try {
    var limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
    var result = await db.query(
      'SELECT winner_id, COUNT(*) AS wins, ' +
      'COALESCE(SUM(CASE WHEN winner_id = challenger_id THEN challenger_points ELSE defender_points END), 0) AS total_points, ' +
      'MAX(CASE WHEN winner_id = challenger_id THEN challenger_name ELSE defender_name END) AS display_name ' +
      'FROM pk_battles ' +
      'WHERE status = $1 AND winner_id IS NOT NULL AND tenant_id = $3 ' +
      'GROUP BY winner_id ' +
      'ORDER BY wins DESC, total_points DESC ' +
      'LIMIT $2',
      ['ended', limit, req.tenantId]
    );
    res.json(result.rows.map(function(r, i) {
      return {
        rank: i + 1,
        userId: r.winner_id,
        displayName: r.display_name || 'Unknown',
        wins: parseInt(r.wins) || 0,
        totalPoints: parseInt(r.total_points) || 0,
      };
    }));
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/battles/my-stats — authenticated user's own battle record
router.get('/my-stats', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var result = await db.query(
      'SELECT ' +
      '  COUNT(*) FILTER (WHERE winner_id = $1) AS wins, ' +
      '  COUNT(*) FILTER (WHERE (challenger_id = $1 OR defender_id = $1) AND winner_id IS NOT NULL AND winner_id != $1) AS losses, ' +
      '  COALESCE(SUM(CASE WHEN winner_id = $1 THEN ' +
      '    CASE WHEN challenger_id = $1 THEN challenger_points ELSE defender_points END ' +
      '  ELSE 0 END), 0) AS total_points ' +
      'FROM pk_battles ' +
      'WHERE (challenger_id = $1 OR defender_id = $1) AND status = $2 AND tenant_id = $3',
      [userId, 'ended', req.tenantId]
    );
    var row  = result.rows[0] || {};
    var wins = parseInt(row.wins, 10) || 0;
    var losses = parseInt(row.losses, 10) || 0;
    var pts  = parseInt(row.total_points, 10) || 0;
    var elo  = 1200 + wins * 150 - losses * 75;
    if (elo < 400) elo = 400;
    res.json({ wins: wins, losses: losses, totalPoints: pts, elo: elo });
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/public', async function(req, res) {
  try {
    var limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    var result = await db.query(
      "SELECT id, challenger_id, defender_id, challenger_name, defender_name, " +
      "challenger_points, defender_points, status, duration_minutes, started_at, created_at " +
      "FROM pk_battles WHERE status IN ('pending','accepted','active') AND tenant_id = $1 " +
      "ORDER BY created_at DESC LIMIT $2",
      [req.tenantId, limit]
    );
    return res.json(result.rows);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', requireAuth, validateId, async function(req, res) {
  try {
    var battle = await battleService.getBattle(req.params.id, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found' });
    res.json(battle);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

var logRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many log requests.' },
});

router.get('/:id/log', requireAuth, validateId, async function(req, res) {
  try {
    var limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    var result = await db.query(
      'SELECT id, battle_id, user_id, user_name, content, created_at FROM pk_battle_log ' +
      'WHERE battle_id = $1 AND tenant_id = $2 ORDER BY created_at DESC LIMIT $3',
      [req.params.id, req.tenantId, limit]
    );
    res.json(result.rows);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/log', requireAuth, validateId, logRateLimit, async function(req, res) {
  try {
    var battle = await battleService.getBattle(req.params.id, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found' });
    var content = String(req.body.message || req.body.content || '').slice(0, 500).trim();
    if (!content) return res.status(400).json({ error: 'message required' });
    var userName = String(req.body.userName || req.body.user_name || req.user.id).slice(0, 80);
    var result = await db.query(
      'INSERT INTO pk_battle_log (battle_id, tenant_id, user_id, user_name, content) ' +
      'VALUES ($1, $2, $3, $4, $5) RETURNING id, battle_id, user_id, user_name, content, created_at',
      [req.params.id, req.tenantId, req.user.id, userName, content]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update battle scores/status — used by StateVsState score sync
// creator_tips → challenger_points, challenger_tips → defender_points
router.patch('/:id', requireAuth, validateId, async function(req, res) {
  try {
    var battle = await battleService.getBattle(req.params.id, req.tenantId);
    if (!battle) return res.status(404).json({ error: 'battle not found' });
    var isParticipant = req.user.id === battle.challenger_id || req.user.id === battle.defender_id;
    var isAdmin = req.user.role === 'admin' || req.user.role === 'owner';
    if (!isParticipant && !isAdmin) return res.status(403).json({ error: 'forbidden' });

    var sets = [];
    var vals = [];
    var idx = 1;

    if (req.body.creator_tips !== undefined) {
      var cpts = Math.max(0, Math.floor(Number(req.body.creator_tips) || 0));
      sets.push('challenger_points = $' + idx++);
      vals.push(cpts);
    }
    if (req.body.challenger_tips !== undefined) {
      var dpts = Math.max(0, Math.floor(Number(req.body.challenger_tips) || 0));
      sets.push('defender_points = $' + idx++);
      vals.push(dpts);
    }
    var VALID_STATUSES = new Set(['pending', 'accepted', 'active', 'live', 'ended', 'cancelled']);
    if (req.body.status !== undefined) {
      if (!VALID_STATUSES.has(req.body.status)) return res.status(400).json({ error: 'invalid status' });
      sets.push('status = $' + idx++);
      vals.push(req.body.status);
    }
    if (!sets.length) return res.status(400).json({ error: 'nothing to update' });

    vals.push(req.params.id);
    vals.push(req.tenantId);
    var result = await db.query(
      'UPDATE pk_battles SET ' + sets.join(', ') +
      ' WHERE id = $' + idx++ + ' AND tenant_id = $' + idx + ' RETURNING *',
      vals
    );
    if (!result.rows.length) return res.status(404).json({ error: 'battle not found' });
    res.json(result.rows[0]);
  } catch (err) {
    logger.error('[ROUTE ERROR]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
