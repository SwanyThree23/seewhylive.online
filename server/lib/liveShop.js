'use strict';
// 🛍 Live shopping, per room, in memory (ends with the room).
// - Spotlight: the host or crew shows one product "now"; everyone in the
//   room (and anyone who joins later) sees its card with a Buy button.
// - Chat word: viewers type the word (default LINK) in chat and get the
//   product card privately, so nobody has to scroll for the link. Each ask
//   is counted so the host sees the demand.
// - Live-only offer: a short line, an optional code and a countdown.
// - Shown so far: the products shown this show, for people who join late.
// Products are the creator's own product links (lib/affiliates.js); Buy
// goes through /api/content-links/<id>/go, which counts the click.

var MAX_SHOWN = 30;
var ASK_COOLDOWN_MS = 20 * 1000;

var rooms = new Map();
function room(roomId) {
  var r = rooms.get(roomId);
  if (!r) { r = { now: null, shown: [], offer: null, asked: new Map() }; rooms.set(roomId, r); }
  return r;
}

function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function cleanKeyword(v) {
  var k = String(v == null ? '' : v).trim().replace(/^#/, '').toUpperCase();
  if (!k) return 'LINK';
  return /^[A-Z0-9]{2,20}$/.test(k) ? k : null;
}
function card(link) {
  return { id: String(link.id), title: cleanText(link.title, 100), merchant: cleanText(link.merchant, 60), priceText: cleanText(link.priceText, 30),
    imageUrl: /^https:\/\//i.test(String(link.imageUrl || '')) ? String(link.imageUrl).slice(0, 500) : '', buyUrl: '/api/content-links/' + encodeURIComponent(String(link.id)) + '/go' };
}

// link: one of the room owner's active product links.
function spotlight(roomId, link, keyword, now) {
  if (!link || !link.id) return { ok: false, error: 'Pick one of your product links' };
  var k = cleanKeyword(keyword);
  if (!k) return { ok: false, error: 'The chat word is 2-20 letters or numbers, like LINK or HOODIE' };
  var r = room(roomId), t = now == null ? Date.now() : now;
  var c = card(link);
  r.now = { product: c, keyword: k, since: t, asks: 0 };
  r.shown = r.shown.filter(function(s) { return s.id !== c.id; });
  r.shown.unshift(c);
  if (r.shown.length > MAX_SHOWN) r.shown.length = MAX_SHOWN;
  return { ok: true };
}
function clearSpotlight(roomId) { var r = rooms.get(roomId); if (r) r.now = null; return { ok: true }; }

// o: { text, code, minutes }
function setOffer(roomId, o, now) {
  o = o || {};
  var text = cleanText(o.text, 80);
  if (!text) return { ok: false, error: 'Say what the offer is, e.g. "20% off while we\u2019re live"' };
  var code = String(o.code == null ? '' : o.code).trim().toUpperCase();
  if (code && !/^[A-Z0-9-]{2,24}$/.test(code)) return { ok: false, error: 'The code is 2-24 letters, numbers or dashes' };
  var m = Number(o.minutes);
  if (!Number.isFinite(m) || m < 1 || m > 240) return { ok: false, error: 'Pick how long it lasts (1-240 minutes)' };
  room(roomId).offer = { text: text, code: code, endsAt: (now == null ? Date.now() : now) + Math.round(m) * 60000 };
  return { ok: true };
}
function clearOffer(roomId) { var r = rooms.get(roomId); if (r) r.offer = null; return { ok: true }; }

// A chat message that is just the word gets the card privately (once per 20 s per person).
// Returns { product } to send, { already: true } inside the cooldown, or null.
function ask(roomId, message, userId, now) {
  var r = rooms.get(roomId);
  if (!r || !r.now || !userId) return null;
  var m = String(message || '').trim().replace(/^#/, '').replace(/[!?.]+$/, '').toUpperCase();
  if (m !== r.now.keyword) return null;
  var t = now == null ? Date.now() : now, key = userId + '|' + r.now.product.id, last = r.asked.get(key);
  if (last && t - last < ASK_COOLDOWN_MS) return { already: true };
  if (!last) r.now.asks++;
  r.asked.set(key, t);
  if (r.asked.size > 20000) r.asked.clear();
  return { product: r.now.product };
}

function view(roomId, now) {
  var r = rooms.get(roomId);
  if (!r) return { now: null, shown: [], offer: null };
  var t = now == null ? Date.now() : now;
  if (r.offer && r.offer.endsAt <= t) r.offer = null;
  return {
    now: r.now ? { product: r.now.product, keyword: r.now.keyword, since: r.now.since, asks: r.now.asks } : null,
    shown: r.shown.slice(),
    offer: r.offer ? { text: r.offer.text, code: r.offer.code, endsAt: r.offer.endsAt } : null,
  };
}
function forget(roomId) { rooms.delete(roomId); }

module.exports = { spotlight: spotlight, clearSpotlight: clearSpotlight, setOffer: setOffer, clearOffer: clearOffer, ask: ask, view: view, forget: forget, cleanKeyword: cleanKeyword };
