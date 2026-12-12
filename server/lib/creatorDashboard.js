'use strict';
// The creator dashboard's money picture: what you earned (per stream, per
// type, per day) from creator_earnings, and what Stripe has paid out to
// your connected account. All amounts in cents.

var TYPES = ['tip', 'gift', 'subscription', 'paywall'];
var DAY = 86400000;

// rooms times are seconds in some rows, ms in others.
function toMs(v) { var n = Number(v); if (!n || n < 0) return null; return n < 1e12 ? n * 1000 : n; }

// -> { since, totals, byType, streams, daily }
function earnings(db, creatorId, opts) {
  opts = opts || {};
  var now = opts.now || Date.now();
  var days = Math.min(365, Math.max(1, parseInt(opts.days, 10) || 30));
  var since = now - days * DAY;

  var t = db.prepare(
    "SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS gross, COALESCE(SUM(creator_cents),0) AS creator, COALESCE(SUM(platform_cents),0) AS platform " +
    "FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ?").get(creatorId, since);

  var byType = {};
  TYPES.forEach(function(k) { byType[k] = 0; });
  db.prepare(
    "SELECT payment_type AS k, COALESCE(SUM(creator_cents),0) AS c FROM creator_earnings " +
    "WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? GROUP BY payment_type").all(creatorId, since)
    .forEach(function(r) { if (byType.hasOwnProperty(r.k)) byType[r.k] = r.c; });

  // Per stream: newest first. Money not tied to a stream (most subscriptions)
  // is its own row so the totals add up.
  var streams = db.prepare(
    "SELECT stream_id, COUNT(*) AS n, SUM(amount_cents) AS gross, SUM(creator_cents) AS creator, SUM(platform_cents) AS platform, " +
    "MIN(created_at) AS first_at, MAX(created_at) AS last_at, " +
    "SUM(CASE WHEN payment_type='tip' THEN creator_cents ELSE 0 END) AS tips, " +
    "SUM(CASE WHEN payment_type='gift' THEN creator_cents ELSE 0 END) AS gifts, " +
    "SUM(CASE WHEN payment_type='paywall' THEN creator_cents ELSE 0 END) AS paywall, " +
    "SUM(CASE WHEN payment_type='subscription' THEN creator_cents ELSE 0 END) AS subs " +
    "FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? " +
    "GROUP BY stream_id ORDER BY last_at DESC LIMIT 50").all(creatorId, since)
    .map(function(r) {
      return {
        streamId: r.stream_id || null, count: r.n, grossCents: r.gross, creatorCents: r.creator, platformCents: r.platform,
        firstAt: r.first_at, lastAt: r.last_at,
        byType: { tip: r.tips, gift: r.gifts, paywall: r.paywall, subscription: r.subs }
      };
    });

  // When each stream ran (rooms table), so rows can say "Dec 11 · 1 h 20 min".
  var roomStmt = null;
  try { roomStmt = db.prepare('SELECT created_at, ended_at FROM rooms WHERE room_id = ? AND host_id = ?'); } catch (e) { roomStmt = null; }
  streams.forEach(function(s) {
    if (!roomStmt || !s.streamId) return;
    var r = roomStmt.get(s.streamId, creatorId);
    if (r) { s.startedAt = toMs(r.created_at); s.endedAt = toMs(r.ended_at); }
  });

  // Daily creator cents, oldest first, one entry per day (zeros included).
  var start = Math.floor(since / DAY) * DAY;
  var byDay = {};
  db.prepare(
    "SELECT CAST(created_at / 86400000 AS INTEGER) AS d, SUM(creator_cents) AS c FROM creator_earnings " +
    "WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? GROUP BY d").all(creatorId, since)
    .forEach(function(r) { byDay[r.d] = r.c; });
  var daily = [];
  for (var d = start / DAY; d <= Math.floor(now / DAY); d++) daily.push({ day: d * DAY, creatorCents: byDay[d] || 0 });

  return {
    days: days, since: since,
    totals: { count: t.n, grossCents: t.gross, creatorCents: t.creator, platformCents: t.platform },
    byType: byType, streams: streams, daily: daily
  };
}

// Stripe Connect: balance and recent payouts of the creator's own account.
// Never throws; says what it could not do.
async function payouts(stripe, accountId, opts) {
  if (!accountId) return { connected: false };
  if (!stripe) return { connected: true, available: false, reason: 'payments-not-configured' };
  var limit = Math.min(20, (opts && opts.limit) || 10);
  try {
    var hdr = { stripeAccount: accountId };
    var results = await Promise.all([stripe.balance.retrieve({}, hdr), stripe.payouts.list({ limit: limit }, hdr)]);
    function sum(list) { return (list || []).filter(function(x) { return x.currency === 'usd'; }).reduce(function(a, x) { return a + (x.amount || 0); }, 0); }
    return {
      connected: true, available: true,
      balance: { availableCents: sum(results[0].available), pendingCents: sum(results[0].pending) },
      payouts: (results[1].data || []).map(function(p) {
        return { id: p.id, amountCents: p.amount, currency: p.currency, status: p.status, arrivalDate: p.arrival_date ? p.arrival_date * 1000 : null, createdAt: p.created ? p.created * 1000 : null };
      })
    };
  } catch (e) {
    return { connected: true, available: false, reason: 'stripe-unavailable' };
  }
}

module.exports = { earnings: earnings, payouts: payouts, TYPES: TYPES };
