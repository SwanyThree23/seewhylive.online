'use strict';
// A workspace can never take a host the platform uses, or a lookalike
// account/billing name on our own domain.
const test = require('node:test');
const assert = require('node:assert');

test('reserved subdomains are refused before any lookup', async () => {
  process.env.STRIPE_PRICE_STARTER = process.env.STRIPE_PRICE_STARTER || 'price_test_starter';
  const queried = [];
  const stub = (rel, exp) => { const f = require.resolve(rel); require.cache[f] = { id: f, filename: f, loaded: true, exports: exp }; };
  stub('../db', { query: async (_sql, p) => { queried.push(p[0]); return { rows: [] }; } });
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} });
  delete require.cache[require.resolve('../tenantBilling')];
  const tb = require('../tenantBilling');
  for (const name of ['ingest', 'studio', 'live', 'cdn', 'api', 'login', 'billing', 'support', 'Secure', 'seewhy']) {
    const r = await tb.isSubdomainAvailable(name);
    assert.deepStrictEqual(r, { available: false, reason: 'reserved' }, name);
  }
  assert.deepStrictEqual(queried, []);
  assert.deepStrictEqual(await tb.isSubdomainAvailable('grace-church'), { available: true });
  assert.deepStrictEqual(queried, ['grace-church']);
  await assert.rejects(tb.createTenantCheckoutSession({ planTier: 'starter', desiredSubdomain: 'login' }), /reserved/);
});
