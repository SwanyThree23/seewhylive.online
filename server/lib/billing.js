'use strict';
/*
 * SeeWhy LIVE platform plans (the SaaS side).
 *
 * Creator-first rules:
 *  - Every way to earn (tips, Super Chat, gifts, subscriptions, PPV, merch) works on
 *    every plan, including Free. Creators keep 90% of every sale on every plan.
 *  - Plans sell capacity and pro tools: more guests and panels, multistreaming,
 *    deeper analytics, branding, ad-free rooms, boost credits, API access, support.
 *
 * Limits are only enforced when PLAN_ENFORCEMENT=on (launch default: off, so
 * nobody loses a tool they already use). Entitlements are always reported.
 */

var CREATOR_SHARE = 0.90;
var PLATFORM_FEE = 0.10;
var TRIAL_DAYS = 14;
var PAST_DUE_GRACE_SEC = 3 * 24 * 3600;

var PLANS = {
  free: {
    id: 'free', name: 'Free', rank: 0, monthlyCents: 0, yearlyCents: 0,
    tagline: 'Go live and start earning today',
    limits: { stageGuests: 4, panels: 2, destinations: 1, boostCredits: 0, vodHours: 5, teamSeats: 1, comicsPerDay: 0 },
    features: { earn: true, analytics: 'basic', multistream: false, customBranding: false, adFree: false, apiAccess: false, prioritySupport: false, isoRecording: false, aiCohost: false, aiAutopilot: false, aiRemix: false },
  },
  creator: {
    id: 'creator', name: 'Creator', rank: 1, monthlyCents: 1900, yearlyCents: 19000,
    tagline: 'For creators going live every week',
    limits: { stageGuests: 8, panels: 5, destinations: 3, boostCredits: 1, vodHours: 50, teamSeats: 3, comicsPerDay: 0 },
    features: { earn: true, analytics: 'full', multistream: true, customBranding: true, adFree: false, apiAccess: false, prioritySupport: false, isoRecording: false, aiCohost: false, aiAutopilot: false, aiRemix: true },
  },
  pro: {
    id: 'pro', name: 'Pro', rank: 2, monthlyCents: 4900, yearlyCents: 49000, popular: true,
    tagline: 'Shows, panels and battles at full power',
    limits: { stageGuests: 12, panels: 10, destinations: 6, boostCredits: 3, vodHours: 200, teamSeats: 8, comicsPerDay: 3 },
    features: { earn: true, analytics: 'full', multistream: true, customBranding: true, adFree: true, apiAccess: true, prioritySupport: false, isoRecording: true, aiCohost: true, aiAutopilot: true, aiRemix: true },
  },
  studio: {
    id: 'studio', name: 'Studio', rank: 3, monthlyCents: 14900, yearlyCents: 149000,
    tagline: 'Networks, teams and white-label embeds',
    limits: { stageGuests: 20, panels: 20, destinations: 12, boostCredits: 10, vodHours: 1000, teamSeats: 25, comicsPerDay: 10 },
    features: { earn: true, analytics: 'full', multistream: true, customBranding: true, adFree: true, apiAccess: true, prioritySupport: true, isoRecording: true, whiteLabel: true, aiCohost: true, aiAutopilot: true, aiRemix: true },
  },
};
var PAID = ['creator', 'pro', 'studio'];
var ACTIVE = { active: 1, trialing: 1, past_due: 1 };

function catalog() {
  return {
    creatorShare: CREATOR_SHARE, platformFee: PLATFORM_FEE, trialDays: TRIAL_DAYS,
    plans: ['free', 'creator', 'pro', 'studio'].map(function (k) { return JSON.parse(JSON.stringify(PLANS[k])); }),
  };
}

function priceCents(plan, interval) {
  var p = PLANS[plan]; if (!p) return null;
  return interval === 'year' ? p.yearlyCents : p.monthlyCents;
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || function () { return Math.floor(Date.now() / 1000); };
  var enforced = opts.enforced !== undefined ? !!opts.enforced : process.env.PLAN_ENFORCEMENT === 'on';

  db.exec('CREATE TABLE IF NOT EXISTS platform_subscriptions (user_id TEXT PRIMARY KEY, tier TEXT NOT NULL, stripe_subscription_id TEXT, status TEXT NOT NULL DEFAULT \'active\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  var cols = db.prepare('PRAGMA table_info(platform_subscriptions)').all().map(function (c) { return c.name; });
  [['stripe_customer_id', 'TEXT'], ['interval', "TEXT DEFAULT 'month'"], ['current_period_end', 'INTEGER'],
   ['cancel_at_period_end', 'INTEGER DEFAULT 0'], ['trial_end', 'INTEGER'], ['had_trial', 'INTEGER DEFAULT 0']].forEach(function (c) {
    if (cols.indexOf(c[0]) === -1) db.exec('ALTER TABLE platform_subscriptions ADD COLUMN ' + c[0] + ' ' + c[1]);
  });
  db.exec('CREATE TABLE IF NOT EXISTS billing_usage (user_id TEXT NOT NULL, period TEXT NOT NULL, key TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, period, key))');

  // Shadow mode: every time someone goes past their plan's cap (whether or not
  // caps are enforced) keep one row per person and cap, so an operator can see
  // who a switch to PLAN_ENFORCEMENT=on would affect before flipping it.
  db.exec('CREATE TABLE IF NOT EXISTS plan_shadow (user_id TEXT NOT NULL, key TEXT NOT NULL, plan TEXT, cap INTEGER, wanted INTEGER,' +
    ' hits INTEGER NOT NULL DEFAULT 1, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (user_id, key))');

  function row(userId) { return db.prepare('SELECT * FROM platform_subscriptions WHERE user_id = ?').get(String(userId || '')); }

  /* Which plan does this account have right now? */
  function planFor(userId) {
    var r = userId && row(userId);
    var out = { plan: 'free', status: 'none', interval: null, periodEnd: null, cancelAtPeriodEnd: false, trialEnd: null, hadTrial: !!(r && r.had_trial), customer: !!(r && r.stripe_customer_id) };
    if (!r || !PLANS[r.tier] || !ACTIVE[r.status]) { if (r) out.status = r.status; return out; }
    if (r.status === 'past_due' && r.current_period_end && now() > r.current_period_end + PAST_DUE_GRACE_SEC) { out.status = 'past_due'; return out; }
    out.plan = r.tier; out.status = r.status; out.interval = r.interval || 'month';
    out.periodEnd = r.current_period_end || null; out.cancelAtPeriodEnd = !!r.cancel_at_period_end; out.trialEnd = r.trial_end || null;
    return out;
  }

  function period() { var d = new Date(now() * 1000); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2); }
  function used(userId, key) { var u = db.prepare('SELECT used FROM billing_usage WHERE user_id = ? AND period = ? AND key = ?').get(String(userId), period(), key); return u ? u.used : 0; }

  function entitlements(userId) {
    var st = planFor(userId), p = PLANS[st.plan];
    return {
      plan: st.plan, name: p.name, status: st.status, interval: st.interval, periodEnd: st.periodEnd,
      cancelAtPeriodEnd: st.cancelAtPeriodEnd, trialEnd: st.trialEnd, trialAvailable: !st.hadTrial && st.plan === 'free',
      limits: p.limits, features: p.features, enforced: enforced, creatorShare: CREATOR_SHARE,
      usage: { boostCredits: used(userId, 'boostCredits') },
    };
  }

  /* Feature check. Earning is never gated. */
  function can(userId, feature) {
    if (feature === 'earn' || !enforced) return true;
    return !!PLANS[planFor(userId).plan].features[feature];
  }
  /* Numeric cap, or Infinity when enforcement is off. */
  function limit(userId, key) {
    if (!enforced) return Infinity;
    var v = PLANS[planFor(userId).plan].limits[key];
    return typeof v === 'number' ? v : Infinity;
  }
  /* Monthly credits (e.g. boosts). Always metered: credits are a perk, not a gate. */
  function useCredit(userId, key) {
    var cap = PLANS[planFor(userId).plan].limits[key] || 0;
    if (used(userId, key) >= cap) return false;
    db.prepare('INSERT INTO billing_usage (user_id, period, key, used) VALUES (?, ?, ?, 1) ON CONFLICT(user_id, period, key) DO UPDATE SET used = used + 1').run(String(userId), period(), key);
    return true;
  }
  function creditsLeft(userId, key) { return Math.max(0, (PLANS[planFor(userId).plan].limits[key] || 0) - used(userId, key)); }

  /* Shadow mode. key: a limits key (stageGuests, destinations, …) or 'analyticsDays'. */
  var SHADOW_KEYS = { stageGuests: 1, panels: 1, destinations: 1, vodHours: 1, teamSeats: 1, analyticsDays: 1 };
  function capOf(plan, key) {
    var p = PLANS[plan];
    if (key === 'analyticsDays') return p.features.analytics === 'basic' ? 7 : Infinity;
    var v = p.limits[key];
    return typeof v === 'number' ? v : Infinity;
  }
  function note(userId, key, wanted) {
    if (!userId || !SHADOW_KEYS[key]) return false;
    wanted = Math.round(Number(wanted));
    if (!isFinite(wanted)) return false;
    var plan = planFor(userId).plan, cap = capOf(plan, key);
    if (!(wanted > cap)) return false;
    try {
      db.prepare('INSERT INTO plan_shadow (user_id, key, plan, cap, wanted, hits, first_at, last_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)' +
        ' ON CONFLICT(user_id, key) DO UPDATE SET plan = excluded.plan, cap = excluded.cap, wanted = MAX(wanted, excluded.wanted),' +
        ' hits = hits + 1, last_at = excluded.last_at').run(String(userId), key, plan, cap, wanted, now(), now());
    } catch (e) { return false; }
    return true;
  }
  function shadowReport(sinceSec) {
    var rows = db.prepare('SELECT * FROM plan_shadow WHERE last_at >= ? ORDER BY hits DESC, last_at DESC').all(sinceSec || 0);
    var out = {};
    Object.keys(SHADOW_KEYS).forEach(function (k) { out[k] = { people: 0, byPlan: {}, top: [] }; });
    rows.forEach(function (r) {
      // A person who has since upgraded past the cap is no longer affected.
      var plan = planFor(r.user_id).plan;
      if (!(r.wanted > capOf(plan, r.key))) return;
      var k = out[r.key]; if (!k) return;
      k.people++; k.byPlan[plan] = (k.byPlan[plan] || 0) + 1;
      if (k.top.length < 25) k.top.push({ userId: r.user_id, plan: plan, cap: capOf(plan, r.key), wanted: r.wanted, hits: r.hits, lastAt: r.last_at });
    });
    return out;
  }

  /* Stripe Checkout parameters for a plan. Uses env price ids when set, inline prices otherwise. */
  function checkoutParams(userId, plan, interval, o) {
    o = o || {};
    if (PAID.indexOf(plan) === -1) return { error: 'plan must be creator, pro or studio' };
    interval = interval === 'year' ? 'year' : 'month';
    var st = planFor(userId), r = row(userId);
    var envKey = 'STRIPE_PRICE_PLAN_' + plan.toUpperCase() + (interval === 'year' ? '_YEARLY' : '');
    var priceId = (o.priceIds || process.env)[envKey];
    var line = priceId ? { price: priceId, quantity: 1 } : {
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: priceCents(plan, interval), recurring: { interval: interval },
        product_data: { name: 'SeeWhy LIVE ' + PLANS[plan].name + ' plan' } },
    };
    var meta = { type: 'platform_plan', userId: String(userId), tier: plan, interval: interval };
    var params = {
      mode: 'subscription',
      line_items: [line],
      metadata: meta,
      subscription_data: { metadata: meta },
      client_reference_id: String(userId),
      success_url: o.origin + '/?tab=billing&plan=success&tier=' + plan,
      cancel_url: o.origin + '/?tab=billing&plan=cancel',
    };
    if (!st.hadTrial && st.plan === 'free') params.subscription_data.trial_period_days = TRIAL_DAYS;
    if (o.stripePromotionCode) params.discounts = [{ promotion_code: o.stripePromotionCode }];
    else params.allow_promotion_codes = true;
    if (r && r.stripe_customer_id) params.customer = r.stripe_customer_id;
    return { params: params };
  }

  function upsert(userId, fields) {
    var t = now(), r = row(userId);
    if (!r) {
      db.prepare('INSERT INTO platform_subscriptions (user_id, tier, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(String(userId), fields.tier || 'free', fields.status || 'incomplete', t, t);
    }
    var keys = Object.keys(fields);
    if (!keys.length) return;
    var st = db.prepare('UPDATE platform_subscriptions SET ' + keys.map(function (k) { return k + ' = ?'; }).join(', ') + ', updated_at = ? WHERE user_id = ?');
    st.run.apply(st, keys.map(function (k) { return fields[k]; }).concat([t, String(userId)]));
  }

  /* checkout.session.completed for a plan */
  function recordCheckout(session) {
    var m = session.metadata || {};
    if (m.type !== 'platform_plan' || !m.userId || PAID.indexOf(m.tier) === -1) return null;
    upsert(m.userId, { tier: m.tier, status: session.status === 'complete' ? 'active' : 'incomplete', interval: m.interval || 'month',
      stripe_subscription_id: session.subscription || null, stripe_customer_id: session.customer || null });
    return m.userId;
  }

  /* customer.subscription.created / updated / deleted */
  function applySubscription(sub, deleted) {
    var m = sub.metadata || {};
    var r = m.userId ? row(m.userId) : db.prepare('SELECT * FROM platform_subscriptions WHERE stripe_subscription_id = ?').get(String(sub.id));
    var userId = m.userId || (r && r.user_id);
    if (!userId || (m.type && m.type !== 'platform_plan')) return null;
    var tier = PAID.indexOf(m.tier) !== -1 ? m.tier : (r && r.tier) || 'free';
    var item = sub.items && sub.items.data && sub.items.data[0];
    var periodEnd = sub.current_period_end || (item && item.current_period_end) || null;
    upsert(userId, {
      tier: tier, status: deleted ? 'canceled' : String(sub.status || 'active'),
      stripe_subscription_id: sub.id, stripe_customer_id: sub.customer || (r && r.stripe_customer_id) || null,
      interval: (item && item.price && item.price.recurring && item.price.recurring.interval) || m.interval || 'month',
      current_period_end: periodEnd, cancel_at_period_end: sub.cancel_at_period_end ? 1 : 0,
      trial_end: sub.trial_end || null, had_trial: (sub.trial_end || (r && r.had_trial)) ? 1 : 0,
    });
    return userId;
  }

  function markPastDue(subscriptionId) {
    var r = db.prepare('SELECT user_id FROM platform_subscriptions WHERE stripe_subscription_id = ?').get(String(subscriptionId || ''));
    if (r) upsert(r.user_id, { status: 'past_due' });
    return r ? r.user_id : null;
  }

  function userForSubscription(subId) { var r = db.prepare('SELECT user_id FROM platform_subscriptions WHERE stripe_subscription_id = ?').get(String(subId || '')); return r ? r.user_id : null; }

  function customerFor(userId) { var r = row(userId); return r && r.stripe_customer_id || null; }

  /* Platform revenue overview for admins (MRR from active paid plans). */
  function mrr() {
    var rows = db.prepare("SELECT tier, interval, COUNT(*) AS n FROM platform_subscriptions WHERE status IN ('active','trialing','past_due') GROUP BY tier, interval").all();
    var out = { mrrCents: 0, subscribers: 0, trialing: 0, byPlan: {} };
    rows.forEach(function (x) {
      if (!PLANS[x.tier] || x.tier === 'free') return;
      out.byPlan[x.tier] = (out.byPlan[x.tier] || 0) + x.n; out.subscribers += x.n;
    });
    db.prepare("SELECT tier, interval FROM platform_subscriptions WHERE status IN ('active','past_due')").all().forEach(function (x) {
      if (!PLANS[x.tier] || x.tier === 'free') return;
      out.mrrCents += x.interval === 'year' ? Math.round(PLANS[x.tier].yearlyCents / 12) : PLANS[x.tier].monthlyCents;
    });
    out.trialing = (db.prepare("SELECT COUNT(*) AS n FROM platform_subscriptions WHERE status = 'trialing'").get() || {}).n || 0;
    return out;
  }

  return { planFor: planFor, entitlements: entitlements, can: can, limit: limit, useCredit: useCredit, creditsLeft: creditsLeft,
    note: note, shadowReport: shadowReport,
    checkoutParams: checkoutParams, recordCheckout: recordCheckout, applySubscription: applySubscription, markPastDue: markPastDue,
    customerFor: customerFor, userForSubscription: userForSubscription, mrr: mrr, enforced: function () { return enforced; } };
}

module.exports = { create: create, catalog: catalog, priceCents: priceCents, PLANS: PLANS, CREATOR_SHARE: CREATOR_SHARE, PLATFORM_FEE: PLATFORM_FEE, TRIAL_DAYS: TRIAL_DAYS };
