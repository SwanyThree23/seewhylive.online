'use strict';
// A fan's subscriptions to creators (the `subscriptions` table that the
// Stripe checkout webhook fills; see stripe.js creator_subscription).
//
// Listing answers in the shape the Base44 subscription pages already read.
// Cancelling stops the Stripe subscription at the end of the paid period (the
// fan keeps what they paid for); Stripe's customer.subscription.* webhooks
// then keep the row in step (moderation.syncStripeSubscription).

var TIER_NAMES = { fan: 'Fan', supporter: 'Supporter', ride_or_die: 'Ride or Die' };

function create(opts) {
  var db = opts.db;
  var getStripe = opts.getStripe;

  function shape(r) {
    return {
      id: r.id,
      user_id: r.subscriber_id,
      creator_id: r.creator_id,
      tier_id: r.tier, // matches the default tier ids (fan / supporter / ride_or_die)
      tier: r.tier,
      tier_name: TIER_NAMES[r.tier] || r.tier,
      price: r.amount_cents / 100,
      amount_cents: r.amount_cents,
      status: r.status,
      cancel_at_period_end: !!r.cancel_at_period_end,
      start_date: r.created_at ? new Date(r.created_at).toISOString() : null,
      end_date: r.current_period_end ? new Date(r.current_period_end).toISOString() : null,
      user_name: null,
    };
  }

  // q: { me, isAdmin, creatorId, userId } — same privacy rules as before:
  // your own subscriptions, your own subscribers, or "am I subscribed to X".
  function list(q) {
    var me = String(q.me || '');
    var creatorId = q.creatorId ? String(q.creatorId) : '';
    var userId = q.userId ? String(q.userId) : '';
    if (userId && userId !== me && !q.isAdmin) { var e = new Error('forbidden'); e.status = 403; throw e; }
    if (creatorId && creatorId !== me && !q.isAdmin) userId = me;
    var where = [], vals = [];
    if (creatorId) { where.push('creator_id = ?'); vals.push(creatorId); }
    if (userId) { where.push('subscriber_id = ?'); vals.push(userId); }
    if (!creatorId && !userId) { where.push('(creator_id = ? OR subscriber_id = ?)'); vals.push(me, me); }
    return db.prepare('SELECT * FROM subscriptions WHERE ' + where.join(' AND ') + ' ORDER BY created_at DESC LIMIT 200')
      .all(vals).map(shape);
  }

  // → the updated subscription. Only the subscriber may cancel.
  async function cancel(me, id) {
    var row = db.prepare('SELECT * FROM subscriptions WHERE id = ? AND subscriber_id = ?').get(String(id), String(me || ''));
    if (!row) { var e = new Error('not found'); e.status = 404; throw e; }
    if (row.status !== 'active') return shape(row);
    var now = Date.now();
    if (row.stripe_subscription_id) {
      var sub = await getStripe().subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: true });
      var item = sub && sub.items && sub.items.data && sub.items.data[0];
      var end = (sub && sub.current_period_end) || (item && item.current_period_end) || null;
      db.prepare('UPDATE subscriptions SET cancel_at_period_end = 1, current_period_end = COALESCE(?, current_period_end), updated_at = ? WHERE id = ?')
        .run(end ? end * 1000 : null, now, row.id);
    } else {
      // Nothing recurring at Stripe: it simply ends now.
      db.prepare("UPDATE subscriptions SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, row.id);
    }
    return shape(db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(row.id));
  }

  return { list: list, cancel: cancel };
}

module.exports = { create: create };
