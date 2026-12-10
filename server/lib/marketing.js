'use strict';
/*
 * Growth tools: promo codes, stream boosts (promoted placement in Discover),
 * ad placements (house ads and sponsors), campaign attribution, share kits.
 *
 * Boosts and plan fees are services a creator buys from the platform. They are
 * not creator earnings, so the 90/10 split (which covers every payment a fan
 * makes to a creator) does not apply to them.
 */
var crypto = require('crypto');

var BOOSTS = {
  spark: { id: 'spark', name: 'Spark', hours: 1, cents: 499, blurb: 'Top of Discover for 1 hour' },
  flame: { id: 'flame', name: 'Flame', hours: 6, cents: 1499, blurb: 'Top of Discover for 6 hours' },
  blaze: { id: 'blaze', name: 'Blaze', hours: 24, cents: 2999, blurb: 'Top of Discover for a full day' },
};
var PLACEMENTS = ['discover', 'room_banner', 'replay'];
var CHANNELS = ['x', 'instagram', 'tiktok', 'facebook', 'youtube', 'whatsapp', 'email', 'sms', 'qr'];
var CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,23}$/;
var UTM_RE = /[^\w.\- ]/g;

function cleanUtm(v) { return String(v || '').replace(UTM_RE, '').trim().slice(0, 80); }
function httpsUrl(u) {
  try { var x = new URL(String(u)); return x.protocol === 'https:' ? x.toString() : null; } catch (e) { return null; }
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || function () { return Math.floor(Date.now() / 1000); };

  db.exec([
    "CREATE TABLE IF NOT EXISTS promo_codes (code TEXT PRIMARY KEY, kind TEXT NOT NULL, value INTEGER NOT NULL, applies_to TEXT NOT NULL DEFAULT 'all',",
    " plans TEXT NOT NULL DEFAULT '', max_redemptions INTEGER NOT NULL DEFAULT 0, redeemed INTEGER NOT NULL DEFAULT 0, per_user INTEGER NOT NULL DEFAULT 1,",
    " starts_at INTEGER, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1, note TEXT NOT NULL DEFAULT '', stripe_promotion_code TEXT,",
    " created_by TEXT, created_at INTEGER NOT NULL);",
    'CREATE TABLE IF NOT EXISTS promo_redemptions (code TEXT NOT NULL, user_id TEXT NOT NULL, ref TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (code, user_id, ref));',
    "CREATE TABLE IF NOT EXISTS stream_boosts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, room_id TEXT NOT NULL, package TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',",
    ' source TEXT NOT NULL, amount_cents INTEGER NOT NULL DEFAULT 0, promo_code TEXT, payment_ref TEXT, starts_at INTEGER, ends_at INTEGER,',
    ' impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);',
    'CREATE INDEX IF NOT EXISTS idx_boosts_live ON stream_boosts (status, ends_at);',
    "CREATE TABLE IF NOT EXISTS ad_placements (id TEXT PRIMARY KEY, placement TEXT NOT NULL, advertiser TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',",
    " image_url TEXT, link_url TEXT NOT NULL, cta TEXT NOT NULL DEFAULT 'Learn more', starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, weight INTEGER NOT NULL DEFAULT 1,",
    ' active INTEGER NOT NULL DEFAULT 1, impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at INTEGER NOT NULL);',
    'CREATE TABLE IF NOT EXISTS marketing_touches (id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL, user_id TEXT, source TEXT, medium TEXT, campaign TEXT,',
    ' content TEXT, term TEXT, ref TEXT, landing TEXT, created_at INTEGER NOT NULL);',
    'CREATE INDEX IF NOT EXISTS idx_touch_visitor ON marketing_touches (visitor_id);',
    'CREATE INDEX IF NOT EXISTS idx_touch_user ON marketing_touches (user_id);',
    'CREATE TABLE IF NOT EXISTS marketing_conversions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, value_cents INTEGER NOT NULL DEFAULT 0,',
    ' source TEXT, medium TEXT, campaign TEXT, ref TEXT, created_at INTEGER NOT NULL);',
  ].join('\n'));

  /* ── Promo codes ─────────────────────────────────────────────────────── */
  function validateNewCode(b) {
    b = b || {};
    var code = String(b.code || '').trim().toUpperCase();
    if (!CODE_RE.test(code)) return { error: 'code must be 3-24 letters, numbers, - or _' };
    var kind = String(b.kind || '');
    if (['percent', 'amount', 'trial_days'].indexOf(kind) === -1) return { error: 'kind must be percent, amount or trial_days' };
    var value = Math.floor(Number(b.value));
    if (!(value > 0)) return { error: 'value must be a positive whole number' };
    if (kind === 'percent' && value > 100) return { error: 'percent cannot exceed 100' };
    if (kind === 'trial_days' && value > 90) return { error: 'trial cannot exceed 90 days' };
    var appliesTo = ['all', 'plans', 'boosts'].indexOf(b.appliesTo) !== -1 ? b.appliesTo : 'all';
    if (kind === 'trial_days' && appliesTo === 'boosts') return { error: 'trial days only apply to plans' };
    var plans = Array.isArray(b.plans) ? b.plans.filter(function (p) { return ['creator', 'pro', 'studio'].indexOf(p) !== -1; }).join(',') : '';
    var exp = b.expiresAt ? Math.floor(Number(b.expiresAt)) : null;
    if (exp && exp <= now()) return { error: 'expiry is in the past' };
    return { promo: { code: code, kind: kind, value: value, applies_to: appliesTo, plans: plans,
      max_redemptions: Math.max(0, Math.floor(Number(b.maxRedemptions) || 0)), per_user: b.perUser === false ? 0 : 1,
      starts_at: b.startsAt ? Math.floor(Number(b.startsAt)) : null, expires_at: exp, note: String(b.note || '').slice(0, 200) } };
  }

  function createPromo(b, by, stripePromotionCode) {
    var v = validateNewCode(b); if (v.error) return v;
    var p = v.promo;
    if (db.prepare('SELECT 1 FROM promo_codes WHERE code = ?').get(p.code)) return { error: 'code already exists' };
    db.prepare('INSERT INTO promo_codes (code, kind, value, applies_to, plans, max_redemptions, per_user, starts_at, expires_at, note, stripe_promotion_code, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(p.code, p.kind, p.value, p.applies_to, p.plans, p.max_redemptions, p.per_user, p.starts_at, p.expires_at, p.note, stripePromotionCode || null, by || null, now());
    return { promo: publicPromo(db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(p.code)) };
  }

  function publicPromo(r) {
    return r && { code: r.code, kind: r.kind, value: r.value, appliesTo: r.applies_to, plans: r.plans ? r.plans.split(',') : [],
      maxRedemptions: r.max_redemptions, redeemed: r.redeemed, expiresAt: r.expires_at, active: !!r.active, note: r.note, stripe: !!r.stripe_promotion_code };
  }

  /* Can this user use this code for this purchase? what: 'plans' | 'boosts' */
  function checkPromo(code, userId, what, plan) {
    var r = db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(String(code || '').trim().toUpperCase());
    var t = now();
    if (!r || !r.active) return { error: 'That code is not valid' };
    if (r.starts_at && t < r.starts_at) return { error: 'That code is not active yet' };
    if (r.expires_at && t >= r.expires_at) return { error: 'That code has expired' };
    if (r.max_redemptions && r.redeemed >= r.max_redemptions) return { error: 'That code has been fully used' };
    if (r.applies_to !== 'all' && r.applies_to !== what) return { error: 'That code does not apply here' };
    if (what === 'plans' && plan && r.plans && r.plans.split(',').indexOf(plan) === -1) return { error: 'That code is for a different plan' };
    if (r.per_user && userId && db.prepare('SELECT 1 FROM promo_redemptions WHERE code = ? AND user_id = ?').get(r.code, String(userId))) return { error: 'You have already used that code' };
    return { promo: publicPromo(r), stripePromotionCode: r.stripe_promotion_code || null };
  }

  function discounted(cents, promo) {
    if (!promo) return cents;
    if (promo.kind === 'percent') return Math.max(0, Math.round(cents * (100 - promo.value) / 100));
    if (promo.kind === 'amount') return Math.max(0, cents - promo.value);
    return cents;
  }

  function redeem(code, userId, ref) {
    var c = String(code || '').toUpperCase();
    var info = db.prepare('INSERT OR IGNORE INTO promo_redemptions (code, user_id, ref, created_at) VALUES (?,?,?,?)').run(c, String(userId), String(ref || ''), now());
    if (info.changes) db.prepare('UPDATE promo_codes SET redeemed = redeemed + 1 WHERE code = ?').run(c);
    return !!info.changes;
  }

  function listPromos() { return db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC LIMIT 200').all().map(publicPromo); }
  function setPromoActive(code, on) { return db.prepare('UPDATE promo_codes SET active = ? WHERE code = ?').run(on ? 1 : 0, String(code).toUpperCase()).changes > 0; }

  /* ── Boosts ──────────────────────────────────────────────────────────── */
  function quoteBoost(pkg, promo) {
    var b = BOOSTS[pkg]; if (!b) return { error: 'package must be spark, flame or blaze' };
    var cents = discounted(b.cents, promo);
    return { package: b, cents: cents, discountCents: b.cents - cents };
  }

  function startBoost(userId, roomId, pkg, source, o) {
    o = o || {};
    var b = BOOSTS[pkg]; if (!b) return { error: 'package must be spark, flame or blaze' };
    if (!roomId || String(roomId).length > 64) return { error: 'roomId required' };
    var id = crypto.randomUUID(), t = now();
    var live = source !== 'paid' || o.amountCents === 0;
    db.prepare('INSERT INTO stream_boosts (id, user_id, room_id, package, status, source, amount_cents, promo_code, payment_ref, starts_at, ends_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, String(userId), String(roomId), pkg, live ? 'active' : 'pending', source, o.amountCents || 0, o.promoCode || null, o.paymentRef || null,
        live ? t : null, live ? t + b.hours * 3600 : null, t);
    return { boost: boostView(db.prepare('SELECT * FROM stream_boosts WHERE id = ?').get(id)) };
  }

  /* A paid boost goes live when its payment succeeds. Stacks on any boost already running. */
  function activateBoost(id, paymentRef) {
    var r = db.prepare('SELECT * FROM stream_boosts WHERE id = ?').get(String(id || ''));
    if (!r || r.status !== 'pending') return null;
    var t = now();
    var running = db.prepare("SELECT MAX(ends_at) AS e FROM stream_boosts WHERE room_id = ? AND status = 'active' AND ends_at > ?").get(r.room_id, t);
    var start = running && running.e ? running.e : t;
    db.prepare("UPDATE stream_boosts SET status = 'active', payment_ref = COALESCE(?, payment_ref), starts_at = ?, ends_at = ? WHERE id = ?")
      .run(paymentRef || null, start, start + BOOSTS[r.package].hours * 3600, r.id);
    if (r.promo_code) redeem(r.promo_code, r.user_id, r.id);
    return boostView(db.prepare('SELECT * FROM stream_boosts WHERE id = ?').get(r.id));
  }
  function refundBoost(paymentRef) {
    return db.prepare("UPDATE stream_boosts SET status = 'refunded', ends_at = MIN(COALESCE(ends_at, ?), ?) WHERE payment_ref = ?").run(now(), now(), String(paymentRef || '')).changes;
  }

  function boostView(r) {
    return r && { id: r.id, roomId: r.room_id, package: r.package, status: r.status, source: r.source, amountCents: r.amount_cents,
      startsAt: r.starts_at, endsAt: r.ends_at, impressions: r.impressions, clicks: r.clicks };
  }
  /* roomId -> boost end, for rooms boosted right now */
  function boostedRooms() {
    var t = now(), m = {};
    db.prepare("SELECT room_id, MAX(ends_at) AS e FROM stream_boosts WHERE status = 'active' AND starts_at <= ? AND ends_at > ? GROUP BY room_id").all(t, t)
      .forEach(function (r) { m[r.room_id] = r.e; });
    return m;
  }
  /* Promoted rooms first (labelled), organic order otherwise. */
  function rankRooms(rooms) {
    var boosted = boostedRooms();
    return rooms.map(function (r, i) { return Object.assign({}, r, { promoted: !!boosted[r.roomId], _i: i }); })
      .sort(function (a, b) { return (b.promoted - a.promoted) || (a._i - b._i); })
      .map(function (r) { delete r._i; return r; });
  }
  function countBoost(roomIds, field) {
    var t = now(); var f = field === 'clicks' ? 'clicks' : 'impressions';
    var stmt = db.prepare('UPDATE stream_boosts SET ' + f + ' = ' + f + " + 1 WHERE room_id = ? AND status = 'active' AND starts_at <= ? AND ends_at > ?");
    (roomIds || []).slice(0, 20).forEach(function (id) { stmt.run(String(id), t, t); });
  }
  function myBoosts(userId) { return db.prepare('SELECT * FROM stream_boosts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(String(userId)).map(boostView); }

  /* ── Ads ─────────────────────────────────────────────────────────────── */
  function validateAd(b) {
    b = b || {};
    var placement = String(b.placement || '');
    if (PLACEMENTS.indexOf(placement) === -1) return { error: 'placement must be ' + PLACEMENTS.join(', ') };
    var title = String(b.title || '').trim();
    if (title.length < 3 || title.length > 80) return { error: 'title must be 3-80 characters' };
    var link = httpsUrl(b.linkUrl); if (!link) return { error: 'link must be an https URL' };
    var image = b.imageUrl ? httpsUrl(b.imageUrl) : null; if (b.imageUrl && !image) return { error: 'image must be an https URL' };
    var s = Math.floor(Number(b.startsAt) || now()), e = Math.floor(Number(b.endsAt) || 0);
    if (!(e > s)) return { error: 'end must be after start' };
    return { ad: { placement: placement, title: title, body: String(b.body || '').trim().slice(0, 200), advertiser: String(b.advertiser || '').trim().slice(0, 80),
      image_url: image, link_url: link, cta: String(b.cta || 'Learn more').trim().slice(0, 24), starts_at: s, ends_at: e, weight: Math.min(100, Math.max(1, Math.floor(Number(b.weight) || 1))) } };
  }
  function createAd(b, by) {
    var v = validateAd(b); if (v.error) return v;
    var a = v.ad, id = crypto.randomUUID();
    db.prepare('INSERT INTO ad_placements (id, placement, advertiser, title, body, image_url, link_url, cta, starts_at, ends_at, weight, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, a.placement, a.advertiser, a.title, a.body, a.image_url, a.link_url, a.cta, a.starts_at, a.ends_at, a.weight, by || null, now());
    return { ad: adView(db.prepare('SELECT * FROM ad_placements WHERE id = ?').get(id), true) };
  }
  function adView(r, admin) {
    if (!r) return null;
    var v = { id: r.id, placement: r.placement, advertiser: r.advertiser, title: r.title, body: r.body, imageUrl: r.image_url, cta: r.cta, sponsored: true };
    if (admin) Object.assign(v, { linkUrl: r.link_url, startsAt: r.starts_at, endsAt: r.ends_at, weight: r.weight, active: !!r.active, impressions: r.impressions, clicks: r.clicks,
      ctr: r.impressions ? Math.round(r.clicks / r.impressions * 1000) / 10 : 0 });
    return v;
  }
  /* Weighted pick of a running ad for a placement. rng injectable for tests. */
  function pickAd(placement, rng) {
    var t = now();
    var list = db.prepare('SELECT * FROM ad_placements WHERE placement = ? AND active = 1 AND starts_at <= ? AND ends_at > ?').all(String(placement), t, t);
    if (!list.length) return null;
    var total = list.reduce(function (s, a) { return s + a.weight; }, 0), x = (rng || Math.random)() * total;
    for (var i = 0; i < list.length; i++) { x -= list[i].weight; if (x < 0) break; }
    var a = list[Math.min(i, list.length - 1)];
    db.prepare('UPDATE ad_placements SET impressions = impressions + 1 WHERE id = ?').run(a.id);
    return adView(a, false);
  }
  /* Click-through: count it and return the stored destination (never a caller-supplied URL). */
  function clickAd(id) {
    var r = db.prepare('SELECT * FROM ad_placements WHERE id = ?').get(String(id || ''));
    if (!r) return null;
    db.prepare('UPDATE ad_placements SET clicks = clicks + 1 WHERE id = ?').run(r.id);
    return r.link_url;
  }
  function listAds() { return db.prepare('SELECT * FROM ad_placements ORDER BY created_at DESC LIMIT 200').all().map(function (r) { return adView(r, true); }); }
  function setAdActive(id, on) { return db.prepare('UPDATE ad_placements SET active = ? WHERE id = ?').run(on ? 1 : 0, String(id)).changes > 0; }

  /* ── Attribution ─────────────────────────────────────────────────────── */
  function touch(b, userId) {
    b = b || {};
    var visitor = String(b.visitorId || '').replace(/[^\w-]/g, '').slice(0, 64);
    if (visitor.length < 8) return { error: 'visitorId required' };
    var t = {
      source: cleanUtm(b.source), medium: cleanUtm(b.medium), campaign: cleanUtm(b.campaign), content: cleanUtm(b.content), term: cleanUtm(b.term),
      ref: cleanUtm(b.ref), landing: String(b.landing || '').replace(/[^\w\-./?=&%]/g, '').slice(0, 200),
    };
    if (!t.source && !t.ref && !t.campaign) return { ok: true, skipped: true };
    var last = db.prepare('SELECT source, campaign, ref, created_at FROM marketing_touches WHERE visitor_id = ? ORDER BY id DESC LIMIT 1').get(visitor);
    if (last && last.source === t.source && last.campaign === t.campaign && last.ref === t.ref && now() - last.created_at < 1800) return { ok: true, duplicate: true };
    db.prepare('INSERT INTO marketing_touches (visitor_id, user_id, source, medium, campaign, content, term, ref, landing, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(visitor, userId || null, t.source, t.medium, t.campaign, t.content, t.term, t.ref, t.landing, now());
    if (userId) db.prepare('UPDATE marketing_touches SET user_id = ? WHERE visitor_id = ? AND user_id IS NULL').run(String(userId), visitor);
    return { ok: true };
  }
  /* First-touch attribution for an account. */
  function attributionFor(userId) {
    return db.prepare('SELECT source, medium, campaign, ref FROM marketing_touches WHERE user_id = ? ORDER BY id ASC LIMIT 1').get(String(userId || '')) || null;
  }
  function convert(userId, kind, valueCents) {
    var a = attributionFor(userId) || {};
    db.prepare('INSERT INTO marketing_conversions (user_id, kind, value_cents, source, medium, campaign, ref, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(String(userId), String(kind).slice(0, 24), Math.max(0, Math.floor(valueCents || 0)), a.source || null, a.medium || null, a.campaign || null, a.ref || null, now());
  }
  function campaignReport(days) {
    var since = now() - Math.max(1, Math.min(365, days || 30)) * 86400;
    var visits = db.prepare("SELECT COALESCE(NULLIF(source,''),'(direct)') AS source, COALESCE(NULLIF(campaign,''),'-') AS campaign, COUNT(DISTINCT visitor_id) AS visitors FROM marketing_touches WHERE created_at >= ? GROUP BY 1,2").all(since);
    var conv = db.prepare("SELECT COALESCE(NULLIF(source,''),'(direct)') AS source, COALESCE(NULLIF(campaign,''),'-') AS campaign, kind, COUNT(*) AS n, SUM(value_cents) AS cents FROM marketing_conversions WHERE created_at >= ? GROUP BY 1,2,3").all(since);
    var rows = {};
    function key(s, c) { var k = s + '\u0000' + c; return rows[k] || (rows[k] = { source: s, campaign: c, visitors: 0, signups: 0, plans: 0, boosts: 0, revenueCents: 0 }); }
    visits.forEach(function (v) { key(v.source, v.campaign).visitors = v.visitors; });
    conv.forEach(function (c) { var r = key(c.source, c.campaign); if (c.kind === 'signup') r.signups += c.n; else if (c.kind === 'plan') r.plans += c.n; else if (c.kind === 'boost') r.boosts += c.n; r.revenueCents += c.cents || 0; });
    return Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.revenueCents - a.revenueCents || b.visitors - a.visitors; });
  }

  return { createPromo: createPromo, checkPromo: checkPromo, discounted: discounted, redeem: redeem, listPromos: listPromos, setPromoActive: setPromoActive,
    quoteBoost: quoteBoost, startBoost: startBoost, activateBoost: activateBoost, refundBoost: refundBoost, boostedRooms: boostedRooms, rankRooms: rankRooms,
    countBoost: countBoost, myBoosts: myBoosts, createAd: createAd, pickAd: pickAd, clickAd: clickAd, listAds: listAds, setAdActive: setAdActive,
    touch: touch, attributionFor: attributionFor, convert: convert, campaignReport: campaignReport };
}

/* Tagged links for each channel so a creator can see which posts bring viewers in. */
function shareKit(baseUrl, roomId, handle, campaign) {
  var c = cleanUtm(campaign) || 'live';
  var ref = cleanUtm(handle).replace(/ /g, '');
  return CHANNELS.map(function (ch) {
    var u = new URL(baseUrl);
    if (roomId) u.searchParams.set('room', roomId);
    u.searchParams.set('utm_source', ch);
    u.searchParams.set('utm_medium', ch === 'email' || ch === 'sms' ? ch : ch === 'qr' ? 'offline' : 'social');
    u.searchParams.set('utm_campaign', c);
    if (ref) u.searchParams.set('ref', ref);
    return { channel: ch, url: u.toString() };
  });
}

module.exports = { create: create, shareKit: shareKit, BOOSTS: BOOSTS, PLACEMENTS: PLACEMENTS, CHANNELS: CHANNELS };
