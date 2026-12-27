'use strict';

/**
 * stripe.js - Stripe Connect + PPV payments for SeeWhy LIVE v33.0
 * All monetary values are INTEGER cents. Math.floor() on every calculation.
 * Split is immutable: CREATOR 90%, PLATFORM 10%.
 */

var Stripe = require('stripe');
var jwt = require('jsonwebtoken');
var logger = require('./lib/logger');
var Database = require('better-sqlite3');

// Callbacks registered by socket handlers when a paid gift PaymentIntent is created.
// On payment_intent.succeeded the callback is fired to commit the gift to DB + broadcast.
// Entries auto-expire after 30 minutes to prevent unbounded growth.
var _pendingGiftCallbacks = new Map(); // paymentIntentId -> { cb, expiresAt }
var _GIFT_CB_TTL_MS = 30 * 60 * 1000;
setInterval(function() {
  var now = Date.now();
  _pendingGiftCallbacks.forEach(function(v, k) { if (now > v.expiresAt) _pendingGiftCallbacks.delete(k); });
}, 5 * 60 * 1000).unref();

// ─── Immutable revenue split ──────────────────────────────────────────────
var CREATOR_SPLIT = 0.90;

// ─── Stripe client ────────────────────────────────────────────────────────
var stripeClient = null;

function getStripe() {
  if (!stripeClient) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY env var is required');
    }
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16'
    });
  }
  return stripeClient;
}

// ─── DB helper ────────────────────────────────────────────────────────────
var _db = null;

function getDb() {
  if (!_db) {
    var dbPath = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';
    _db = new Database(dbPath);
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
    _db.exec(`
      CREATE TABLE IF NOT EXISTS ppv_unlocks (
        id              TEXT    PRIMARY KEY,
        room_id         TEXT    NOT NULL,
        viewer_id       TEXT    NOT NULL,
        payment_intent_id TEXT  NOT NULL UNIQUE,
        amount_cents    INTEGER NOT NULL,
        creator_cents   INTEGER NOT NULL,
        platform_cents  INTEGER NOT NULL,
        status          TEXT    NOT NULL DEFAULT 'pending',
        created_at      INTEGER NOT NULL,
        completed_at    INTEGER,
        token_issued    INTEGER NOT NULL DEFAULT 0
      );
    `);
    // Migrate tables created before token_issued column was added.
    try { _db.exec('ALTER TABLE ppv_unlocks ADD COLUMN token_issued INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
    // The buyer agreed to share their email with the host (ticket.purchased).
    try { _db.exec('ALTER TABLE ppv_unlocks ADD COLUMN share_email INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  }
  return _db;
}

async function createPPVPaymentIntent(roomId, viewerId, priceUsd, creatorStripeAccountId, opts) {
  var shareEmail = !!(opts && opts.shareEmail === true);
  var stripe = getStripe();
  var db = getDb();

  var amountCents = Math.round(priceUsd * 100);
  var creatorCents = Math.floor(amountCents * CREATOR_SPLIT);
  var platformCents = amountCents - creatorCents;
  var _aff = _affiliateCut(creatorStripeAccountId, viewerId, amountCents, creatorCents);

  var paymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.create({
      amount: amountCents,
      currency: 'usd',
      application_fee_amount: platformCents + _aff.cents,
      transfer_data: {
        destination: creatorStripeAccountId
      },
      metadata: Object.assign({
        roomId: roomId,
        viewerId: viewerId,
        type: 'ppv',
        service: 'seewhy-ppv'
      }, _aff.meta)
    });
  } catch (err) {
    throw new Error('Stripe PaymentIntent creation failed: ' + err.message);
  }

  var id = paymentIntent.id + '_' + Math.floor(Date.now() / 1000);
  var now = Math.floor(Date.now() / 1000);

  try {
    db.prepare(`
      INSERT OR IGNORE INTO ppv_unlocks
        (id, room_id, viewer_id, payment_intent_id, amount_cents, creator_cents, platform_cents, status, created_at, share_email)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, roomId, viewerId, paymentIntent.id, amountCents, creatorCents, platformCents, now, shareEmail ? 1 : 0);
  } catch (dbErr) {
    logger.error('[stripe] Failed to persist PPV unlock record', { err: dbErr.message });
  }

  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountCents: amountCents,
    creatorCents: creatorCents,
    platformCents: platformCents
  };
}

async function verifyPPVPayment(paymentIntentId, roomId, viewerId) {
  var stripe = getStripe();
  var db = getDb();

  var now = Math.floor(Date.now() / 1000);

  // Fast path: Stripe webhook already confirmed the payment but the client hasn't
  // received a token yet. Atomically claim the unissued succeeded row so this
  // path can only fire once (token_issued = 0 → 1).
  var webhookReady = db.prepare(
    "UPDATE ppv_unlocks SET token_issued = 1 " +
    "WHERE payment_intent_id = ? AND room_id = ? AND viewer_id = ? AND status = 'succeeded' AND token_issued = 0"
  ).run(paymentIntentId, roomId, viewerId);
  if (webhookReady.changes > 0) {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET env var is required');
    var exp1 = now + 86400;
    var tok1 = jwt.sign({ roomId: roomId, viewerId: viewerId, unlocked: true, exp: exp1 }, process.env.JWT_SECRET);
    return { token: tok1 };
  }

  // Normal path: atomically claim the pending row so concurrent calls cannot
  // both succeed. Also recover rows stuck in 'verifying' for >5 min after a crash.
  var claimed = db.prepare(
    "UPDATE ppv_unlocks SET status = 'verifying', completed_at = ? " +
    "WHERE payment_intent_id = ? AND (status = 'pending' OR (status = 'verifying' AND completed_at < ?))"
  ).run(now, paymentIntentId, now - 300);
  if (claimed.changes === 0) {
    throw new Error('Payment already redeemed or not found');
  }

  // Verify with Stripe; roll back the claimed row on any failure.
  var paymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
  } catch (err) {
    db.prepare("UPDATE ppv_unlocks SET status = 'pending', completed_at = NULL WHERE payment_intent_id = ?").run(paymentIntentId);
    throw new Error('Failed to retrieve PaymentIntent: ' + err.message);
  }

  if (paymentIntent.status !== 'succeeded') {
    db.prepare("UPDATE ppv_unlocks SET status = 'pending', completed_at = NULL WHERE payment_intent_id = ?").run(paymentIntentId);
    throw new Error('Payment not succeeded. Current status: ' + paymentIntent.status);
  }

  if (paymentIntent.metadata.roomId !== roomId) {
    db.prepare("UPDATE ppv_unlocks SET status = 'pending', completed_at = NULL WHERE payment_intent_id = ?").run(paymentIntentId);
    throw new Error('PaymentIntent roomId mismatch');
  }
  if (paymentIntent.metadata.viewerId !== viewerId) {
    db.prepare("UPDATE ppv_unlocks SET status = 'pending', completed_at = NULL WHERE payment_intent_id = ?").run(paymentIntentId);
    throw new Error('PaymentIntent viewerId mismatch');
  }

  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET env var is required');
  }

  var exp = now + 86400;
  var token = jwt.sign(
    { roomId: roomId, viewerId: viewerId, unlocked: true, exp: exp },
    process.env.JWT_SECRET
  );

  try {
    db.prepare("UPDATE ppv_unlocks SET status = 'succeeded', token_issued = 1 WHERE payment_intent_id = ?").run(paymentIntentId);
  } catch (dbErr) {
    logger.error('[stripe] Failed to finalize PPV unlock status', { err: dbErr.message });
  }

  return { token: token };
}

/* Move a PPV unlock between states (only from the expected one). */
function setPaidAccess(paymentIntentId, from, to) {
  var r = getDb().prepare('UPDATE ppv_unlocks SET status = ? WHERE payment_intent_id = ? AND status = ?').run(to, String(paymentIntentId), from);
  if (r.changes) logger.info('[stripe] ppv access ' + from + ' -> ' + to, { piId: String(paymentIntentId) });
  return r.changes;
}

async function handleStripeWebhook(rawBody, signature) {
  var stripe = getStripe();
  var db = getDb();

  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error('STRIPE_WEBHOOK_SECRET env var is required');
  }

  var event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    throw new Error('Webhook signature verification failed: ' + err.message);
  }
  try { require('./lib/setupStatus').noteStripeEvent(event.type); } catch (e) { /* checklist only */ }

  // Stripe delivers an event more than once now and then (and again after a
  // timeout). Each event is handled once: a repeat would add a subscription
  // and its earnings twice, or take FUEL away twice.
  if (!claimEvent(db, event)) {
    logger.info('[stripe] duplicate webhook ignored', { id: event.id, type: event.type });
    return { received: true, duplicate: true };
  }
  try {
    return await processEvent(event, stripe, db);
  } catch (err) {
    releaseEvent(db, event); // failed: let Stripe's retry run it again
    throw err;
  }
}

var WEBHOOK_EVENT_TTL_S = 30 * 24 * 3600; // Stripe retries for up to 3 days

function claimEvent(db, event) {
  if (!event || !event.id) return true;
  try {
    db.exec('CREATE TABLE IF NOT EXISTS stripe_webhook_events (id TEXT PRIMARY KEY, type TEXT, received_at INTEGER NOT NULL)');
    var now = Math.floor(Date.now() / 1000);
    db.prepare('DELETE FROM stripe_webhook_events WHERE received_at < ?').run(now - WEBHOOK_EVENT_TTL_S);
    return db.prepare('INSERT OR IGNORE INTO stripe_webhook_events (id, type, received_at) VALUES (?, ?, ?)')
      .run(event.id, event.type, now).changes === 1;
  } catch (e) {
    // The ledger itself failing must not drop payments: process anyway.
    logger.error('[stripe] webhook event ledger failed', { err: e.message });
    return true;
  }
}

function releaseEvent(db, event) {
  try { db.prepare('DELETE FROM stripe_webhook_events WHERE id = ?').run(event.id); } catch (e) { /* ignore */ }
}

async function processEvent(event, stripe, db) {
  if (event.type === 'payment_intent.succeeded') {
    var pi = event.data.object;
    var now = Math.floor(Date.now() / 1000);
    var piService = (pi.metadata && pi.metadata.service) || '';
    if (piService !== 'seewhy-panel-tip') {
      try {
        var _ppvDone = db.prepare(`
          UPDATE ppv_unlocks
          SET status = 'succeeded', completed_at = ?
          WHERE payment_intent_id = ?
        `).run(now, pi.id).changes;
        // Paid entry is the creator's revenue too.
        if (_ppvDone) {
          var _ppv = db.prepare('SELECT u.room_id, u.amount_cents, r.host_id FROM ppv_unlocks u LEFT JOIN rooms r ON r.room_id = u.room_id WHERE u.payment_intent_id = ?').get(pi.id);
          if (_ppv && _ppv.host_id && _ppv.amount_cents > 0) {
            var _ppvNew = false;
            try { _ppvNew = require('./analytics').recordEarning(_ppv.host_id, _ppv.room_id, 'paywall', _ppv.amount_cents, 'Paid entry', 'ppv:' + pi.id); }
            catch (aErr) { logger.warn('[stripe] paid entry earnings', { piId: pi.id, err: aErr.message }); }
            // First time this entry is recorded: tell the host (ticket.purchased).
            if (_ppvNew) {
              var _pv = null;
              try { _pv = db.prepare('SELECT viewer_id, share_email FROM ppv_unlocks WHERE payment_intent_id = ?').get(pi.id); }
              catch (e) { _pv = db.prepare('SELECT viewer_id FROM ppv_unlocks WHERE payment_intent_id = ?').get(pi.id); }
              _paidEntryHooks.forEach(function(fn) {
                try { fn({ hostId: _ppv.host_id, roomId: _ppv.room_id, viewerId: _pv ? _pv.viewer_id : '', amountCents: _ppv.amount_cents, paymentIntentId: pi.id, shareEmail: !!(_pv && _pv.share_email) }); }
                catch (hookErr) { logger.warn('[stripe] paid entry hook failed', { err: hookErr.message }); }
              });
            }
          }
        }
      } catch (dbErr) {
        logger.error('[stripe] Webhook DB update failed', { piId: pi.id, err: dbErr.message });
      }
    }
    var pending = _pendingGiftCallbacks.get(pi.id);
    if (pending) {
      _pendingGiftCallbacks.delete(pi.id);
      try { pending.cb(); } catch (cbErr) {
        logger.error('[stripe] Gift/tip commit callback failed', { piId: pi.id, err: cbErr.message });
      }
    } else {
      // No live callback (server restarted, or it expired): the saved
      // record, if any, is committed instead (lib/pendingPayments.js).
      _unclaimedHooks.forEach(function(fn) {
        try { fn(pi); } catch (hookErr) { logger.error('[stripe] unclaimed payment hook failed', { piId: pi.id, err: hookErr.message }); }
      });
    }
  }

  // Age assurance: a Stripe Identity check (document + matching selfie)
  // finished. The verified date of birth goes to the registered handler.
  if (event.type === 'identity.verification_session.verified') {
    var vs = event.data.object;
    if (vs.metadata && vs.metadata.service === 'seewhy-age' && vs.metadata.userId && _identityHandler) {
      try {
        var full = await stripe.identity.verificationSessions.retrieve(vs.id, { expand: ['verified_outputs.dob'] });
        var dob = full && full.verified_outputs && full.verified_outputs.dob;
        if (dob && dob.year && dob.month && dob.day) {
          var iso = dob.year + '-' + String(dob.month).padStart(2, '0') + '-' + String(dob.day).padStart(2, '0');
          _identityHandler(vs.metadata.userId, iso);
        } else {
          logger.warn('[stripe] identity verified without a date of birth', { session: vs.id });
        }
      } catch (idErr) {
        logger.error('[stripe] identity retrieve failed', { session: vs.id, err: idErr.message });
      }
    }
  }

  // Paid entry follows the money: a fully refunded charge, or one under dispute,
  // no longer unlocks the room. A dispute the platform wins restores it.
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created' || event.type === 'charge.dispute.closed') {
    var _ac = event.data.object;
    var _acPi = typeof _ac.payment_intent === 'string' ? _ac.payment_intent : (_ac.payment_intent && _ac.payment_intent.id);
    if (_acPi) {
      try {
        if (event.type === 'charge.refunded' && _ac.refunded === true) setPaidAccess(_acPi, 'succeeded', 'refunded');
        else if (event.type === 'charge.dispute.created') setPaidAccess(_acPi, 'succeeded', 'disputed');
        else if (event.type === 'charge.dispute.closed' && _ac.status === 'won') setPaidAccess(_acPi, 'disputed', 'succeeded');
        else if (event.type === 'charge.dispute.closed' && _ac.status === 'lost') setPaidAccess(_acPi, 'disputed', 'charged_back');
      } catch (acErr) {
        logger.error('[stripe] paid access update failed', { piId: _acPi, err: acErr.message });
      }
    }
  }

  // The creator's earnings follow the money too: a refund takes back the
  // refunded share, a lost dispute takes back the rest.
  if (event.type === 'charge.refunded' || (event.type === 'charge.dispute.closed' && event.data.object.status === 'lost')) {
    var _rv = event.data.object;
    var _rvPi = typeof _rv.payment_intent === 'string' ? _rv.payment_intent : (_rv.payment_intent && _rv.payment_intent.id);
    var _rvInv = typeof _rv.invoice === 'string' ? _rv.invoice : (_rv.invoice && _rv.invoice.id);
    try {
      var _rvCents = event.type === 'charge.refunded'
        ? require('./analytics').reverseEarning([_rvPi, _rvInv].filter(Boolean), _rv.amount_refunded, _rv.amount, 'refund')
        : require('./analytics').reverseEarning([_rvPi].filter(Boolean), null, null, 'chargeback');
      if (_rvCents) logger.info('[stripe] earnings reversed', { piId: _rvPi, cents: _rvCents, type: event.type });
    } catch (rvErr) {
      logger.error('[stripe] earnings reversal failed', { piId: _rvPi, err: rvErr.message });
    }
  }

  if (event.type === 'charge.refunded') {
    var charge = event.data.object;
    var piId = charge.payment_intent;
    if (piId) {
      try {
        var txRow = db.prepare("SELECT user_id, amount FROM fuel_transactions WHERE type = 'purchase' AND ref_id = ?").get(String(piId));
        if (txRow) {
          // Take back FUEL in proportion to what has been refunded so far.
          // charge.amount_refunded is cumulative, and one 'refund' row per
          // payment holds the running total, so a partial refund takes back
          // part and a repeat or a later refund takes only the difference.
          var _chAmt = Number(charge.amount) || 0;
          var _chRef = Number(charge.amount_refunded);
          var _share = _chAmt > 0 && Number.isFinite(_chRef) ? Math.min(1, Math.max(0, _chRef / _chAmt)) : (charge.refunded ? 1 : 0);
          var _target = Math.round(txRow.amount * _share);
          var _prev = db.prepare("SELECT amount FROM fuel_transactions WHERE type = 'refund' AND ref_id = ?").get(String(piId));
          var _done = _prev ? -_prev.amount : 0;
          var _delta = _target - _done;
          if (_delta > 0) {
            var _nowR = Math.floor(Date.now() / 1000);
            db.transaction(function() {
              db.prepare('UPDATE fuel_balances SET balance = MAX(0, balance - ?), updated_at = ? WHERE user_id = ?')
                .run(_delta, _nowR, txRow.user_id);
              if (_prev) {
                db.prepare("UPDATE fuel_transactions SET amount = ?, created_at = ? WHERE type = 'refund' AND ref_id = ?")
                  .run(-_target, _nowR, String(piId));
              } else {
                db.prepare('INSERT INTO fuel_transactions (id, user_id, amount, type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
                  .run(require('crypto').randomUUID(), txRow.user_id, -_target, 'refund', String(piId), _nowR);
              }
            })();
          }
        }
      } catch (refundErr) {
        logger.error('[stripe] FUEL refund deduction failed', { piId: piId, err: refundErr.message });
      }
    }
  }

  if (event.type === 'checkout.session.completed') {
    var session = event.data.object;
    var sessionType = (session.metadata && session.metadata.type) || '';

    if (sessionType === 'platform_plan') {
      var planUserId = session.metadata.userId || '';
      var planTier   = session.metadata.tier   || '';
      if (planUserId && planTier) {
        try {
          db.exec(
            'CREATE TABLE IF NOT EXISTS platform_subscriptions (' +
            '  user_id TEXT NOT NULL,' +
            '  tier TEXT NOT NULL,' +
            '  stripe_subscription_id TEXT,' +
            '  status TEXT NOT NULL DEFAULT \'active\',' +
            '  created_at INTEGER NOT NULL,' +
            '  updated_at INTEGER NOT NULL,' +
            '  PRIMARY KEY (user_id)' +
            ')'
          );
          var now2 = Math.floor(Date.now() / 1000);
          db.prepare(
            'INSERT INTO platform_subscriptions (user_id, tier, stripe_subscription_id, status, created_at, updated_at) ' +
            'VALUES (?, ?, ?, \'active\', ?, ?) ' +
            'ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, stripe_subscription_id = excluded.stripe_subscription_id, status = \'active\', updated_at = excluded.updated_at'
          ).run(planUserId, planTier, session.subscription || null, now2, now2);
          logger.info('[stripe] platform plan activated: user=' + planUserId + ' tier=' + planTier);
        } catch (planErr) {
          logger.error('[stripe] platform_plan activation failed', { err: planErr.message });
        }
      }
    } else if (sessionType === 'creator_subscription') {
      var subId       = session.metadata.subscriberId || '';
      var creatorId   = session.metadata.creatorId    || '';
      var subTier     = session.metadata.tier         || 'fan';
      var subCents    = parseInt(session.metadata.amountCents || '0', 10);
      if (subId && creatorId && Number.isFinite(subCents) && subCents > 0) {
        try {
          var moderation = require('./moderation');
          var subRowId   = require('crypto').randomUUID();
          moderation.addSubscription(subRowId, subId, creatorId, subTier, subCents, session.subscription || null);
          logger.info('[stripe] creator subscription activated: subscriber=' + subId + ' creator=' + creatorId + ' tier=' + subTier);
          _creatorSubHooks.forEach(function(fn) {
            try { fn({ subscriberId: subId, creatorId: creatorId, tier: subTier, amountCents: subCents, roomId: session.metadata.roomId || '' }); }
            catch (hookErr) { logger.warn('[stripe] subscription hook failed', { err: hookErr.message }); }
          });
          try {
            var analytics = require('./analytics');
            analytics.recordEarning(creatorId, null, 'subscription', subCents, subTier + ' subscription from ' + subId, 'cs:' + session.id);
            if (typeof session.invoice === 'string') analytics.linkPayment(session.invoice, 'cs:' + session.id);
          } catch (earningsErr) {
            logger.warn('[stripe] subscription earnings recording failed', { err: earningsErr.message });
          }
        } catch (subErr) {
          logger.error('[stripe] creator_subscription activation failed', { err: subErr.message });
        }
      }
    } else if (sessionType === 'song') {
      // Song shop (lib/songShop.js): an MP3 sale, 90% already sent to the
      // creator by Stripe. Record it once; a redelivered event is a no-op.
      var sg = session.metadata || {};
      var sgCents = parseInt(session.amount_total, 10);
      if (sg.creatorId && sg.listingId && session.payment_status === 'paid' && Number.isFinite(sgCents) && sgCents > 0) {
        try {
          var sgAnalytics = require('./analytics');
          var sgNew = sgAnalytics.recordEarning(sg.creatorId, null, 'song', sgCents, 'Song sale: ' + String(sg.title || '').slice(0, 80), 'cs:' + session.id);
          var sgPi = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent && session.payment_intent.id);
          if (sgPi) sgAnalytics.linkPayment(sgPi, 'cs:' + session.id);
          if (sgNew) {
            _songSaleHooks.forEach(function(fn) {
              // buyerEmail is passed on only so a receipt can be sent; it is never stored or logged.
              try { fn({ creatorId: sg.creatorId, listingId: sg.listingId, title: sg.title || '', amountCents: sgCents, sessionId: session.id,
                buyerEmail: (session.customer_details && session.customer_details.email) || session.customer_email || '' }); }
              catch (hookErr) { logger.warn('[stripe] song sale hook failed', { err: hookErr.message }); }
            });
          }
        } catch (sgErr) {
          logger.error('[stripe] song sale recording failed', { sessionId: session.id, err: sgErr.message });
        }
      }
    } else if (sessionType === 'replay') {
      // Replay shop (lib/replayShop.js): a replay sale, 90% already sent to the
      // creator by Stripe. Recorded once; a redelivered event is a no-op.
      var rp = session.metadata || {};
      var rpCents = parseInt(session.amount_total, 10);
      if (rp.creatorId && rp.replayId && session.payment_status === 'paid' && Number.isFinite(rpCents) && rpCents > 0) {
        try {
          var rpAnalytics = require('./analytics');
          var rpNew = rpAnalytics.recordEarning(rp.creatorId, null, 'replay', rpCents, 'Replay sale: ' + String(rp.title || '').slice(0, 80), 'cs:' + session.id);
          var rpPi = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent && session.payment_intent.id);
          if (rpPi) rpAnalytics.linkPayment(rpPi, 'cs:' + session.id);
          if (rpNew) {
            _replaySaleHooks.forEach(function(fn) {
              // buyerEmail is passed on only so a receipt can be sent; it is never stored or logged.
              try { fn({ creatorId: rp.creatorId, replayId: rp.replayId, title: rp.title || '', amountCents: rpCents, sessionId: session.id,
                buyerEmail: (session.customer_details && session.customer_details.email) || session.customer_email || '' }); }
              catch (hookErr) { logger.warn('[stripe] replay sale hook failed', { err: hookErr.message }); }
            });
          }
        } catch (rpErr) {
          logger.error('[stripe] replay sale recording failed', { sessionId: session.id, err: rpErr.message });
        }
      }
    } else if (sessionType === 'giftcard') {
      // Gift card for one creator's shop (lib/giftCards.js): 90% already sent
      // to the creator by Stripe. Recorded once; the card itself is made by
      // the hook (idempotent, also made when the buyer comes back).
      var gc = session.metadata || {};
      var gcCents = parseInt(session.amount_total, 10);
      if (gc.creatorId && session.payment_status === 'paid' && Number.isFinite(gcCents) && gcCents > 0) {
        try {
          var gcAnalytics = require('./analytics');
          var gcNew = gcAnalytics.recordEarning(gc.creatorId, null, 'giftcard', gcCents, String(gc.title || 'Gift card').slice(0, 80), 'cs:' + session.id);
          var gcPi = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent && session.payment_intent.id);
          if (gcPi) gcAnalytics.linkPayment(gcPi, 'cs:' + session.id);
          if (gcNew) {
            _giftCardHooks.forEach(function(fn) {
              // buyerEmail is passed on only so the gift link can be sent; it is never stored or logged.
              try { fn({ creatorId: gc.creatorId, amountCents: gcCents, sessionId: session.id,
                buyerEmail: (session.customer_details && session.customer_details.email) || session.customer_email || '' }); }
              catch (hookErr) { logger.warn('[stripe] gift card hook failed', { err: hookErr.message }); }
            });
          }
        } catch (gcErr) {
          logger.error('[stripe] gift card recording failed', { sessionId: session.id, err: gcErr.message });
        }
      }
    } else if (sessionType === 'tipjar') {
      // Tip jar (routes/tipJar.js): a one-off tip, 90% already sent to the
      // creator by Stripe. Record it once; the earning's source id makes a
      // redelivered event a no-op.
      var tj = session.metadata || {};
      var tjCents = parseInt(session.amount_total, 10);
      if (tj.creatorId && session.payment_status === 'paid' && Number.isFinite(tjCents) && tjCents > 0) {
        try {
          var tjAnalytics = require('./analytics');
          var tjNew = tjAnalytics.recordEarning(tj.creatorId, null, 'tip', tjCents, 'Tip jar from ' + (tj.senderName || 'Someone'), 'cs:' + session.id);
          var tjPi = typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent && session.payment_intent.id);
          if (tjPi) tjAnalytics.linkPayment(tjPi, 'cs:' + session.id);
          if (tjNew) {
            _tipJarHooks.forEach(function(fn) {
              try { fn({ creatorId: tj.creatorId, tenantId: tj.tenantId || '', senderName: tj.senderName || 'Someone', message: tj.message || '', amountCents: tjCents, creatorCents: parseInt(tj.creatorCents, 10) || 0, platformCents: parseInt(tj.platformCents, 10) || 0 }); }
              catch (hookErr) { logger.warn('[stripe] tip jar hook failed', { err: hookErr.message }); }
            });
          }
        } catch (tjErr) {
          logger.error('[stripe] tip jar recording failed', { sessionId: session.id, err: tjErr.message });
        }
      }
    } else {
      var tenantBilling = require('./tenantBilling');
      try {
        await tenantBilling.handleTenantCheckoutCompleted(session);
      } catch (err) {
        logger.error('[stripe] tenant provisioning failed', { sessionId: session.id, err: err.message });
      }
    }
  }

  // Fan → creator subscription renewals (the first payment is recorded at
  // checkout): each paid renewal invoice is the creator's revenue.
  if (event.type === 'invoice.paid') {
    var inv = event.data.object || {};
    // A subscription payment's PaymentIntent points at its invoice, so a
    // refund or dispute on it can find the earning (lib analytics.linkPayment).
    var _invPi = typeof inv.payment_intent === 'string' ? inv.payment_intent : (inv.payment_intent && inv.payment_intent.id);
    if (_invPi && inv.id) { try { require('./analytics').linkPayment(_invPi, inv.id); } catch (lkErr) {} }
    var invSub = typeof inv.subscription === 'string' ? inv.subscription :
      (inv.parent && inv.parent.subscription_details && inv.parent.subscription_details.subscription) || '';
    if (invSub && inv.billing_reason === 'subscription_cycle' && inv.amount_paid > 0) {
      try {
        var fs = db.prepare('SELECT creator_id, tier, subscriber_id FROM subscriptions WHERE stripe_subscription_id = ?').get(String(invSub));
        if (fs) require('./analytics').recordEarning(fs.creator_id, null, 'subscription', inv.amount_paid, fs.tier + ' renewal from ' + fs.subscriber_id, 'inv:' + inv.id);
      } catch (rnErr) { logger.warn('[stripe] renewal earnings', { invoice: inv.id, err: rnErr.message }); }
    }
  }

  // Creator subscriptions (fan → creator) end when Stripe ends them.
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    try {
      var _n = require('./moderation').syncStripeSubscription(event.data.object, event.type === 'customer.subscription.deleted');
      if (_n) logger.info('[stripe] creator subscription synced', { sub: event.data.object.id, status: event.data.object.status, deleted: event.type === 'customer.subscription.deleted' });
    } catch (csErr) {
      logger.error('[stripe] creator subscription sync failed', { err: csErr.message });
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    var deletedSub = event.data.object;
    var deletedMeta = deletedSub.metadata || {};
    if (deletedMeta.type === 'platform_plan' && deletedMeta.userId) {
      try {
        db.exec('CREATE TABLE IF NOT EXISTS platform_subscriptions (user_id TEXT PRIMARY KEY, tier TEXT NOT NULL, stripe_subscription_id TEXT, status TEXT NOT NULL DEFAULT \'active\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
        db.prepare('UPDATE platform_subscriptions SET status = \'cancelled\', updated_at = ? WHERE stripe_subscription_id = ?')
          .run(Math.floor(Date.now() / 1000), deletedSub.id);
      } catch (e) { logger.error('[stripe] platform_plan cancel failed', { err: e.message }); }
    }
  }

  for (var _h = 0; _h < _eventHandlers.length; _h++) {
    try { await _eventHandlers[_h](event); } catch (hErr) { logger.error('[stripe] event handler failed', { type: event.type, err: hErr.message }); }
  }

  return { received: true };
}

async function createConnectAccount(email) {
  var stripe = getStripe();

  var account;
  try {
    account = await stripe.accounts.create({
      type: 'express',
      email: email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true }
      },
      business_type: 'individual',
      metadata: {
        service: 'seewhy-live'
      }
    });
  } catch (err) {
    throw new Error('Failed to create Stripe Connect account: ' + err.message);
  }

  var origin = process.env.FRONTEND_ORIGIN || 'https://seewhylive.online';

  var accountLink;
  try {
    accountLink = await stripe.accountLinks.create({
      account: account.id,
      refresh_url: origin + '/connect/refresh',
      return_url: origin + '/connect/return',
      type: 'account_onboarding'
    });
  } catch (err) {
    throw new Error('Failed to create Stripe account link: ' + err.message);
  }

  return {
    accountId: account.id,
    onboardingUrl: accountLink.url
  };
}

async function createGiftCharge(fromViewerId, roomId, giftValueCents, creatorStripeAccountId) {
  var stripe = getStripe();

  var amountCents = Math.floor(giftValueCents);
  var creatorCents = Math.floor(amountCents * CREATOR_SPLIT);
  var platformCents = amountCents - creatorCents;
  var _aff = _affiliateCut(creatorStripeAccountId, fromViewerId, amountCents, creatorCents);

  var paymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.create({
      amount: amountCents,
      currency: 'usd',
      application_fee_amount: platformCents + _aff.cents,
      transfer_data: {
        destination: creatorStripeAccountId
      },
      metadata: Object.assign({
        roomId: roomId,
        fromViewerId: fromViewerId,
        type: 'gift',
        service: 'seewhy-live'
      }, _aff.meta)
    });
  } catch (err) {
    throw new Error('Stripe gift charge creation failed: ' + err.message);
  }

  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountCents: amountCents,
    creatorCents: creatorCents,
    platformCents: platformCents
  };
}

/* Creator affiliate cut, taken from the creator's share at charge time (see lib/affiliates.js).
   fn(creatorStripeAccountId, buyerId, amountCents, creatorCents) -> { cents, meta } */
var _affiliateCutFn = null;
function registerAffiliateCut(fn) { _affiliateCutFn = fn; }
function _affiliateCut(acct, buyerId, amountCents, creatorCents) {
  if (!_affiliateCutFn || !acct || !buyerId) return { cents: 0, meta: {} };
  try {
    var r = _affiliateCutFn(acct, String(buyerId), amountCents, creatorCents) || {};
    var cents = Math.max(0, Math.min(Math.floor(r.cents || 0), Math.floor(creatorCents / 2)));
    return cents ? { cents: cents, meta: r.meta || {} } : { cents: 0, meta: {} };
  } catch (e) { logger.warn('[stripe] affiliate cut skipped: ' + e.message); return { cents: 0, meta: {} }; }
}

/* Fan subscription to a creator: a Connect destination subscription, so each
   invoice pays 90% to the creator's account and 10% to the platform. A creator
   affiliate's rate is added to the fee (out of the creator's share) and the
   rate travels in the subscription metadata so every renewal pays it. */
function creatorSubscriptionTerms(creatorStripeAccountId, subscriberId, amountCents) {
  var creatorCents = Math.floor(amountCents * CREATOR_SPLIT);
  var aff = _affiliateCut(creatorStripeAccountId, subscriberId, amountCents, creatorCents);
  var affBps = aff.cents ? Math.floor(aff.cents * 10000 / amountCents) : 0;
  var meta = {};
  if (affBps) {
    meta = Object.assign({}, aff.meta, { aff_bps: String(affBps) });
    delete meta.aff_cents;
  }
  return {
    application_fee_percent: Math.round((1 - CREATOR_SPLIT) * 10000 + affBps) / 100,
    transfer_data: { destination: creatorStripeAccountId },
    metadata: meta,
  };
}

/* Other modules (plans, boosts, affiliates) get every verified event too. */
var _eventHandlers = [];
function registerEventHandler(fn) { _eventHandlers.push(fn); }

var _identityHandler = null;
function registerIdentityHandler(fn) { _identityHandler = fn; }

// Stripe Identity session for an age check: government ID plus a live selfie
// that must match it. Nothing about the document is stored by SeeWhy; only
// the verified date of birth comes back (see the webhook above).
async function createAgeVerificationSession(userId, returnUrl) {
  var stripe = getStripe();
  var session = await stripe.identity.verificationSessions.create({
    type: 'document',
    metadata: { userId: String(userId), service: 'seewhy-age' },
    options: { document: { require_matching_selfie: true, require_live_capture: true } },
    return_url: returnUrl,
  });
  return { id: session.id, url: session.url };
}

// Called after a creator subscription checkout completes (webhook).
var _creatorSubHooks = [];
function onCreatorSubscription(fn) { if (typeof fn === 'function') _creatorSubHooks.push(fn); }
var _paidEntryHooks = [];
function onPaidEntry(fn) { if (typeof fn === 'function') _paidEntryHooks.push(fn); }
var _tipJarHooks = [];
var _songSaleHooks = [];
function onSongSale(fn) { if (typeof fn === 'function') _songSaleHooks.push(fn); }
var _giftCardHooks = [];
function onGiftCardSale(fn) { if (typeof fn === 'function') _giftCardHooks.push(fn); }
var _replaySaleHooks = [];
function onReplaySale(fn) { if (typeof fn === 'function') _replaySaleHooks.push(fn); }
function onTipJarTip(fn) { if (typeof fn === 'function') _tipJarHooks.push(fn); }

var _unclaimedHooks = [];
function onUnclaimedPayment(fn) { if (typeof fn === 'function') _unclaimedHooks.push(fn); }

function registerPaymentCallback(paymentIntentId, cb) {
  _pendingGiftCallbacks.set(String(paymentIntentId), { cb: cb, expiresAt: Date.now() + _GIFT_CB_TTL_MS });
}

async function createPanelTipIntent(streamId, senderId, senderName, amountCents, creatorStripeAccountId, extraMeta) {
  var stripe = getStripe();
  var amt = Math.floor(amountCents);
  var creatorCents = Math.floor(amt * CREATOR_SPLIT);
  var platformCents = amt - creatorCents;

  var paymentIntent;
  try {
    var piOptions = {
      amount: amt,
      currency: 'usd',
      metadata: {
        streamId: streamId,
        senderId: senderId,
        senderName: senderName,
        service: 'seewhy-panel-tip',
      },
    };
    // tenantId, creatorId, message: so the webhook can record the tip after a restart.
    if (extraMeta) {
      Object.keys(extraMeta).forEach(function(k) { if (extraMeta[k]) piOptions.metadata[k] = String(extraMeta[k]).slice(0, 480); });
    }
    if (creatorStripeAccountId) {
      var _aff = _affiliateCut(creatorStripeAccountId, senderId, amt, creatorCents);
      piOptions.application_fee_amount = platformCents + _aff.cents;
      piOptions.transfer_data = { destination: creatorStripeAccountId };
      Object.assign(piOptions.metadata, _aff.meta, { type: 'panel_tip' });
    }
    paymentIntent = await stripe.paymentIntents.create(piOptions);
  } catch (err) {
    throw new Error('Stripe panel tip PaymentIntent creation failed: ' + err.message);
  }

  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountCents: amt,
    creatorCents: creatorCents,
    platformCents: platformCents,
  };
}

module.exports = {
  createPPVPaymentIntent: createPPVPaymentIntent,
  getStripe: getStripe,
  verifyPPVPayment: verifyPPVPayment,
  handleStripeWebhook: handleStripeWebhook,
  createConnectAccount: createConnectAccount,
  createGiftCharge: createGiftCharge,
  registerPaymentCallback: registerPaymentCallback,
  onUnclaimedPayment: onUnclaimedPayment,
  onCreatorSubscription: onCreatorSubscription,
  onTipJarTip: onTipJarTip,
  onSongSale: onSongSale,
  onGiftCardSale: onGiftCardSale,
  onReplaySale: onReplaySale,
  onPaidEntry: onPaidEntry,
  createPanelTipIntent: createPanelTipIntent,
  registerIdentityHandler: registerIdentityHandler,
  registerEventHandler: registerEventHandler,
  registerAffiliateCut: registerAffiliateCut, creatorSubscriptionTerms: creatorSubscriptionTerms,
  createAgeVerificationSession: createAgeVerificationSession,
};
