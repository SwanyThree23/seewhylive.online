'use strict';
// The creator dashboard's money picture: what you earned (per stream, per
// type, per day) from creator_earnings, and what Stripe has paid out to
// your connected account. All amounts in cents.

var TYPES = ['tip', 'gift', 'subscription', 'paywall', 'song'];
var DAY = 86400000;

// rooms times are seconds in some rows, ms in others.
function toMs(v) { var n = Number(v); if (!n || n < 0) return null; return n < 1e12 ? n * 1000 : n; }

var MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
var SPARK_BUCKETS = 12;

// tzMin: the browser's getTimezoneOffset() (minutes, positive west of UTC),
// so "December" and "Dec 11" mean the creator's own calendar.
function clampTz(v) { var n = parseInt(v, 10); return isFinite(n) && Math.abs(n) <= 840 ? n : 0; }

// Start/end (ms) of a calendar month in the creator's time zone.
function monthWindow(month, tzMin) {
  var m = MONTH_RE.exec(String(month || ''));
  if (!m) return null;
  var off = clampTz(tzMin) * 60000;
  var y = +m[1], mo = +m[2];
  return { since: Date.UTC(y, mo - 1, 1) + off, until: Date.UTC(y, mo, 1) + off };
}

function monthKey(ms, tzMin) {
  var d = new Date(ms - clampTz(tzMin) * 60000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

// Months the switcher offers: the current one back to the first month with
// money, newest first, at most 24.
function monthsAvailable(db, creatorId, now, tzMin) {
  var first = db.prepare("SELECT MIN(created_at) AS t FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout'").get(creatorId);
  var out = [];
  var cur = monthKey(now, tzMin);
  var stop = first && first.t ? monthKey(first.t, tzMin) : cur;
  var y = +cur.slice(0, 4), mo = +cur.slice(5);
  for (var i = 0; i < 24; i++) {
    var k = y + '-' + String(mo).padStart(2, '0');
    out.push(k);
    if (k <= stop) break;
    mo -= 1; if (mo === 0) { mo = 12; y -= 1; }
  }
  return out;
}

// Per-stream sparkline: creator cents in SPARK_BUCKETS equal slices of the
// stream's own timeline (start → end, or first → last payment).
function sparkFor(rows, from, to) {
  var b = new Array(SPARK_BUCKETS).fill(0);
  var span = Math.max(0, to - from);
  rows.forEach(function(r) {
    var i = span ? Math.floor(((r.at - from) / span) * SPARK_BUCKETS) : SPARK_BUCKETS - 1;
    b[Math.min(SPARK_BUCKETS - 1, Math.max(0, i))] += r.c;
  });
  return b;
}

// opts: { now, days } (rolling window) or { now, month: 'YYYY-MM', tz }.
// -> { days, month, since, until, totals, byType, streams, daily, months, previous }
function earnings(db, creatorId, opts) {
  opts = opts || {};
  var now = opts.now || Date.now();
  var tzMin = clampTz(opts.tz);
  var mw = monthWindow(opts.month, tzMin);
  var days = Math.min(365, Math.max(1, parseInt(opts.days, 10) || 30));
  var since = mw ? mw.since : now - days * DAY;
  var until = mw ? mw.until : now + 1;
  if (mw) days = Math.round((mw.until - mw.since) / DAY);

  var t = db.prepare(
    "SELECT COALESCE(SUM(CASE WHEN amount_cents > 0 THEN 1 ELSE 0 END), 0) AS n, COALESCE(SUM(amount_cents),0) AS gross, COALESCE(SUM(creator_cents),0) AS creator, COALESCE(SUM(platform_cents),0) AS platform " +
    "FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ?").get(creatorId, since, until);

  var byType = {};
  TYPES.forEach(function(k) { byType[k] = 0; });
  db.prepare(
    "SELECT payment_type AS k, COALESCE(SUM(creator_cents),0) AS c FROM creator_earnings " +
    "WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ? GROUP BY payment_type").all(creatorId, since, until)
    .forEach(function(r) { if (byType.hasOwnProperty(r.k)) byType[r.k] = r.c; });

  // Per stream: newest first. Money not tied to a stream (most subscriptions)
  // is its own row so the totals add up.
  var streams = db.prepare(
    "SELECT stream_id, COALESCE(SUM(CASE WHEN amount_cents > 0 THEN 1 ELSE 0 END), 0) AS n, SUM(amount_cents) AS gross, SUM(creator_cents) AS creator, SUM(platform_cents) AS platform, " +
    "MIN(created_at) AS first_at, MAX(created_at) AS last_at, " +
    "SUM(CASE WHEN payment_type='tip' THEN creator_cents ELSE 0 END) AS tips, " +
    "SUM(CASE WHEN payment_type='gift' THEN creator_cents ELSE 0 END) AS gifts, " +
    "SUM(CASE WHEN payment_type='paywall' THEN creator_cents ELSE 0 END) AS paywall, " +
    "SUM(CASE WHEN payment_type='subscription' THEN creator_cents ELSE 0 END) AS subs " +
    "FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ? " +
    "GROUP BY stream_id ORDER BY last_at DESC LIMIT 50").all(creatorId, since, until)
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

  // Sparklines: every payment of the listed streams in the window, bucketed.
  var perStream = {};
  db.prepare(
    "SELECT stream_id AS s, created_at AS at, creator_cents AS c FROM creator_earnings " +
    "WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ? AND stream_id IS NOT NULL").all(creatorId, since, until)
    .forEach(function(r) { (perStream[r.s] = perStream[r.s] || []).push(r); });
  streams.forEach(function(s) {
    if (!s.streamId) return;
    var from = s.startedAt && s.startedAt <= s.firstAt ? s.startedAt : s.firstAt;
    var to = s.endedAt && s.endedAt >= s.lastAt ? s.endedAt : s.lastAt;
    s.spark = sparkFor(perStream[s.streamId] || [], from, to);
  });

  // Daily creator cents, oldest first, one entry per local day (zeros
  // included). day = that date's UTC midnight, for display with timeZone UTC.
  var off = tzMin * 60000;
  var byDay = {};
  db.prepare(
    "SELECT CAST((created_at - ?) / 86400000 AS INTEGER) AS d, SUM(creator_cents) AS c FROM creator_earnings " +
    "WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ? GROUP BY d").all(off, creatorId, since, until)
    .forEach(function(r) { byDay[r.d] = r.c; });
  var daily = [];
  var lastDay = Math.floor((Math.min(until - 1, now) - off) / DAY);
  for (var d = Math.floor((since - off) / DAY); d <= lastDay; d++) daily.push({ day: d * DAY, creatorCents: byDay[d] || 0 });

  // The month before, for "vs last month".
  var previous = null;
  if (mw) {
    var prevKey = monthKey(mw.since - 1, tzMin);
    var pw = monthWindow(prevKey, tzMin);
    var pr = db.prepare("SELECT COALESCE(SUM(creator_cents),0) AS c FROM creator_earnings WHERE creator_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ?").get(creatorId, pw.since, pw.until);
    previous = { month: prevKey, creatorCents: pr.c };
  }

  return {
    days: days, month: mw ? String(opts.month) : null, since: since, until: Math.min(until, now),
    totals: { count: t.n, grossCents: t.gross, creatorCents: t.creator, platformCents: t.platform },
    byType: byType, streams: streams, daily: daily,
    months: monthsAvailable(db, creatorId, now, tzMin),
    previous: previous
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

module.exports = { earnings: earnings, payouts: payouts, monthWindow: monthWindow, monthKey: monthKey, sparkFor: sparkFor, TYPES: TYPES, SPARK_BUCKETS: SPARK_BUCKETS };
