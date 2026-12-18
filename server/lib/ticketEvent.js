'use strict';
/*
 * The body of a ticket.purchased webhook: someone paid to enter a room.
 * ticketId is a stable, non-reversible id for the purchase (so an automation
 * can skip repeats) — not the Stripe payment id. No email, card or payment
 * details: only the buyer's id and display name.
 */
var crypto = require('crypto');

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function payload(t) {
  var amount = Math.max(0, Math.floor(Number(t.amountCents) || 0));
  var creator = Math.max(0, Math.min(amount, Math.floor(Number(t.creatorCents) || 0)));
  return {
    ticketId: crypto.createHash('sha256').update('ticket:' + String(t.paymentIntentId || '')).digest('hex').slice(0, 24),
    kind: 'paid_entry',
    roomId: clean(t.roomId, 64),
    roomTitle: clean(t.roomTitle, 120) || null,
    buyerId: clean(t.buyerId, 64),
    buyerName: clean(t.buyerName, 60) || 'Viewer',
    amountCents: amount,
    creatorCents: creator,
    platformCents: amount - creator,
    currency: 'usd',
    ts: Math.floor((t.now || Date.now()) / 1000),
  };
}

module.exports = { payload: payload };
