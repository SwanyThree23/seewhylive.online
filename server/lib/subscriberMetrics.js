'use strict';
// A creator's fan-subscription health: recurring revenue, churn, retention
// by the month fans joined, and lifetime value.
//
// Rows are the `subscriptions` table (moderation.js): created_at and
// updated_at in ms, status 'active' | 'cancelled' | 'ended', and
// cancel_at_period_end set while a cancelled one runs out its paid period.
// A subscription that is no longer active ended at its updated_at.
// collectedCents is what the earnings ledger actually recorded for
// subscriptions (refunds already taken off).

var DAY = 86400000;
var MONTH = 30 * DAY;
var TIER_NAMES = { fan: 'Fan', supporter: 'Supporter', ride_or_die: 'Ride or Die' };

function endedAt(r) {
  return r.status === 'active' ? null : (r.updated_at || r.created_at);
}

function activeAt(r, t) {
  if (r.created_at > t) return false;
  var e = endedAt(r);
  return e === null || e > t;
}

function monthKey(ms) {
  var d = new Date(ms);
  return d.getUTCFullYear() + '-' + (d.getUTCMonth() < 9 ? '0' : '') + (d.getUTCMonth() + 1);
}

// rows: subscriptions; opts: { now, collectedCents, months }
function compute(rows, opts) {
  opts = opts || {};
  var now = opts.now || Date.now();
  var months = Math.max(1, Math.min(12, opts.months || 6));
  rows = (rows || []).filter(function (r) { return r && r.created_at && r.amount_cents >= 0; });

  var active = rows.filter(function (r) { return r.status === 'active'; });
  var cancelling = active.filter(function (r) { return r.cancel_at_period_end; });
  var sum = function (list) { return list.reduce(function (s, r) { return s + (r.amount_cents || 0); }, 0); };

  // Rolling 30-day windows, oldest first: who started, who ended, churn = ended / active at the start.
  var windows = [];
  for (var i = months - 1; i >= 0; i--) {
    var to = now - i * MONTH, from = to - MONTH;
    var atStart = rows.filter(function (r) { return activeAt(r, from); }).length;
    var started = rows.filter(function (r) { return r.created_at > from && r.created_at <= to; }).length;
    var ended = rows.filter(function (r) { var e = endedAt(r); return e !== null && e > from && e <= to && r.created_at <= from; }).length;
    var quick = rows.filter(function (r) { var e = endedAt(r); return e !== null && e > from && e <= to && r.created_at > from; }).length;
    windows.push({ from: from, to: to, activeAtStart: atStart, started: started, ended: ended + quick,
      churnPct: atStart ? Math.round(1000 * ended / atStart) / 10 : null });
  }
  var withRate = windows.filter(function (w) { return w.churnPct !== null; });
  var churnPct = withRate.length ? Math.round(10 * withRate.reduce(function (s, w) { return s + w.churnPct; }, 0) / withRate.length) / 10 : null;

  // Retention by the calendar month fans joined (last `months` months).
  var cohorts = new Map();
  rows.forEach(function (r) {
    if (r.created_at < now - months * MONTH - 31 * DAY) return;
    var k = monthKey(r.created_at);
    var c = cohorts.get(k) || { month: k, joined: 0, stillActive: 0 };
    c.joined++; if (r.status === 'active') c.stillActive++;
    cohorts.set(k, c);
  });
  var cohortList = Array.from(cohorts.values()).sort(function (a, b) { return a.month < b.month ? -1 : 1; })
    .map(function (c) { c.retainedPct = Math.round(100 * c.stillActive / c.joined); return c; });

  // Lifetime: months each subscriber has paid for so far, and money actually collected.
  var subMonths = rows.map(function (r) { return Math.max(1, Math.ceil(((endedAt(r) || now) - r.created_at) / MONTH)); });
  var avgMonths = rows.length ? Math.round(10 * subMonths.reduce(function (s, m) { return s + m; }, 0) / rows.length) / 10 : 0;
  var avgPrice = rows.length ? Math.round(sum(rows) / rows.length) : 0;
  var collected = Math.max(0, Math.round(opts.collectedCents || 0));
  var ltv = {
    collectedPerSubscriberCents: rows.length ? Math.round(collected / rows.length) : 0,
    avgMonths: avgMonths,
    // Price ÷ monthly churn: what a new subscriber is worth if churn holds. None without churn.
    projectedCents: churnPct ? Math.round(avgPrice / (churnPct / 100)) : null,
  };

  var tiers = {};
  active.forEach(function (r) {
    var t = tiers[r.tier] || (tiers[r.tier] = { tier: r.tier, name: TIER_NAMES[r.tier] || r.tier, active: 0, mrrCents: 0 });
    t.active++; t.mrrCents += r.amount_cents || 0;
  });

  return {
    activeCount: active.length,
    cancellingCount: cancelling.length,
    mrrCents: sum(active),
    atRiskCents: sum(cancelling),
    everCount: rows.length,
    collectedCents: collected,
    churnPct: churnPct,
    windows: windows,
    cohorts: cohortList,
    ltv: ltv,
    tiers: Object.keys(tiers).map(function (k) { return tiers[k]; }).sort(function (a, b) { return b.mrrCents - a.mrrCents; }),
  };
}

// Reads one creator's rows from SQLite and computes.
function forCreator(db, creatorId, opts) {
  var rows = db.prepare('SELECT tier, amount_cents, status, cancel_at_period_end, created_at, updated_at FROM subscriptions WHERE creator_id = ?').all(String(creatorId));
  var collected = db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS c FROM creator_earnings WHERE creator_id = ? AND payment_type = 'subscription'").get(String(creatorId)).c;
  return compute(rows, Object.assign({ collectedCents: collected }, opts || {}));
}

module.exports = { compute: compute, forCreator: forCreator, MONTH: MONTH };
