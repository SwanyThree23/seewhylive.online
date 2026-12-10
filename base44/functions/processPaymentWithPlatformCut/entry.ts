// Retired. This function recorded a "completed" transaction and credited the
// creator's balance without charging anyone. Payments are taken by Stripe
// (Connect PaymentIntents: 90% to the creator, 10% application fee) on the
// SeeWhy server, and balances move only from Stripe webhooks.
Deno.serve(() => Response.json(
  { error: 'Payments go through Stripe. This endpoint no longer records payments.' },
  { status: 410 },
));
