'use strict';
// A creator's Stripe Connect (Express) account, kept on their profile.
//
// Every creator payment in a live room (gifts, tips, Super Chats, merch,
// subscriptions, paid entry) is a destination charge to
// user_profiles.stripe_account_id. This module is what writes it: the server
// creates the account, so a client can never point payments at an account of
// its choosing, and onboarding again reuses the same account instead of
// opening a new one each time.
//
// Payouts are Stripe's: money lands in the creator's Stripe balance and Stripe
// pays it to their bank on their payout schedule. The dashboard link is where
// they see and manage that.

var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;
var STATUS_TTL_MS = 60 * 1000;

function create(opts) {
  var db = opts.db;
  var getStripe = opts.getStripe;
  var logger = opts.logger || console;
  var origin = String(opts.origin || 'https://seewhylive.online').replace(/\/+$/, '');
  var statusCache = new Map(); // acct → { at, value }

  function accountOf(userId) {
    try {
      var r = db.prepare('SELECT stripe_account_id AS a FROM user_profiles WHERE user_id = ?').get(String(userId || ''));
      return r && ACCT_RE.test(r.a || '') ? r.a : null;
    } catch (e) { return null; }
  }

  function save(userId, acct) {
    var now = Math.floor(Date.now() / 1000);
    db.prepare('INSERT INTO user_profiles (user_id, stripe_account_id, created_at, updated_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(user_id) DO UPDATE SET stripe_account_id = excluded.stripe_account_id, updated_at = excluded.updated_at')
      .run(String(userId), acct, now, now);
  }

  function onboardingLink(acct) {
    return getStripe().accountLinks.create({
      account: acct,
      refresh_url: origin + '/?stripe=refresh',
      return_url: origin + '/?stripe=return',
      type: 'account_onboarding',
    }).then(function(link) { return link.url; });
  }

  // → { accountId, url, created }. email: the account's own verified email
  // (only used the first time, to open the Stripe account).
  async function onboard(userId, email) {
    if (!userId) throw Object.assign(new Error('not signed in'), { status: 401 });
    var acct = accountOf(userId);
    var created = false;
    if (!acct) {
      if (!email) throw Object.assign(new Error('Add a verified email to your account before connecting Stripe'), { status: 400 });
      var account = await getStripe().accounts.create({
        type: 'express',
        email: email,
        capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
        business_type: 'individual',
        metadata: { service: 'seewhy-live', userId: String(userId) },
      });
      acct = account.id;
      save(userId, acct);
      created = true;
    }
    statusCache.delete(acct);
    return { accountId: acct, url: await onboardingLink(acct), created: created };
  }

  // → { connected, chargesEnabled, payoutsEnabled, detailsSubmitted }
  async function status(userId) {
    var acct = accountOf(userId);
    var none = { connected: false, chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false };
    if (!acct) return none;
    var hit = statusCache.get(acct);
    if (hit && Date.now() - hit.at < STATUS_TTL_MS) return hit.value;
    var value;
    try {
      var a = await getStripe().accounts.retrieve(acct);
      value = {
        connected: true,
        chargesEnabled: !!(a && a.charges_enabled),
        payoutsEnabled: !!(a && a.payouts_enabled),
        detailsSubmitted: !!(a && a.details_submitted),
      };
    } catch (e) {
      logger.warn('[connect] status ' + acct + ': ' + e.message);
      return { connected: true, chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false, unknown: true };
    }
    if (statusCache.size > 2000) statusCache.clear();
    statusCache.set(acct, { at: Date.now(), value: value });
    return value;
  }

  // The creator's Stripe Express dashboard (balance, payouts, bank details).
  async function dashboardLink(userId) {
    var acct = accountOf(userId);
    if (!acct) throw Object.assign(new Error('Connect Stripe first'), { status: 409 });
    var st = await status(userId);
    // An account that hasn't finished onboarding has no dashboard yet.
    if (!st.detailsSubmitted) return { url: await onboardingLink(acct), onboarding: true };
    var link = await getStripe().accounts.createLoginLink(acct);
    return { url: link.url, onboarding: false };
  }

  return { accountOf: accountOf, onboard: onboard, status: status, dashboardLink: dashboardLink };
}

module.exports = { create: create, ACCT_RE: ACCT_RE };
