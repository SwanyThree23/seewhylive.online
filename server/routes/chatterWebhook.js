'use strict';

var express = require('express');
var router = express.Router();
var crypto = require('crypto');
var { pool } = require('../db');
var requireAuth = require('../middleware/auth');

// Set by index.js: function(roomId) -> host user id or null. Used so only the
// room's host (or an admin) can read its Chatter events.
var _getRoomHost = null;

var EVENT_TYPE_MAP = {
  'message.created': 'chat',
  'rocketchat.sent': 'paid_tip',
  'question.submitted': 'question',
  'room.started': 'room_status',
  'room.ended': 'room_status',
};

// HMAC-SHA256 of the exact request bytes, hex. A missing secret, a missing
// signature or any mismatch is a failure: never "skip" the check.
function verifySignature(payload, signature, secret) {
  if (!payload || !signature || !secret) return false;
  var expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  var given = String(signature).trim().replace(/^sha256=/i, '');
  if (given.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(given, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch(e) {
    return false;
  }
}

// POST /api/integrations/chatter — receive Chatter Social webhook events
router.post('/', async function(req, res) {
  try {
    var webhookSecret = process.env.CHATTER_WEBHOOK_SECRET || '';
    if (!webhookSecret) {
      // Fail closed: without a secret anyone could post fake chat and tips.
      return res.status(503).json({ error: 'Chatter webhook is not configured' });
    }
    // req.rawBody is captured by express.json's verify hook in index.js.
    // The signature covers the exact bytes Chatter sent, not re-serialized JSON.
    var signature = req.headers['x-chatter-signature'] || null;
    if (!verifySignature(req.rawBody, signature, webhookSecret)) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    var body = req.body || {};
    var eventType = EVENT_TYPE_MAP[body.event] || 'chat';
    var roomId = String(body.seewhy_room_id || body.room_id || '').slice(0, 128);
    if (!roomId) return res.status(400).json({ error: 'room_id required' });

    var senderName = String((body.sender && body.sender.username) || (body.sender && body.sender.name) || 'Chatter Guest').slice(0, 100);
    var senderAvatar = (body.sender && body.sender.avatar_url) ? String(body.sender.avatar_url).slice(0, 500) : null;
    var content = String(body.message || body.content || '').slice(0, 2000);
    var amount = body.tip_amount ? parseFloat(body.tip_amount) || 0 : 0;
    var currency = String(body.currency || 'USD').slice(0, 8);
    var isHighlighted = eventType === 'paid_tip';

    var result = await pool.query(
      'INSERT INTO unified_room_events (room_id, source_platform, event_type, sender_name, sender_avatar, content, amount, currency, is_highlighted, raw_payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',
      [roomId, 'chatter', eventType, senderName, senderAvatar, content, amount, currency, isHighlighted, body]
    );

    return res.json({ success: true, event_id: result.rows[0].id });
  } catch(err) {
    console.error('[chatterWebhook]', err.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/integrations/chatter/events?room_id=&limit=50
// Signed-in room host (or admin) only: rooms can be private.
router.get('/events', requireAuth, async function(req, res) {
  try {
    var roomId = String(req.query.room_id || '').trim().slice(0, 128);
    if (!roomId) return res.json({ events: [] });
    var isAdmin = req.user.role === 'admin' || req.user.role === 'owner';
    if (!isAdmin) {
      var hostId = _getRoomHost ? _getRoomHost(roomId) : null;
      if (!hostId || hostId !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    }
    var limit = Math.min(parseInt(req.query.limit) || 50, 200);
    var result = await pool.query(
      'SELECT id, source_platform, event_type, sender_name, sender_avatar, content, amount, currency, is_highlighted, created_at FROM unified_room_events WHERE room_id = $1 ORDER BY created_at DESC LIMIT $2',
      [roomId, limit]
    );
    return res.json({ events: result.rows });
  } catch(err) {
    console.error('[chatterWebhook events]', err.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
module.exports.verifySignature = verifySignature;
module.exports.setRoomHostLookup = function(fn) { _getRoomHost = fn; };
