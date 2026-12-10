// Immutable revenue split — never change these values.
var CREATOR_SHARE  = 0.90;
var PLATFORM_SHARE = 0.10;

export function creatorCents(totalCents) {
  return Math.floor(totalCents * CREATOR_SHARE);
}

export function platformCents(totalCents) {
  return totalCents - Math.floor(totalCents * CREATOR_SHARE);
}

// Off-platform pay handles (Cash App, PayPal, Venmo, Zelle, Chime) are
// retired: every payment goes through Stripe. Drop anything saved earlier.
try { localStorage.removeItem('sw_platform_handles'); localStorage.removeItem('sw_directpay_handles'); } catch (e) {}

export { CREATOR_SHARE, PLATFORM_SHARE };
