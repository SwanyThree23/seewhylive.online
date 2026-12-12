'use strict';
var express = require('express');
var router = express.Router();
var db = require('../db');
var Database = require('better-sqlite3');
var stripeModule = require('../stripe');
var requireAuth = require('../middleware/auth');
var crypto = require('crypto');
var logger = require('../lib/logger');

// Immutable revenue split
var CREATOR_SPLIT = 0.90;

var _sqliteDb = null;
function getSqliteDb() {
  if (!_sqliteDb) {
    var dbPath = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';
    _sqliteDb = new Database(dbPath);
    _sqliteDb.pragma('journal_mode = WAL');
  }
  return _sqliteDb;
}

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/panel-tips/:streamId — recent confirmed tips for the stream (last 50)
router.get('/:streamId', requireAuth, async function(req, res) {
  var streamId = req.params.streamId;
  if (!UUID_RE.test(streamId)) return res.status(400).json({ error: 'invalid stream id' });
  try {
    var rows = await db.query(
      'SELECT id, sender_id AS user_id, sender_name, amount_cents AS amount, message, created_at AS created_date FROM panel_tips WHERE stream_id=$1 AND tenant_id=$2 AND status=$3 ORDER BY created_at DESC LIMIT 50',
      [streamId, req.tenantId, 'confirmed']
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// A confirmed panel tip: the row, the creator's earnings, and the alerts.
// Runs from the live callback, or from the webhook's PaymentIntent metadata
// when the callback is gone (restart). The PaymentIntent id is unique in
// panel_tips and in creator_earnings, so it is recorded once either way.
function commitTip(app, t) {
  var tipId = crypto.createHash('sha256').update('panel-tip:' + t.piId).digest('hex');
  tipId = tipId.slice(0, 8) + '-' + tipId.slice(8, 12) + '-4' + tipId.slice(13, 16) + '-8' + tipId.slice(17, 20) + '-' + tipId.slice(20, 32);
  var creatorCents = Math.floor(t.amountCents * CREATOR_SPLIT);
  var platformCents = t.amountCents - creatorCents;
  db.query(
    'INSERT INTO panel_tips (id, stream_id, tenant_id, sender_id, sender_name, amount_cents, creator_cents, platform_cents, message, stripe_payment_intent_id, status) ' +
    'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT DO NOTHING',
    [tipId, t.streamId, t.tenantId, t.senderId, t.senderName, t.amountCents, creatorCents, platformCents, t.message || null, t.piId, 'confirmed']
  ).catch(function(err) {
    logger.error('[panelTips] DB insert failed', { err: err.message });
  });
  var fresh = false;
  if (t.creatorId) {
    try {
      var analytics = require('../analytics');
      fresh = analytics.recordEarning(t.creatorId, t.streamId, 'tip', t.amountCents, 'Tip from ' + t.senderName, 'ptip:' + t.piId);
      analytics.linkPayment(t.piId, 'ptip:' + t.piId);
    } catch (e) { logger.warn('[panelTips] earnings: ' + e.message); }
  }
  if (!fresh) return;
  var feed = app && app.get('overlayFeed');
  var io = app && app.get('io');
  // OBS alerts overlay (docs/UNIFIED_CHAT.md)
  if (feed) {
    var _al = require('../lib/overlayFeed').nativeAlert({ id: tipId, kind: 'tip', username: t.senderName, amountCents: t.amountCents, message: t.message, detail: 'Panel tip' });
    if (_al) feed.publish(t.streamId, 'alert', _al);
  }
  // Real-time tip alert to everyone in the room
  if (io) {
    io.to(t.streamId).emit('panel:tip-alert', { senderName: t.senderName, amountCents: t.amountCents, message: t.message, ts: Date.now() });
  }
}

// POST /api/panel-tips/:streamId — create a Stripe PaymentIntent for a panel tip
// Body: { amountCents, message }. The sender's name is their account name.
router.post('/:streamId', requireAuth, async function(req, res) {
  var streamId = req.params.streamId;
  if (!UUID_RE.test(streamId)) return res.status(400).json({ error: 'invalid stream id' });
  if (!req.user || !req.user.id || req.user.id === 'anon') return res.status(401).json({ error: 'Sign in to send a tip' });

  var amountCents = parseInt(req.body.amountCents, 10);
  if (!Number.isFinite(amountCents) || amountCents < 100) {
    return res.status(400).json({ error: 'amountCents must be at least 100' });
  }
  if (amountCents > 50000) return res.status(400).json({ error: 'Tip amount exceeds maximum of $500.00' });
  var message = String(req.body.message || '').slice(0, 280);
  var senderId = req.user.id;

  try {
    // Look up stream and creator
    var streamResult = await db.query(
      'SELECT id, creator_id, tenant_id FROM streams WHERE id = $1 AND tenant_id = $2',
      [streamId, req.tenantId]
    );
    if (!streamResult.rows[0]) return res.status(404).json({ error: 'stream not found' });
    var creatorId = streamResult.rows[0].creator_id;
    if (String(creatorId) === String(senderId)) return res.status(400).json({ error: "You can't tip your own stream" });

    // The creator's Stripe Connect account (SQLite user_profiles). Without
    // one the charge would have no destination and the creator would get
    // nothing, so there is no tip.
    var sqliteDb = getSqliteDb();
    var profileRow = sqliteDb.prepare('SELECT stripe_account_id FROM user_profiles WHERE user_id = ?').get(creatorId);
    var creatorStripeAccountId = (profileRow && profileRow.stripe_account_id && /^acct_[A-Za-z0-9]{8,32}$/.test(profileRow.stripe_account_id))
      ? profileRow.stripe_account_id
      : '';
    if (!creatorStripeAccountId) {
      return res.status(409).json({ error: "This creator hasn't finished setting up payouts yet, so tips are off for now." });
    }

    // Shown in the alert: the sender's account name, not one they type.
    var senderName = 'viewer';
    try {
      var _u = await db.query('SELECT username FROM users WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL', [senderId, req.tenantId]);
      if (_u.rows[0] && _u.rows[0].username) senderName = String(_u.rows[0].username).slice(0, 64);
    } catch (_nErr) { /* keep 'viewer' */ }

    var tip = { streamId: streamId, tenantId: req.tenantId, creatorId: creatorId, senderId: senderId, senderName: senderName, amountCents: amountCents, message: message };
    var result;
    try {
      result = await stripeModule.createPanelTipIntent(streamId, senderId, senderName, amountCents, creatorStripeAccountId,
        { tenantId: String(req.tenantId || ''), creatorId: String(creatorId), message: message });
    } catch (piErr) {
      if (/capabilit|transfers|charges_enabled|destination/i.test(piErr.message)) {
        return res.status(409).json({ error: "This creator hasn't finished setting up payouts yet, so tips are off for now." });
      }
      throw piErr;
    }
    tip.piId = result.paymentIntentId;
    var app = req.app;
    stripeModule.registerPaymentCallback(result.paymentIntentId, function() { commitTip(app, tip); });
    res.json({
      clientSecret: result.clientSecret,
      paymentIntentId: result.paymentIntentId,
      amountCents: result.amountCents,
    });
  } catch (err) {
    logger.error('[panelTips] POST error', { err: err.message });
    res.status(500).json({ error: 'Failed to create tip payment' });
  }
});

// After a restart the live callback is gone: commit from the PaymentIntent.
router.attach = function(app) {
  stripeModule.onUnclaimedPayment(function(pi) {
    var m = (pi && pi.metadata) || {};
    if (m.service !== 'seewhy-panel-tip' || !UUID_RE.test(m.streamId || '') || !m.senderId || !(pi.amount > 0)) return;
    commitTip(app, {
      piId: pi.id, streamId: m.streamId, tenantId: m.tenantId || '', creatorId: m.creatorId || '',
      senderId: m.senderId, senderName: m.senderName || 'viewer', amountCents: pi.amount, message: m.message || '',
    });
  });
};
router._commitTip = commitTip;

module.exports = router;
