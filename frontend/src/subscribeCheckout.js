// Fan subscriptions are a Stripe Checkout (POST /api/payments/subscribe).
// Prices come from the server (routes.js _DEFAULT_SUBSCRIBER_TIERS); these are
// for display and must match it.
export var SUBSCRIBE_TIERS = [
  { id: 'fan',         label: 'FAN',         cents: 499 },
  { id: 'supporter',   label: 'SUPPORTER',   cents: 999 },
  { id: 'ride_or_die', label: 'RIDE OR DIE', cents: 2499 },
];

export function priceLabel(cents) {
  var c = Math.floor(Number(cents) || 0);
  return '$' + (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
}

// Same-page return after checkout, without any sub= flags from a previous one.
export function returnPathFrom(loc) {
  var l = loc || (typeof window !== 'undefined' ? window.location : { pathname: '/', search: '' });
  var params = new URLSearchParams(l.search || '');
  params.delete('sub'); params.delete('tier');
  var q = params.toString();
  return (l.pathname || '/') + (q ? '?' + q : '');
}

// What the page says when it comes back from checkout: null, or
// { ok: true, tier } / { ok: false }.
export function checkoutResult(search) {
  var params = new URLSearchParams(search || '');
  var sub = params.get('sub');
  if (sub === 'success') return { ok: true, tier: params.get('tier') || 'fan' };
  if (sub === 'cancel') return { ok: false };
  return null;
}

// Starts checkout for the host of roomId. Resolves { url } (the caller
// redirects) or { error }.
export function startSubscribeCheckout(opts) {
  var token = '';
  try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
  if (!token) return Promise.resolve({ error: 'Sign in to subscribe' });
  return fetch('/api/payments/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
    body: JSON.stringify({ roomId: opts.roomId, tier: opts.tier, returnPath: opts.returnPath || returnPathFrom() }),
  })
    .then(function(r) { return r.json().catch(function() { return {}; }); })
    .then(function(d) { return d && d.url ? { url: d.url } : { error: (d && d.error) || 'Could not start checkout' }; })
    .catch(function() { return { error: 'Network error — try again' }; });
}
