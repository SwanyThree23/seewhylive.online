import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

// Delivers a store item that a fan paid for by card.
//
// UserInventory rows can't be created by users (base44/entities/UserInventory.jsonc),
// so an item can't be added without paying for it. This function is the one way
// in: it asks the SeeWhy server whether Stripe has the checkout session as paid,
// and delivers only when every check passes:
//   - the session is a paid store purchase (kind virtual_good);
//   - the signed-in user is the buyer;
//   - the amount paid covers the item's price;
//   - the session hasn't been delivered already.
// It then records the Transaction and the UserInventory row with service rights.

const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,}$/;

function apiOrigin() {
  let o = '';
  try { o = secrets.get('SEEWHY_API_ORIGIN') || ''; } catch (e) { o = ''; }
  o = (o || 'https://api.seewhylive.online').replace(/\/+$/, '');
  return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(o) ? o : 'https://api.seewhylive.online';
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Sign in to collect your item' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const sessionId = String((body && body.session_id) || '');
    if (!SESSION_RE.test(sessionId)) return Response.json({ error: 'Not a checkout session' }, { status: 400 });

    const res = await fetch(apiOrigin() + '/api/tips/checkout/' + encodeURIComponent(sessionId));
    if (!res.ok) return Response.json({ error: 'Could not find this payment' }, { status: 404 });
    const s = await res.json();
    if (!s.paid) return Response.json({ error: 'This payment has not gone through' }, { status: 402 });
    if (s.kind !== 'virtual_good' || !s.itemId) return Response.json({ error: 'This payment is not a store purchase' }, { status: 400 });
    if (s.senderId !== user.id) return Response.json({ error: 'This purchase belongs to another account' }, { status: 403 });

    const db = base44.asServiceRole.entities;
    const done = await db.Transaction.filter({ stripe_session_id: sessionId });
    if (done && done.length) {
      return Response.json({ recorded: false, duplicate: true, itemId: s.itemId });
    }

    const goods = await db.VirtualGood.filter({ id: s.itemId });
    const good = goods && goods[0];
    if (!good) return Response.json({ error: 'This item is no longer in the store' }, { status: 404 });
    const priceCents = Math.round(Number(good.price || 0) * 100);
    if (!(s.amountCents >= priceCents)) return Response.json({ error: 'The amount paid does not cover this item' }, { status: 402 });

    const usd = (c) => Math.round(c || 0) / 100;
    const now = new Date().toISOString();
    await db.Transaction.create({
      sender_id: user.id,
      recipient_id: s.creatorId || '',
      room_id: s.roomId || '',
      amount: usd(s.amountCents),
      creator_payout: usd(s.creatorCents),
      platform_cut: usd(s.platformCents),
      payment_method: 'card',
      transaction_type: 'direct_support',
      virtual_good_id: good.id,
      status: 'completed',
      stripe_session_id: sessionId,
      processed_at: now,
    });
    await db.UserInventory.create({
      user_id: user.id,
      virtual_good_id: good.id,
      is_equipped: false,
      acquired_date: now,
    });
    return Response.json({ recorded: true, itemId: good.id, itemName: good.name || '' });
  } catch (error) {
    return Response.json({ error: (error && error.message) || 'Could not deliver the item' }, { status: 500 });
  }
}
