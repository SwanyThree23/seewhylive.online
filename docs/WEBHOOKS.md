# Outbound webhooks

A creator's server, n8n or Zapier can be told when things happen on SeeWhy LIVE.
Webhooks are managed with `/api/outbound-webhooks` (signed in as a host):

| Call | What it does |
|---|---|
| `GET /api/outbound-webhooks/events` | The events you can subscribe to |
| `POST /api/outbound-webhooks` `{ url, events? }` | Add one (all events if `events` is left out). Returns the signing secret once |
| `PATCH /api/outbound-webhooks/:id` `{ events }` | Change its events (add `ticket.purchased` to an older webhook here) |
| `POST /api/outbound-webhooks/:id/test` | Send a test `room.started` |

Each delivery is a `POST` of `{ "event", "ts", "data" }` with an
`x-seewhy-signature: sha256=<hex>` header: the HMAC-SHA256 of the raw body with
your secret. Check it before trusting the body. Deliveries to private or
loopback addresses are refused.

## Events

`room.started`, `room.ended`, `user.joined`, `hand.raised`, `battle.result`,
`tip.received`, `clip.ready`, `ticket.purchased`.

### ticket.purchased

Someone paid to enter one of your paid-entry rooms. Sent once per purchase,
when Stripe confirms the payment.

```json
{
  "event": "ticket.purchased",
  "ts": 1797615157,
  "data": {
    "ticketId": "cfa3374234a50e34396c31ed",
    "kind": "paid_entry",
    "roomId": "6990f5f2-4823-453e-a1fc-dc9d00007701",
    "roomTitle": "Finals night",
    "buyerId": "dddddddd-0000-4000-8000-000000000004",
    "buyerName": "Dee Fan",
    "amountCents": 1500,
    "creatorCents": 1350,
    "platformCents": 150,
    "currency": "usd",
    "ts": 1797615157
  }
}
```

`ticketId` is stable for a purchase, so an automation can skip a repeat. It is
not the Stripe payment id. Card and payment details are never sent.

`buyerEmail` is added only when the buyer ticked "Share my email with the host"
on the paywall (unticked by default). It is never logged by SeeWhy LIVE and is
not shown anywhere in the creator's screens; it exists only in this delivery,
for the creator's own automation. Treat it as personal data.

### tip.received

A tip or gift in a room, or a tip from your tip jar (`data.source: "tipjar"`,
with `fromUser`, `valueCents`, `creatorCents`, `platformCents`, `message`).

## Example: paid entry → a seat in another event tool (n8n)

1. In n8n, add a **Webhook** node (POST) and copy its production URL.
2. Register it: `POST /api/outbound-webhooks` with `{ "url": "<n8n url>", "events": ["ticket.purchased"] }`. Keep the returned secret in n8n's credentials.
3. Add a **Crypto** node (HMAC SHA256, the secret, the raw body) and an **IF** node that compares it with the `x-seewhy-signature` header; stop if they differ.
4. Continue with the step that registers the buyer in your other tool, mapping `buyerName`, `ticketId` and, when present, `buyerEmail`.

Buyers who didn't opt in have no `buyerEmail`. Send them to the other tool's own
sign-up instead (an **IF** on `buyerEmail` splits the two paths).
