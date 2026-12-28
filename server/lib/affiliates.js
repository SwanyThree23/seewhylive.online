'use strict';
/*
 * Affiliate programs.
 *
 *  Platform affiliates: anyone who brings a creator to SeeWhy LIVE earns
 *    PLATFORM_RATE of that creator's plan payments for their first 12 months.
 *    Paid out of the platform's own revenue.
 *
 *  Creator affiliates: a creator opens a program and picks a rate (5-30%).
 *    Fans and promoters share the creator's links; when someone they sent buys
 *    (PPV, gifts, tips), the affiliate earns that rate. It comes out of the
 *    creator's 90% at the moment of sale (the platform fee stays 10%), and the
 *    platform pays it on to the affiliate.
 *
 *  Content affiliates: creators pin their own affiliate/product links to their
 *    room and replays. Clicks are counted; the merchant pays the creator directly.
 *
 * Commissions are held HOLD_DAYS (refund window) before they can be paid out.
 */
var crypto = require('crypto');

var PLATFORM_RATE_BPS = 2000;          // 20% of plan payments
var PLATFORM_MONTHS = 12;
var CREATOR_RATE_MIN = 500, CREATOR_RATE_MAX = 3000;
var WINDOW_DAYS = 30;                  // attribution window after a click
var HOLD_DAYS = 30;
var MIN_PAYOUT_CENTS = 2500;

function httpsUrl(u) { try { var x = new URL(String(u)); return x.protocol === 'https:' ? x.toString() : null; } catch (e) { return null; } }
function newCode() { return crypto.randomBytes(4).toString('hex').toUpperCase(); }

function create(opts) {
  var db = opts.db;
  var now = opts.now || function () { return Math.floor(Date.now() / 1000); };
  var legacyReferrer = opts.legacyReferrer || function () { return null; };

  db.exec([
    'CREATE TABLE IF NOT EXISTS affiliate_programs (creator_id TEXT PRIMARY KEY, rate_bps INTEGER NOT NULL, window_days INTEGER NOT NULL DEFAULT 30,',
    " active INTEGER NOT NULL DEFAULT 1, terms TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);",
    "CREATE TABLE IF NOT EXISTS affiliates (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, scope TEXT NOT NULL, creator_id TEXT NOT NULL DEFAULT '',",
    " code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, UNIQUE (owner_id, scope, creator_id));",
    "CREATE TABLE IF NOT EXISTS affiliate_attributions (buyer_id TEXT NOT NULL, scope TEXT NOT NULL, creator_id TEXT NOT NULL DEFAULT '', affiliate_id TEXT NOT NULL,",
    ' expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (buyer_id, scope, creator_id));',
    'CREATE TABLE IF NOT EXISTS affiliate_commissions (id TEXT PRIMARY KEY, affiliate_id TEXT NOT NULL, owner_id TEXT NOT NULL, scope TEXT NOT NULL,',
    " creator_id TEXT NOT NULL DEFAULT '', buyer_id TEXT, source_type TEXT NOT NULL, source_ref TEXT NOT NULL, sale_cents INTEGER NOT NULL,",
    " commission_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', available_at INTEGER NOT NULL, payout_id TEXT, created_at INTEGER NOT NULL,",
    ' UNIQUE (affiliate_id, source_ref));',
    'CREATE INDEX IF NOT EXISTS idx_aff_comm_owner ON affiliate_commissions (owner_id, status);',
    "CREATE TABLE IF NOT EXISTS affiliate_payouts (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, cents INTEGER NOT NULL, method TEXT NOT NULL, ref TEXT, status TEXT NOT NULL, created_at INTEGER NOT NULL);",
    "CREATE TABLE IF NOT EXISTS content_links (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, room_id TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, url TEXT NOT NULL,",
    " merchant TEXT NOT NULL DEFAULT '', price_text TEXT NOT NULL DEFAULT '', image_url TEXT, pinned INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,",
    ' clicks INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);',
    'CREATE INDEX IF NOT EXISTS idx_content_links ON content_links (creator_id, active);',
  ].join('\n'));

  /* ── Programs and affiliate accounts ────────────────────────────── */
  function setProgram(creatorId, b) {
    b = b || {};
    var rate = Math.round(Number(b.ratePct) * 100);
    if (!(rate >= CREATOR_RATE_MIN && rate <= CREATOR_RATE_MAX)) return { error: 'rate must be between 5% and 30%' };
    var win = Math.min(90, Math.max(1, Math.floor(Number(b.windowDays) || WINDOW_DAYS)));
    var t = now();
    db.prepare('INSERT INTO affiliate_programs (creator_id, rate_bps, window_days, active, terms, created_at, updated_at) VALUES (?,?,?,?,?,?,?) ' +
      'ON CONFLICT(creator_id) DO UPDATE SET rate_bps = excluded.rate_bps, window_days = excluded.window_days, active = excluded.active, terms = excluded.terms, updated_at = excluded.updated_at')
      .run(String(creatorId), rate, win, b.active === false ? 0 : 1, String(b.terms || '').slice(0, 500), t, t);
    return { program: program(creatorId) };
  }
  function program(creatorId) {
    var r = db.prepare('SELECT * FROM affiliate_programs WHERE creator_id = ?').get(String(creatorId || ''));
    return r && { creatorId: r.creator_id, ratePct: r.rate_bps / 100, windowDays: r.window_days, active: !!r.active, terms: r.terms };
  }

  function join(ownerId, scope, creatorId) {
    if (scope !== 'platform' && scope !== 'creator') return { error: 'scope must be platform or creator' };
    var cid = scope === 'creator' ? String(creatorId || '') : '';
    if (scope === 'creator') {
      var p = program(cid);
      if (!p || !p.active) return { error: 'That creator does not have an affiliate program' };
      if (cid === String(ownerId)) return { error: 'You cannot be an affiliate of your own program' };
    }
    var r = db.prepare('SELECT * FROM affiliates WHERE owner_id = ? AND scope = ? AND creator_id = ?').get(String(ownerId), scope, cid);
    if (!r) {
      var code; do { code = newCode(); } while (db.prepare('SELECT 1 FROM affiliates WHERE code = ?').get(code));
      db.prepare('INSERT INTO affiliates (id, owner_id, scope, creator_id, code, created_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), String(ownerId), scope, cid, code, now());
      r = db.prepare('SELECT * FROM affiliates WHERE owner_id = ? AND scope = ? AND creator_id = ?').get(String(ownerId), scope, cid);
    }
    return { affiliate: { id: r.id, code: r.code, scope: r.scope, creatorId: r.creator_id || null, status: r.status } };
  }
  function setStatus(affiliateId, status) {
    if (['active', 'paused', 'banned'].indexOf(status) === -1) return false;
    var c = db.prepare('UPDATE affiliates SET status = ? WHERE id = ?').run(status, String(affiliateId)).changes;
    if (c && status === 'banned') db.prepare("UPDATE affiliate_commissions SET status = 'reversed' WHERE affiliate_id = ? AND status = 'pending'").run(String(affiliateId));
    return c > 0;
  }

  /* A visitor arrived through ?aff=CODE. First click keeps the credit for the window. */
  function attribute(buyerId, code) {
    var a = db.prepare("SELECT * FROM affiliates WHERE code = ? AND status = 'active'").get(String(code || '').toUpperCase());
    if (!a) return { error: 'unknown code' };
    if (a.owner_id === String(buyerId)) return { error: 'self-referral' };
    if (a.scope === 'creator' && a.creator_id === String(buyerId)) return { error: 'self-referral' };
    var t = now();
    var win = a.scope === 'creator' ? ((program(a.creator_id) || {}).windowDays || WINDOW_DAYS) : PLATFORM_MONTHS * 31;
    var cur = db.prepare('SELECT * FROM affiliate_attributions WHERE buyer_id = ? AND scope = ? AND creator_id = ?').get(String(buyerId), a.scope, a.creator_id);
    if (cur && cur.expires_at > t) return { ok: true, kept: cur.affiliate_id === a.id };
    db.prepare('INSERT INTO affiliate_attributions (buyer_id, scope, creator_id, affiliate_id, expires_at, created_at) VALUES (?,?,?,?,?,?) ' +
      'ON CONFLICT(buyer_id, scope, creator_id) DO UPDATE SET affiliate_id = excluded.affiliate_id, expires_at = excluded.expires_at, created_at = excluded.created_at')
      .run(String(buyerId), a.scope, a.creator_id, a.id, t + win * 86400, t);
    return { ok: true, scope: a.scope };
  }

  function activeAffiliate(buyerId, scope, creatorId) {
    var r = db.prepare('SELECT a.* FROM affiliate_attributions x JOIN affiliates a ON a.id = x.affiliate_id WHERE x.buyer_id = ? AND x.scope = ? AND x.creator_id = ? AND x.expires_at > ?')
      .get(String(buyerId || ''), scope, String(creatorId || ''), now());
    return r && r.status === 'active' ? r : null;
  }

  /* At charge time: how much of a fan payment goes to the creator's affiliate.
     Comes out of the creator's share; capped so the creator always keeps most of it. */
  function creatorCut(creatorId, buyerId, amountCents, creatorShareCents) {
    if (!creatorId || !buyerId || buyerId === creatorId) return { cents: 0, meta: {} };
    var p = program(creatorId); if (!p || !p.active) return { cents: 0, meta: {} };
    var a = activeAffiliate(buyerId, 'creator', creatorId); if (!a || a.owner_id === String(buyerId)) return { cents: 0, meta: {} };
    var cents = Math.min(Math.floor(amountCents * p.ratePct / 100), Math.floor(creatorShareCents * 0.5));
    if (cents < 1) return { cents: 0, meta: {} };
    return { cents: cents, meta: { aff_id: a.id, aff_cents: String(cents), aff_creator: String(creatorId), aff_buyer: String(buyerId) } };
  }

  function record(a, scope, creatorId, buyerId, sourceType, sourceRef, saleCents, commissionCents) {
    if (!a || commissionCents < 1) return null;
    var id = crypto.randomUUID(), t = now();
    var info = db.prepare('INSERT OR IGNORE INTO affiliate_commissions (id, affiliate_id, owner_id, scope, creator_id, buyer_id, source_type, source_ref, sale_cents, commission_cents, available_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, a.id, a.owner_id, scope, String(creatorId || ''), buyerId ? String(buyerId) : null, sourceType, String(sourceRef), saleCents, commissionCents, t + HOLD_DAYS * 86400, t);
    return info.changes ? id : null;
  }

  /* payment_intent.succeeded carrying aff_* metadata (the cut was already taken in the fee) */
  function recordCreatorSale(pi) {
    var m = pi.metadata || {};
    if (!m.aff_id) return null;
    var a = db.prepare('SELECT * FROM affiliates WHERE id = ?').get(String(m.aff_id));
    return record(a, 'creator', m.aff_creator, m.aff_buyer, String(m.type || m.service || 'sale'), pi.id, pi.amount_received || pi.amount || 0, parseInt(m.aff_cents, 10) || 0);
  }

  /* invoice.paid for a creator's plan: platform affiliate gets PLATFORM_RATE for 12 months */
  function recordPlanPayment(userId, invoiceId, paidCents) {
    if (!userId || !(paidCents > 0)) return null;
    var a = activeAffiliate(userId, 'platform', '');
    if (!a) {
      var legacy = legacyReferrer(userId);   // old ?referral codes keep earning
      if (legacy && legacy !== userId) {
        var j = join(legacy, 'platform');
        a = db.prepare('SELECT * FROM affiliates WHERE id = ?').get(j.affiliate.id);
        db.prepare('INSERT OR IGNORE INTO affiliate_attributions (buyer_id, scope, creator_id, affiliate_id, expires_at, created_at) VALUES (?,?,?,?,?,?)')
          .run(String(userId), 'platform', '', a.id, now() + PLATFORM_MONTHS * 31 * 86400, now());
      }
    }
    if (!a || a.status !== 'active') return null;
    return record(a, 'platform', '', userId, 'plan', invoiceId, paidCents, Math.floor(paidCents * PLATFORM_RATE_BPS / 10000));
  }

  function reverse(sourceRef) {
    return db.prepare("UPDATE affiliate_commissions SET status = 'reversed' WHERE source_ref = ? AND status IN ('pending','approved')").run(String(sourceRef || '')).changes;
  }

  /* Move held commissions past the refund window to approved. */
  function release() {
    return db.prepare("UPDATE affiliate_commissions SET status = 'approved' WHERE status = 'pending' AND available_at <= ?").run(now()).changes;
  }

  function summary(ownerId) {
    release();
    var rows = db.prepare('SELECT status, COALESCE(SUM(commission_cents),0) AS c, COUNT(*) AS n FROM affiliate_commissions WHERE owner_id = ? GROUP BY status').all(String(ownerId));
    var s = { pendingCents: 0, approvedCents: 0, paidCents: 0, reversedCents: 0, sales: 0, minPayoutCents: MIN_PAYOUT_CENTS, holdDays: HOLD_DAYS };
    rows.forEach(function (r) { s[r.status + 'Cents'] = r.c; if (r.status !== 'reversed') s.sales += r.n; });
    var accounts = db.prepare('SELECT id, code, scope, creator_id, status FROM affiliates WHERE owner_id = ? ORDER BY created_at').all(String(ownerId))
      .map(function (a) { return { id: a.id, code: a.code, scope: a.scope, creatorId: a.creator_id || null, status: a.status, program: a.scope === 'creator' ? program(a.creator_id) : { ratePct: PLATFORM_RATE_BPS / 100, months: PLATFORM_MONTHS } }; });
    var recent = db.prepare('SELECT scope, source_type, sale_cents, commission_cents, status, created_at FROM affiliate_commissions WHERE owner_id = ? ORDER BY created_at DESC LIMIT 25').all(String(ownerId));
    return { totals: s, accounts: accounts, recent: recent };
  }

  /* For the creator: what their program has driven and paid out. */
  function programStats(creatorId) {
    var r = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(sale_cents),0) AS sales, COALESCE(SUM(commission_cents),0) AS paid FROM affiliate_commissions WHERE scope = 'creator' AND creator_id = ? AND status != 'reversed'").get(String(creatorId));
    var affs = db.prepare("SELECT COUNT(*) AS n FROM affiliates WHERE scope = 'creator' AND creator_id = ? AND status = 'active'").get(String(creatorId));
    return { program: program(creatorId), affiliates: affs.n, sales: r.n, salesCents: r.sales, commissionCents: r.paid };
  }

  /* Admin payout run: approved balances at or above the minimum. */
  function payable() {
    release();
    return db.prepare("SELECT owner_id, SUM(commission_cents) AS cents, COUNT(*) AS n FROM affiliate_commissions WHERE status = 'approved' GROUP BY owner_id HAVING cents >= ?").all(MIN_PAYOUT_CENTS);
  }
  function markPaid(ownerId, method, ref) {
    var rows = db.prepare("SELECT id, commission_cents FROM affiliate_commissions WHERE owner_id = ? AND status = 'approved'").all(String(ownerId));
    var cents = rows.reduce(function (s, r) { return s + r.commission_cents; }, 0);
    if (!cents) return null;
    var id = crypto.randomUUID();
    db.transaction(function () {
      db.prepare('INSERT INTO affiliate_payouts (id, owner_id, cents, method, ref, status, created_at) VALUES (?,?,?,?,?,?,?)').run(id, String(ownerId), cents, method, ref || null, 'paid', now());
      var st = db.prepare("UPDATE affiliate_commissions SET status = 'paid', payout_id = ? WHERE id = ?");
      rows.forEach(function (r) { st.run(id, r.id); });
    })();
    return { id: id, cents: cents };
  }

  /* ── Content affiliate links ────────────────────────────────────── */
  function addLink(creatorId, b) {
    b = b || {};
    var url = httpsUrl(b.url); if (!url) return { error: 'link must be an https URL' };
    var title = String(b.title || '').trim(); if (title.length < 2 || title.length > 80) return { error: 'title must be 2-80 characters' };
    var image = b.imageUrl ? httpsUrl(b.imageUrl) : null; if (b.imageUrl && !image) return { error: 'image must be an https URL' };
    var count = db.prepare('SELECT COUNT(*) AS n FROM content_links WHERE creator_id = ? AND active = 1').get(String(creatorId)).n;
    if (count >= 50) return { error: 'You can have up to 50 active links' };
    var id = crypto.randomUUID();
    db.prepare('INSERT INTO content_links (id, creator_id, room_id, title, url, merchant, price_text, image_url, pinned, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, String(creatorId), String(b.roomId || '').slice(0, 64), title, url, String(b.merchant || '').slice(0, 60), String(b.priceText || '').slice(0, 20), image, b.pinned ? 1 : 0, now());
    return { link: linkView(db.prepare('SELECT * FROM content_links WHERE id = ?').get(id), true) };
  }
  function linkView(r, owner) {
    var v = { id: r.id, title: r.title, merchant: r.merchant, priceText: r.price_text, imageUrl: r.image_url, pinned: !!r.pinned, affiliate: true };
    if (owner) Object.assign(v, { url: r.url, roomId: r.room_id || null, clicks: r.clicks, active: !!r.active });
    return v;
  }
  function linksFor(creatorId, roomId, owner) {
    var rows = db.prepare("SELECT * FROM content_links WHERE creator_id = ? AND active = 1 AND (room_id = '' OR room_id = ?) ORDER BY pinned DESC, created_at DESC LIMIT 50").all(String(creatorId || ''), String(roomId || ''));
    return rows.map(function (r) { return linkView(r, owner); });
  }
  // One link as the public sees it, only while it is still active.
  function publicLink(id) { var r = db.prepare('SELECT * FROM content_links WHERE id = ? AND active = 1').get(String(id || '')); return r ? linkView(r, false) : null; }
  function myLinks(creatorId) { return db.prepare('SELECT * FROM content_links WHERE creator_id = ? ORDER BY active DESC, pinned DESC, created_at DESC').all(String(creatorId)).map(function (r) { return linkView(r, true); }); }
  function updateLink(creatorId, id, b) {
    var r = db.prepare('SELECT * FROM content_links WHERE id = ? AND creator_id = ?').get(String(id), String(creatorId));
    if (!r) return false;
    db.prepare('UPDATE content_links SET pinned = ?, active = ? WHERE id = ?').run(b.pinned === undefined ? r.pinned : (b.pinned ? 1 : 0), b.active === undefined ? r.active : (b.active ? 1 : 0), r.id);
    return true;
  }
  function clickLink(id) {
    var r = db.prepare('SELECT url FROM content_links WHERE id = ? AND active = 1').get(String(id || ''));
    if (!r) return null;
    db.prepare('UPDATE content_links SET clicks = clicks + 1 WHERE id = ?').run(String(id));
    return r.url;
  }

  return { setProgram: setProgram, program: program, join: join, setStatus: setStatus, attribute: attribute, creatorCut: creatorCut,
    recordCreatorSale: recordCreatorSale, recordPlanPayment: recordPlanPayment, reverse: reverse, release: release, summary: summary,
    programStats: programStats, payable: payable, markPaid: markPaid, addLink: addLink, linksFor: linksFor, myLinks: myLinks,
    updateLink: updateLink, clickLink: clickLink, publicLink: publicLink };
}

module.exports = { create: create, PLATFORM_RATE_BPS: PLATFORM_RATE_BPS, PLATFORM_MONTHS: PLATFORM_MONTHS, HOLD_DAYS: HOLD_DAYS, MIN_PAYOUT_CENTS: MIN_PAYOUT_CENTS };
