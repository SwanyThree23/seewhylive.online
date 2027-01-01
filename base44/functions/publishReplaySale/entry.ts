import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/*
 * Listing a room replay for sale. Consent in the room today only covers being
 * recorded, so selling is a separate opt-in (RoomConsent.allow_selling) and
 * this function is the only way `for_sale` can ever become true:
 * the host must own the recording, and EVERY person in the room must have
 * opted in. One refusal blocks the sale.
 *
 * Revenue split follows the platform's 90/10 ticket pattern: the creator keeps
 * 90% of the price, the platform keeps 10%.
 */

const PLATFORM_CUT = 0.10;
const MIN_PRICE_CENTS = 100;
const MAX_PRICE_CENTS = 50000;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const recordingId = String(body.recordingId || '').trim();
    const forSale = body.forSale !== false;
    const priceCents = Math.round(Number(body.priceCents));
    if (!recordingId) return Response.json({ error: 'recordingId is required' }, { status: 400 });

    const recording = await base44.entities.Recording.get(recordingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!recording) return Response.json({ error: 'Recording not found' }, { status: 404 });
    if (recording.host_id !== user.id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Taking a replay off sale is always allowed.
    if (!forSale) {
      const off = await base44.entities.Recording.update(recording.id, {
        for_sale: false,
        sale_consent_verified_at: new Date().toISOString(),
      });
      return Response.json({ recording: off, forSale: false });
    }

    if (!recording.room_id) return Response.json({ error: 'This recording is not tied to a room.' }, { status: 400 });
    if (!Number.isFinite(priceCents) || priceCents < MIN_PRICE_CENTS || priceCents > MAX_PRICE_CENTS) {
      return Response.json({ error: 'Price must be between $1 and $500.' }, { status: 400 });
    }

    // Service role on purpose: the check must see every person's answer in the
    // room, even a row whose host_id was left blank when it was written.
    const consents = await base44.asServiceRole.entities.RoomConsent.filter({ room_id: recording.room_id });
    const rows = Array.isArray(consents) ? consents : (consents?.items || []);
    if (rows.length === 0) {
      return Response.json({ error: 'Nobody in this room has agreed to anything yet, so it cannot be sold.' }, { status: 403 });
    }

    const refused = rows.filter((c) => c.allow_selling !== true);
    if (refused.length > 0) {
      return Response.json({
        error: 'Every person in the room has to opt in to selling before this replay can be listed.',
        blocked_by: refused.map((c) => c.user_name || 'Someone in the room'),
      }, { status: 403 });
    }

    const creatorCents = Math.round(priceCents * (1 - PLATFORM_CUT));
    const updated = await base44.entities.Recording.update(recording.id, {
      for_sale: true,
      price_cents: priceCents,
      creator_cents: creatorCents,
      platform_cents: priceCents - creatorCents,
      sale_consent_verified_at: new Date().toISOString(),
      sale_consent_count: rows.length,
    });

    return Response.json({ recording: updated, forSale: true });
  } catch (error) {
    if (error.status === 429) {
      const { headers } = error.originalError?.response ?? error.response ?? error;
      return Response.json({ error: error.message }, { status: 429, headers: { 'Retry-After': headers?.get?.('retry-after') ?? '60' } });
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
}