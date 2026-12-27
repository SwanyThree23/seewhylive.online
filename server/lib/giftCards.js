'use strict';
/*
 * Gift cards for one creator's shop (songs, episodes, replays).
 *
 * - Buying one is a normal sale: a Stripe Checkout destination charge, 90%
 *   to the creator's connected account and a 10% application fee, at the
 *   moment it is bought. No money is ever held by the platform.
 * - The buyer gets a gift link to pass on. The link's secret is derived from
 *   the paid Checkout Session (HMAC with a server secret); only its SHA-256
 *   hash is stored, so the database alone can't spend a card.
 * - Spending it: if the card covers the price, the item unlocks with no
 *   second payment (the creator was paid when the card sold); a "gc_" grant
 *   stands in for the Checkout Session. If it covers part, the rest goes
 *   through Checkout and that much of the card is held until the payment
 *   goes through (released if it doesn't within HOLD_MS).
 * - Cards never expire and only work in the shop of the creator they were
 *   bought for. Nothing about the buyer is stored.
 */
var crypto = require('crypto');

var AMOUNTS = [500, 1000, 2500, 5000];
var MIN_CENTS = 50;                 // the card network's smallest charge
var HOLD_MS = 40 * 60 * 1000;       // Checkout Sessions here expire after 30 minutes
var TOKEN_RE = /^[A-Za-z0-9_-]{24}$/;
var GRANT_RE = /^gc_[A-Za-z0-9]{24}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;

function split(cents) {
  var creator = Math.floor(cents * 0.90);
  return { creatorCents: creator, platformCents: cents - creator };
}
function hash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function randomAlnum(n) {
  var abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', out = '';
  while (out.length < n) {
    var b = crypto.randomBytes(n * 2);
    for (var i = 0; i < b.length && out.length < n; i++) if (b[i] < 248) out += abc[b[i] % 62]; // 248 = 4 × 62: no bias
  }
  return out;
}

/*
 * deps: db, getStripe(), lookupCreator(id) → { name, acct }, origin, secret,
 * now (optional).
 */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
// The buyer's receipt, with the gift link to pass on (they may have closed the page).
function receiptEmail(o) {
  var amt = '$' + (o.cents / 100).toFixed(o.cents % 100 ? 2 : 0);
  return {
    subject: 'Your ' + amt + ' gift card for ' + String(o.creatorName).slice(0, 40) + '\u2019s shop',
    html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a140c">' +
      '<h1 style="font-size:22px;margin:0 0 6px">Your gift card is ready</h1>' +
      '<p style="font-size:15px;margin:0 0 18px;color:#4a3f2e">' + esc(amt) + ' for ' + esc(o.creatorName) + '\u2019s shop \u00b7 90% went to the creator \u00b7 never expires</p>' +
      '<p style="font-size:15px;line-height:1.5">Send this link to the person it\u2019s for. They can spend it on ' + esc(o.creatorName) + '\u2019s songs, episodes and replays.</p>' +
      '<p><a href="' + esc(o.link) + '" style="background:#b8902f;color:#1a140c;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Open the gift card</a></p>' +
      '<p style="font-size:13px;color:#6b5d48;line-height:1.5;word-break:break-all">' + esc(o.link) + '</p>' +
      '<p style="font-size:13px;color:#6b5d48;line-height:1.5">Anyone with this link can spend the card, so share it only with them, and keep this email.</p>' +
      '<p style="font-size:12px;color:#6b5d48;margin-top:24px">You got this receipt because you bought a gift card on SeeWhy LIVE. Your card statement shows the charge from Stripe.</p></div>',
  };
}

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS gift_card_settings (creator_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1)');
  db.exec('CREATE TABLE IF NOT EXISTS gift_cards (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, creator_id TEXT NOT NULL, cents INTEGER NOT NULL, ' +
    'session_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_gift_cards_creator ON gift_cards (creator_id, created_at)');
  // state: 'hold' (waiting for the rest to be paid) or 'done'. ref: the Checkout Session or a gc_ grant.
  db.exec('CREATE TABLE IF NOT EXISTS gift_card_uses (ref TEXT PRIMARY KEY, card_id TEXT NOT NULL, item_type TEXT NOT NULL, item_id TEXT NOT NULL, ' +
    'cents INTEGER NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_gift_card_uses_card ON gift_card_uses (card_id)');

  function err(status, msg) { var e = new Error(msg); e.status = status; return e; }
  function enabled(creatorId) {
    var r = db.prepare('SELECT enabled FROM gift_card_settings WHERE creator_id = ?').get(String(creatorId));
    return !r || !!r.enabled;
  }
  function setEnabled(creatorId, on) {
    db.prepare('INSERT INTO gift_card_settings (creator_id, enabled) VALUES (?, ?) ON CONFLICT(creator_id) DO UPDATE SET enabled = excluded.enabled')
      .run(String(creatorId), on ? 1 : 0);
    return { enabled: !!on };
  }
  function tokenFor(sessionId) {
    if (!deps.secret) throw err(503, 'Gift cards aren\u2019t set up on this server.');
    return crypto.createHmac('sha256', String(deps.secret)).update('gift-card:' + sessionId).digest('base64url').slice(0, 24);
  }
  function balance(card) {
    var used = db.prepare("SELECT COALESCE(SUM(cents), 0) AS n FROM gift_card_uses WHERE card_id = ? AND (state = 'done' OR at > ?)").get(card.id, now() - HOLD_MS).n;
    return Math.max(0, card.cents - used);
  }
  function cardOf(token) {
    if (!TOKEN_RE.test(String(token || ''))) return null;
    return db.prepare('SELECT * FROM gift_cards WHERE token_hash = ?').get(hash(token)) || null;
  }
  async function accountReady(acct) {
    if (!ACCT_RE.test(String(acct || ''))) return false;
    try { var a = await deps.getStripe().accounts.retrieve(acct); return !!(a && a.charges_enabled); } catch (e) { return false; }
  }

  // Can this creator's shop sell gift cards right now?
  async function forCreator(creatorId) {
    var c = await Promise.resolve(deps.lookupCreator(creatorId)).catch(function() { return null; });
    var on = !!c && enabled(creatorId) && await accountReady(c.acct);
    return { creatorName: (c && c.name) || 'this creator', open: on, amounts: AMOUNTS };
  }

  // Checkout for a gift card. backPath: the page on this site to return to on cancel.
  async function buy(creatorId, cents, backPath) {
    cents = parseInt(cents, 10);
    if (AMOUNTS.indexOf(cents) < 0) throw err(400, 'Pick one of the gift card amounts.');
    if (!enabled(creatorId)) throw err(409, 'This creator isn\u2019t selling gift cards right now. Nothing was charged.');
    var c = await Promise.resolve(deps.lookupCreator(creatorId)).catch(function() { return null; });
    if (!c || !(await accountReady(c.acct))) throw err(409, 'This creator can\u2019t take payments yet. Nothing was charged.');
    var s = split(cents);
    var metadata = { type: 'giftcard', creatorId: String(creatorId), cents: String(cents), creatorCents: String(s.creatorCents), platformCents: String(s.platformCents),
      title: ('Gift card for ' + c.name).slice(0, 80) };
    var origin = String(deps.origin || '');
    var session = await deps.getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, product_data: { name: 'Gift card: ' + String(c.name).slice(0, 40) + '\u2019s shop',
        description: 'Spend it on their songs, episodes and replays. Never expires.' } } }],
      payment_intent_data: { application_fee_amount: s.platformCents, transfer_data: { destination: c.acct }, metadata: metadata },
      metadata: metadata,
      success_url: origin + '/gift.html?gift_session={CHECKOUT_SESSION_ID}',
      cancel_url: origin + (/^\/[A-Za-z0-9._?=&\/-]*$/.test(String(backPath || '')) ? backPath : '/'),
    });
    return { url: session.url };
  }

  // After payment (the buyer's return, or the webhook): make the card once
  // and give back its link. Safe to call again for the same session.
  async function claim(sessionId) {
    if (!SESSION_RE.test(String(sessionId || ''))) throw err(400, 'Bad gift card link.');
    var have = db.prepare('SELECT * FROM gift_cards WHERE session_id = ?').get(String(sessionId));
    var card = have;
    if (!card) {
      var s = await deps.getStripe().checkout.sessions.retrieve(String(sessionId)).catch(function() { return null; });
      var m = (s && s.metadata) || {};
      var cents = parseInt(m.cents, 10);
      if (!s || m.type !== 'giftcard' || s.payment_status !== 'paid' || AMOUNTS.indexOf(cents) < 0 || parseInt(s.amount_total, 10) !== cents || !m.creatorId) {
        throw err(403, 'This gift card isn\u2019t paid for.');
      }
      var token = tokenFor(s.id);
      db.prepare('INSERT OR IGNORE INTO gift_cards (id, token_hash, creator_id, cents, session_id, created_at) VALUES (?,?,?,?,?,?)')
        .run(randomAlnum(12), hash(token), String(m.creatorId), cents, s.id, now());
      card = db.prepare('SELECT * FROM gift_cards WHERE session_id = ?').get(s.id);
    }
    var c = await Promise.resolve(deps.lookupCreator(card.creator_id)).catch(function() { return null; });
    return { created: !have, cents: card.cents, creatorId: card.creator_id, creatorName: (c && c.name) || 'the creator',
      link: String(deps.origin || '') + '/gift.html?card=' + tokenFor(card.session_id) };
  }

  // What the card holder sees: who it's for and what's left.
  async function info(token) {
    var card = cardOf(token);
    if (!card) throw err(404, 'This gift card link doesn\u2019t work.');
    var c = await Promise.resolve(deps.lookupCreator(card.creator_id)).catch(function() { return null; });
    return { creatorId: card.creator_id, creatorName: (c && c.name) || 'the creator', cents: card.cents, balanceCents: balance(card) };
  }

  // How much of a price the card covers. Never leaves a remainder under the
  // smallest card charge: then it covers a bit less.
  function plan(token, creatorId, priceCents) {
    var card = cardOf(token);
    if (!card) throw err(400, 'This gift card link doesn\u2019t work.');
    if (card.creator_id !== String(creatorId)) throw err(400, 'This gift card is for a different creator\u2019s shop.');
    var left = balance(card);
    if (left <= 0) throw err(400, 'This gift card has been spent.');
    var use = Math.min(left, priceCents);
    if (use < priceCents && priceCents - use < MIN_CENTS) use = priceCents - MIN_CENTS;
    if (use <= 0) throw err(400, 'There isn\u2019t enough left on this gift card to use here.');
    return { card: card, balanceCents: left, useCents: use, payCents: priceCents - use };
  }
  function quote(token, creatorId, priceCents) {
    var p = plan(token, creatorId, priceCents);
    return { balanceCents: p.balanceCents, useCents: p.useCents, payCents: p.payCents, priceCents: priceCents };
  }

  // The whole price on the card: a grant that unlocks the item at once.
  var spendAll = db.transaction(function(token, creatorId, itemType, itemId, priceCents) {
    var p = plan(token, creatorId, priceCents);
    if (p.payCents !== 0) throw err(409, 'The gift card no longer covers this. Try again.');
    var ref = 'gc_' + randomAlnum(24);
    db.prepare("INSERT INTO gift_card_uses (ref, card_id, item_type, item_id, cents, state, at) VALUES (?,?,?,?,?,'done',?)").run(ref, p.card.id, itemType, String(itemId), p.useCents, now());
    return ref;
  });
  // Part of the price: held until the Checkout Session for the rest is paid.
  var holdPart = db.transaction(function(token, creatorId, itemType, itemId, priceCents) {
    var p = plan(token, creatorId, priceCents);
    var ref = 'hold_' + randomAlnum(24);
    db.prepare("INSERT INTO gift_card_uses (ref, card_id, item_type, item_id, cents, state, at) VALUES (?,?,?,?,?,'hold',?)").run(ref, p.card.id, itemType, String(itemId), p.useCents, now());
    return { ref: ref, useCents: p.useCents, payCents: p.payCents };
  });
  function attachSession(holdRef, sessionId) { db.prepare('UPDATE gift_card_uses SET ref = ? WHERE ref = ?').run(String(sessionId), holdRef); }
  function release(holdRef) { db.prepare("DELETE FROM gift_card_uses WHERE ref = ? AND state = 'hold'").run(holdRef); }
  // The rest was paid: the held part is spent for good (idempotent).
  function confirm(sessionId) { db.prepare("UPDATE gift_card_uses SET state = 'done' WHERE ref = ?").run(String(sessionId)); }
  // A full-card grant: which item it unlocks, or null.
  function grant(ref) {
    if (!GRANT_RE.test(String(ref || ''))) return null;
    var u = db.prepare("SELECT * FROM gift_card_uses WHERE ref = ? AND state = 'done'").get(String(ref));
    return u ? { itemType: u.item_type, itemId: u.item_id, cents: u.cents } : null;
  }

  // The creator's view: on or off, cards sold and what's still to be spent.
  function mine(creatorId) {
    var cards = db.prepare('SELECT * FROM gift_cards WHERE creator_id = ? ORDER BY created_at DESC LIMIT 200').all(String(creatorId));
    var views = cards.map(function(c) { return { id: c.id, cents: c.cents, balanceCents: balance(c), createdAt: c.created_at }; });
    return { enabled: enabled(creatorId), amounts: AMOUNTS, sold: views.length,
      soldCents: views.reduce(function(a, v) { return a + v.cents; }, 0),
      leftCents: views.reduce(function(a, v) { return a + v.balanceCents; }, 0), cards: views.slice(0, 50) };
  }

  function purgeUser(creatorId) {
    var ids = db.prepare('SELECT id FROM gift_cards WHERE creator_id = ?').all(String(creatorId)).map(function(r) { return r.id; });
    ids.forEach(function(id) { db.prepare('DELETE FROM gift_card_uses WHERE card_id = ?').run(id); });
    db.prepare('DELETE FROM gift_cards WHERE creator_id = ?').run(String(creatorId));
    db.prepare('DELETE FROM gift_card_settings WHERE creator_id = ?').run(String(creatorId));
  }

  return { enabled: enabled, setEnabled: setEnabled, forCreator: forCreator, buy: buy, claim: claim, info: info, quote: quote,
    spendAll: spendAll, holdPart: holdPart, attachSession: attachSession, release: release, confirm: confirm, grant: grant, mine: mine, purgeUser: purgeUser };
}

module.exports = { create: create, receiptEmail: receiptEmail, AMOUNTS: AMOUNTS, MIN_CENTS: MIN_CENTS, HOLD_MS: HOLD_MS, TOKEN_RE: TOKEN_RE, GRANT_RE: GRANT_RE };
