// Card tips, gifts and Super Chats through Stripe (90% creator / 10% platform).
//
// startStripeTip() sends the viewer to Stripe Checkout. When they come back
// (?tip_session=cs_...), completeStripeTipFromUrl() asks the SeeWhy server
// whether Stripe has the payment as paid, and only then records the
// Transaction and the on-stream TipAlert, once per Checkout Session.
import { base44 } from '@/api/base44Client';

var PENDING_KEY = 'sw_tip_pending';

function creatorAccount(creatorId) {
  if (!creatorId) return Promise.resolve('');
  return base44.entities.CreatorPayout.filter({ creator_id: creatorId }).then(function (rows) {
    var row = rows && rows[0];
    return row && row.stripe_connected && row.stripe_account_id ? row.stripe_account_id : '';
  }, function () { return ''; });
}

var OFFLINE = 'Could not reach payments. Nothing was charged; check your connection and try again.';

function reachable(err) {
  // fetch() rejects with a TypeError when the network is down.
  throw (err && err.name === 'TypeError') ? new Error(OFFLINE) : err;
}

function json(res) {
  return res.json().catch(function () { return {}; }).then(function (j) {
    if (!res.ok) throw new Error(j.error || 'Payment could not be started');
    return j;
  });
}

/*
 * opts: { creatorId, creatorName, roomId, amountUsd, kind: 'tip'|'gift'|'superchat'|'virtual_good',
 *         label, message, sender: { id, full_name }, alert: { animation_type, ... } }
 * Resolves only if checkout could not open (it throws); otherwise the page leaves for Stripe.
 */
// The name a fan sees on checkout and on the thank-you sheet. Screens that
// don't pass one get the creator's public profile name, else none.
function creatorDisplayName(creatorId, given) {
  var name = given && String(given).trim();
  if (name || !creatorId) return Promise.resolve(name || '');
  return base44.entities.CreatorProfile.filter({ user_id: creatorId })
    .then(function (rows) { return (rows && rows[0] && rows[0].display_name) || ''; }, function () { return ''; });
}

// One checkout at a time: a second tap while Stripe is opening reuses the
// first request instead of starting another session. The hold lapses after
// 10 s, on failure, or when the page comes back from the browser's cache.
var opening = null;
var OPENING_MS = 10000;
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pageshow', function (e) { if (e.persisted) opening = null; });
}

export function startStripeTip(opts) {
  if (opening && Date.now() - opening.at < OPENING_MS) return opening.promise;
  var p = openCheckout(opts);
  var mine = { at: Date.now(), promise: p };
  opening = mine;
  p.catch(function () { if (opening === mine) opening = null; });
  return p;
}

function openCheckout(opts) {
  var cents = Math.round(Number(opts.amountUsd) * 100);
  if (!Number.isFinite(cents) || cents < 100) return Promise.reject(new Error('Card payments start at $1'));
  if (cents > 50000) return Promise.reject(new Error('Card payments are up to $500'));
  if (!opts.sender || !opts.sender.id) return Promise.reject(new Error('Sign in to send a payment'));
  if (opts.creatorId && opts.creatorId === opts.sender.id) return Promise.reject(new Error("That's you. Fans see this button on your channel."));
  // Store items bought outside a creator's room are the platform's sale.
  var platformOnly = opts.kind === 'virtual_good' && opts.platformOnly === true;
  return Promise.all([
    platformOnly ? '' : creatorAccount(opts.creatorId),
    platformOnly ? '' : creatorDisplayName(opts.creatorId, opts.creatorName),
  ]).then(function (got) {
    var acct = got[0];
    if (!acct && !platformOnly) throw new Error('This creator has not connected Stripe yet, so card payments are not open.');
    return fetch('/api/tips/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creatorAccount: acct, platformOnly: platformOnly, amountCents: cents, kind: opts.kind || 'tip', label: opts.label || '',
        tier: opts.tier || '', tierId: opts.tierId || '', itemId: opts.itemId || '', creatorId: opts.creatorId || '', creatorName: got[1], roomId: opts.roomId || '',
        senderId: opts.sender.id, senderName: opts.sender.full_name || '', message: opts.message || '',
        returnUrl: window.location.href,
      }),
    }).then(json, reachable);
  }).then(function (r) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify({ id: r.id, alert: opts.alert || null, at: Date.now() })); } catch (e) {}
    window.location.assign(r.url);
    return new Promise(function () {});   // leaving the page
  });
}

function stripParams() {
  try {
    var u = new URL(window.location.href);
    u.searchParams.delete('tip_session');
    u.searchParams.delete('tip');
    window.history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
  } catch (e) {}
}

/* Call once on page load. Resolves to the recorded tip, or null. */
export function completeStripeTipFromUrl(currentUser) {
  var qs;
  try { qs = new URLSearchParams(window.location.search); } catch (e) { return Promise.resolve(null); }
  if (qs.get('tip') === 'cancel') { stripParams(); return Promise.resolve({ cancelled: true }); }
  var id = qs.get('tip_session');
  if (!id || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return Promise.resolve(null);
  var pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch (e) {}
  var alertOpts = pending && pending.id === id ? alertOptsFrom(pending) : {};

  var check = function (tries) {
    return fetch('/api/tips/checkout/' + encodeURIComponent(id)).then(json, reachable).then(function (s) {
      if (s.paid) return s;
      if (tries > 0) return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return check(tries - 1); });
      throw new Error('Stripe has not confirmed this payment yet. If you were charged, refresh this page in a minute.');
    }, function (err) {
      // The check failed (offline, or this session is unknown here). The
      // tip_session stays in the address, so a refresh tries again.
      var why = err && err.message === OFFLINE ? 'We could not reach payments' : 'We could not confirm this payment';
      throw new Error(why + '. If you were charged, refresh this page in a minute, or contact support with reference ' + id + '.');
    });
  };
  return check(6).then(function (s) {
    stripParams();
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
    return recordPaid(currentUser, s, alertOpts);
  }, function (err) { stripParams(); throw err; });
}

function alertOptsFrom(pending) {
  var out = {};
  if (pending && pending.alert) {
    ['animation_type', 'alert_sound', 'alert_color'].forEach(function (k) { if (typeof pending.alert[k] === 'string') out[k] = pending.alert[k]; });
  }
  return out;
}

var RECOVER_MS = 24 * 3600 * 1000;   // Stripe Checkout sessions expire after 24 h

/*
 * A fan who pays and closes the tab before Stripe sends them back never
 * reaches completeStripeTipFromUrl, so the payment went to the creator but
 * the app has no record of it. On the next visit this checks the checkout
 * saved before leaving, once and quietly, and records it if Stripe has it as
 * paid. Unpaid or unknown: nothing is shown. Resolves to the recorded payment
 * (recovered: true) or null.
 */
export function recoverPendingPayment(currentUser) {
  if (!currentUser || !currentUser.id) return Promise.resolve(null);
  try { if (/[?&](tip_session|tip)=/.test(window.location.search)) return Promise.resolve(null); } catch (e) { return Promise.resolve(null); }
  var pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch (e) {}
  if (!pending || typeof pending.id !== 'string' || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(pending.id)) return Promise.resolve(null);
  var forget = function () { try { localStorage.removeItem(PENDING_KEY); } catch (e) {} };
  if (!(Date.now() - Number(pending.at) < RECOVER_MS)) { forget(); return Promise.resolve(null); }
  return fetch('/api/tips/checkout/' + encodeURIComponent(pending.id)).then(json).then(function (s) {
    if (!s.paid) return null;                         // not paid (yet): try again next visit
    if (s.senderId !== currentUser.id) return null;   // another account's payment on this device
    forget();
    return recordPaid(currentUser, s, alertOptsFrom(pending)).then(function (r) {
      return r && (r.recorded || r.duplicate) ? Object.assign({ recovered: true }, r) : r;
    });
  }).catch(function () { return null; });
}

function recordPaid(currentUser, s, alertOpts) {
  if (!currentUser || currentUser.id !== s.senderId) return Object.assign({ recorded: false }, s);
  if (s.kind === 'subscription') {
    return base44.entities.ViewerSubscription.filter({ stripe_checkout_session_id: s.id }).then(function (rows) {
      if (rows && rows.length) return Object.assign({ recorded: false, duplicate: true }, s);
      return base44.entities.ViewerSubscription.create({
        viewer_id: currentUser.id,
        creator_id: s.creatorId,
        tier: s.tier || 'bronze',
        tier_id: s.tierId || '',
        price_usd: s.amountCents / 100,
        stripe_checkout_session_id: s.id,
        stripe_subscription_id: s.subscriptionId || '',
        status: 'active',
        started_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 31 * 86400000).toISOString(),
      }).then(function () { return Object.assign({ recorded: true }, s); });
    });
  }
  if (s.kind === 'ppv') return recordPpv(currentUser, s);
  if (s.kind === 'virtual_good' && s.itemId) return recordStoreItem(currentUser, s);
  return base44.entities.Transaction.filter({ stripe_session_id: s.id }).then(function (rows) {
    if (rows && rows.length) return Object.assign({ recorded: false, duplicate: true }, s);
    var amount = s.amountCents / 100;
    return Promise.all([
      base44.entities.Transaction.create({
        sender_id: currentUser.id,
        sender_name: s.senderName || currentUser.full_name || 'Viewer',
        recipient_id: s.creatorId,
        room_id: s.roomId,
        amount: amount,
        creator_payout: s.creatorCents / 100,
        platform_cut: s.platformCents / 100,
        payment_method: 'card',
        transaction_type: 'direct_support',
        status: 'completed',
        stripe_session_id: s.id,
        processed_at: new Date().toISOString(),
      }),
      base44.entities.TipAlert.create(Object.assign({
        creator_id: s.creatorId,
        room_id: s.roomId,
        sender_id: currentUser.id,
        sender_name: s.senderName || currentUser.full_name || 'Viewer',
        amount_usd: amount,
        message: s.message ? (s.kind === 'tip' ? s.message : s.label + ': ' + s.message) : (s.kind === 'tip' ? '' : s.label),
        animation_type: amount >= 50 ? 'fireworks' : amount >= 10 ? 'confetti' : 'slide_in',
        is_displayed: false,
      }, alertOpts)),
    ]).then(function () { return Object.assign({ recorded: true }, s); });
  });
}

/*
 * Store item: add it to the buyer's inventory once Stripe has the payment,
 * and only if what was paid covers the item's price.
 */
// Store items are delivered by the grantStoreItem backend function, which
// checks the payment with Stripe itself: users can't create inventory rows.
function recordStoreItem(currentUser, s) {
  return base44.functions.invoke('grantStoreItem', { session_id: s.id }).then(function (res) {
    var d = (res && res.data) || res || {};
    if (d.error) throw new Error(d.error);
    return Object.assign({ recorded: !!d.recorded, duplicate: !!d.duplicate, itemName: d.itemName || '' }, s);
  }, function (err) {
    var d = err && err.response && err.response.data;
    var why = (d && d.error) || (err && err.message) || '';
    throw new Error('Your payment went through, but the item could not be added yet' + (why ? ' (' + why + ')' : '') + '. Contact support with reference ' + s.id + '.');
  });
}

/*
 * Pay-per-view: unlock the event once Stripe has the payment, and only if
 * what was paid covers the event's price.
 */
function recordPpv(currentUser, s) {
  return base44.entities.Transaction.filter({ stripe_session_id: s.id }).then(function (rows) {
    if (rows && rows.length) return Object.assign({ recorded: false, duplicate: true }, s);
    return base44.entities.PayPerViewEvent.filter({ id: s.itemId }).then(function (evs) {
      var ev = evs && evs[0];
      if (!ev) throw new Error('Your payment went through, but this event is no longer listed. Contact support with reference ' + s.id + ' for a refund.');
      if (s.amountCents < Math.round(Number(ev.price) * 100)) throw new Error('That payment does not cover this event. Contact support with reference ' + s.id + '.');
      return base44.entities.Transaction.create({
        sender_id: currentUser.id,
        sender_name: s.senderName || currentUser.full_name || 'Viewer',
        recipient_id: s.creatorId,
        room_id: ev.room_id,
        amount: s.amountCents / 100,
        creator_payout: s.creatorCents / 100,
        platform_cut: s.platformCents / 100,
        payment_method: 'card',
        transaction_type: 'ppv',
        status: 'completed',
        stripe_session_id: s.id,
        processed_at: new Date().toISOString(),
      }).then(function (tx) {
        return base44.entities.PayPerViewAccess.create({
          event_id: ev.id,
          user_id: currentUser.id,
          amount_paid: s.amountCents / 100,
          transaction_id: tx && tx.id,
          access_granted_at: new Date().toISOString(),
        });
      }).then(function () { return Object.assign({ recorded: true, eventTitle: ev.title }, s); });
    });
  });
}

/*
 * Fan subscriptions renew, fail and get cancelled at Stripe, not in the app.
 * These helpers ask the SeeWhy server where each one stands and bring the
 * ViewerSubscription rows up to date.
 */
var SUB_RE = /^sub_[A-Za-z0-9]{8,64}$/;
var SYNC_STATUSES = { pending: 1, active: 1, past_due: 1, expired: 1 };   // 'cancelled' is final at Stripe
var BATCH = 25;
var MAX_ROWS = 100;

/* Is this subscription giving access right now? */
export function isSubscriptionActive(row) {
  if (!row) return false;
  // Only subscriptions paid through Stripe count. Rows created without a
  // payment (the old free subscribe buttons) are switched off.
  if (!SUB_RE.test(row.stripe_subscription_id || '')) return false;
  if (row.status === 'past_due') return true;            // Stripe is still retrying the card
  if (row.status !== 'active') return false;
  return !row.expires_at || new Date(row.expires_at).getTime() > Date.now();
}

/* ids → { sub_id: view } from the server; unknown ids are left out. */
export function fetchSubscriptionStatus(ids) {
  var list = (ids || []).filter(function (id, i, a) { return SUB_RE.test(id) && a.indexOf(id) === i; }).slice(0, MAX_ROWS);
  var batches = [];
  for (var i = 0; i < list.length; i += BATCH) batches.push(list.slice(i, i + BATCH));
  return Promise.all(batches.map(function (b) {
    return fetch('/api/tips/subscriptions/status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: b }),
    }).then(json).then(function (r) { return r.subscriptions || []; }, function () { return []; });
  })).then(function (parts) {
    var out = {};
    parts.forEach(function (p) { p.forEach(function (v) { if (v && v.status && v.status !== 'unknown') out[v.id] = v; }); });
    return out;
  });
}

/* What the row should say, given Stripe's view. Only the fields that changed. */
function patchFor(row, v) {
  var want = {
    status: v.status,
    expires_at: v.status === 'cancelled' || v.status === 'expired' ? (v.endedAt || v.currentPeriodEnd || row.expires_at || null) : (v.currentPeriodEnd || row.expires_at || null),
    cancel_at_period_end: !!v.cancelAtPeriodEnd,
    payment_failed: !!v.paymentFailed,
  };
  var patch = {};
  if (row.status !== want.status) patch.status = want.status;
  if (!!row.cancel_at_period_end !== want.cancel_at_period_end) patch.cancel_at_period_end = want.cancel_at_period_end;
  if (!!row.payment_failed !== want.payment_failed) patch.payment_failed = want.payment_failed;
  var t = function (x) { return x ? new Date(x).getTime() : 0; };
  if (want.expires_at && t(row.expires_at) !== t(want.expires_at)) patch.expires_at = want.expires_at;
  return Object.keys(patch).length ? patch : null;
}

/*
 * rows: ViewerSubscription records. Resolves to the same rows with Stripe's
 * current status applied (plus .live, the server's view, and .manageUrl).
 * write: true saves the changes. Only the creator or an admin may update
 * these rows, so the creator's dashboard writes and the fan's views read.
 */
export function syncViewerSubscriptions(rows, opts) {
  rows = rows || [];
  var write = !!(opts && opts.write);
  var ids = rows.filter(function (r) { return r && SYNC_STATUSES[r.status] && SUB_RE.test(r.stripe_subscription_id || ''); })
    .map(function (r) { return r.stripe_subscription_id; });
  if (!ids.length) return Promise.resolve(rows);
  return fetchSubscriptionStatus(ids).then(function (views) {
    var now = new Date().toISOString();
    return Promise.all(rows.map(function (row) {
      var v = row && views[row.stripe_subscription_id];
      if (!v || !SYNC_STATUSES[row.status]) return row;
      var patch = patchFor(row, v);
      var merged = Object.assign({}, row, patch || {}, { live: v, manageUrl: v.manageUrl || null });
      if (!patch || !write) return merged;
      return base44.entities.ViewerSubscription.update(row.id, Object.assign({ last_synced_at: now }, patch))
        .then(function () { return merged; }, function () { return merged; });
    }));
  });
}

/*
 * Card payments can be refunded or disputed after the fact. Resolves to
 * { cs_id: 'paid' | 'partially_refunded' | 'refunded' | 'disputed' | 'unpaid' }.
 * Ids Stripe can't answer for are left out, so callers keep their old answer.
 */
export function fetchPaymentStates(sessionIds) {
  var list = (sessionIds || []).filter(function (id, i, a) { return /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id || '') && a.indexOf(id) === i; }).slice(0, MAX_ROWS);
  var batches = [];
  for (var i = 0; i < list.length; i += BATCH) batches.push(list.slice(i, i + BATCH));
  return Promise.all(batches.map(function (b) {
    return fetch('/api/tips/payments/status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: b }),
    }).then(json).then(function (r) { return r.payments || []; }, function () { return []; });
  })).then(function (parts) {
    var out = {};
    parts.forEach(function (p) { p.forEach(function (v) { if (v && v.state && v.state !== 'unknown') out[v.id] = v.state; }); });
    return out;
  });
}

/* A payment that no longer counts: the money went back, or the bank is deciding. */
export function paymentWithdrawn(state) {
  return state === 'refunded' || state === 'disputed' || state === 'unpaid';
}

/*
 * Earnings rows without the card payments that were refunded or are under
 * dispute. Only rows paid through Stripe Checkout (stripe_session_id) are
 * checked, the newest first, up to MAX_ROWS of them.
 */
export function dropWithdrawn(rows) {
  rows = rows || [];
  var ids = rows.map(function (r) { return r && r.stripe_session_id; }).filter(Boolean);
  if (!ids.length) return Promise.resolve(rows);
  return fetchPaymentStates(ids).then(function (states) {
    return rows.filter(function (r) { return !(r && r.stripe_session_id && paymentWithdrawn(states[r.stripe_session_id])); });
  }, function () { return rows; });
}

/* A creator's paying subscribers right now (card memberships through Stripe). */
export function fetchPaidSubscribers(creatorId) {
  if (!creatorId) return Promise.resolve([]);
  return base44.entities.ViewerSubscription.filter({ creator_id: creatorId }, '-created_date', 500)
    .then(function (rows) { return (rows || []).filter(isSubscriptionActive); }, function () { return []; });
}
