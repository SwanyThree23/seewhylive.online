'use strict';
// Merch orders are priced from the creator's catalog (merch_items), never from
// what the buyer's app sends: the buyer chooses items and quantities only.

var ID_RE = /^[A-Za-z0-9-]{1,64}$/;
var MAX_LINES = 20;
var MAX_QTY = 10;

// items: [{ id, qty }] → { ok, totalCents, name, lines: [{ id, name, qty, priceCents }] } or { error }
function priceCart(db, hostId, items) {
  if (!hostId) return { error: 'This room has no host to buy from.' };
  if (!Array.isArray(items) || items.length === 0) return { error: 'Your cart is empty.' };
  if (items.length > MAX_LINES) return { error: 'Too many items in one order.' };
  var want = {};
  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {};
    var id = String(it.id || '');
    var qty = Math.floor(Number(it.qty));
    if (!ID_RE.test(id) || !Number.isFinite(qty) || qty < 1 || qty > MAX_QTY) return { error: 'That cart has an item we could not read.' };
    want[id] = (want[id] || 0) + qty;
  }
  var sel;
  try { sel = db.prepare('SELECT id, name, price_cents, stock FROM merch_items WHERE id = ? AND creator_id = ? AND active = 1'); }
  catch (e) { return { error: 'This creator has no merch for sale.' }; }
  var lines = [];
  var total = 0;
  var ids = Object.keys(want);
  for (var j = 0; j < ids.length; j++) {
    var row = sel.get(ids[j], String(hostId));
    if (!row) return { error: 'One of those items is no longer for sale.' };
    if (row.stock < want[ids[j]]) return { error: row.name + (row.stock > 0 ? ' has only ' + row.stock + ' left.' : ' is sold out.') };
    lines.push({ id: row.id, name: row.name, qty: want[ids[j]], priceCents: row.price_cents });
    total += row.price_cents * want[ids[j]];
  }
  var name = lines.length === 1
    ? (lines[0].qty > 1 ? lines[0].qty + ' × ' : '') + lines[0].name
    : lines.reduce(function(n, l) { return n + l.qty; }, 0) + ' items';
  return { ok: true, totalCents: total, name: String(name).slice(0, 80), lines: lines };
}

// After payment: take the items out of stock (never below zero).
function takeStock(db, lines) {
  var upd = db.prepare('UPDATE merch_items SET stock = MAX(0, stock - ?), sold = sold + ?, updated_at = ? WHERE id = ?');
  var now = Math.floor(Date.now() / 1000);
  db.transaction(function() { lines.forEach(function(l) { upd.run(l.qty, l.qty, now, l.id); }); })();
}

module.exports = { priceCart: priceCart, takeStock: takeStock, MAX_QTY: MAX_QTY };
