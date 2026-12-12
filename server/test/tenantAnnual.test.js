'use strict';
// /pricing's annual toggle: the yearly price shown must be the price charged.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

function load(env) {
  const created = [];
  const stub = (rel, exp) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; };
  stub('../db', { query: async () => ({ rows: [] }) });
  stub('../lib/logger', { info() {}, warn() {}, error() {}, debug() {} }); // the real one writes to /var/log
  stub('../stripe', { getStripe: () => ({ checkout: { sessions: { create: async (o) => { created.push(o); return { url: 'https://checkout.test/x', id: 'cs_1' }; } } } }) });
  const keys = ['STRIPE_PRICE_STARTER', 'STRIPE_PRICE_PRO', 'STRIPE_PRICE_ENTERPRISE', 'STRIPE_PRICE_STARTER_ANNUAL', 'STRIPE_PRICE_PRO_ANNUAL', 'STRIPE_PRICE_ENTERPRISE_ANNUAL'];
  keys.forEach((k) => { if (k in env) process.env[k] = env[k]; else delete process.env[k]; });
  delete require.cache[require.resolve('../tenantBilling')];
  return { tb: require('../tenantBilling'), created };
}

test('yearly only where a yearly Stripe price exists', async () => {
  const { tb, created } = load({ STRIPE_PRICE_STARTER: 'price_m_s', STRIPE_PRICE_PRO: 'price_m_p', STRIPE_PRICE_STARTER_ANNUAL: 'price_y_s' });
  assert.deepStrictEqual(tb.billingOptions(), {
    starter: { monthly: true, annual: true }, pro: { monthly: true, annual: false }, enterprise: { monthly: false, annual: false },
  });
  await tb.createTenantCheckoutSession({ planTier: 'starter', desiredSubdomain: 'acme', email: 'a@b.co', annual: true });
  assert.strictEqual(created[0].line_items[0].price, 'price_y_s');
  assert.strictEqual(created[0].metadata.interval, 'year');
  await tb.createTenantCheckoutSession({ planTier: 'starter', desiredSubdomain: 'acme', annual: false });
  assert.strictEqual(created[1].line_items[0].price, 'price_m_s');
  await assert.rejects(tb.createTenantCheckoutSession({ planTier: 'pro', desiredSubdomain: 'acme', annual: true }), /annual billing not available/);
  assert.strictEqual(created.length, 2, 'no checkout for a yearly price that is not set up');
});

test('route passes annual through; page hides the toggle unless offered', () => {
  const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tenantSignup.js'), 'utf8');
  assert.match(route, /annual: body\.annual === true/);
  assert.match(route, /router\.get\('\/plans'/);
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'pages', 'Pricing.jsx'), 'utf8');
  assert.match(page, /\/tenant-signup\/plans/);
  assert.match(page, /\{annualOffered && <div/);
  assert.match(page, /annual=\{showAnnual && !!\(billingPlans\[plan\.id\]/);
});
