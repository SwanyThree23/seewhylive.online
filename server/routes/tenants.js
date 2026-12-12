'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');
var { getStripe } = require('../stripe');
var logger = require('../lib/logger');
var tenantBilling = require('../tenantBilling');

var ALLOWED_THEME_KEYS = new Set([
  'primary_color', 'secondary_color', 'background_color', 'text_color',
  'logo_url', 'brand_name', 'custom_domain', 'hide_seewhy_branding',
]);

var COLOR_RE = /^#[0-9a-fA-F]{6}$/;
var DOMAIN_RE = /^[a-z0-9][a-z0-9.\-]{0,252}[a-z0-9]$/;
var URL_RE = /^https?:\/\/.{4,}/;

function sanitizeTheme(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  var out = {};
  ALLOWED_THEME_KEYS.forEach(function(k) {
    if (!(k in raw)) return;
    var v = raw[k];
    if (k === 'hide_seewhy_branding') { out[k] = !!v; return; }
    if (typeof v !== 'string') return;
    if ((k === 'primary_color' || k === 'secondary_color' || k === 'background_color' || k === 'text_color') && !COLOR_RE.test(v)) return;
    if (k === 'logo_url' && v && !URL_RE.test(v)) return;
    if (k === 'custom_domain' && v && !DOMAIN_RE.test(v)) return;
    out[k] = v.slice(0, 500);
  });
  return out;
}

// GET /api/tenant/me — current tenant info (resolved by host header via resolveTenant middleware)
router.get('/me', requireAuth, async function(req, res) {
  try {
    var tenantId = req.tenantId;
    if (!tenantId) return res.status(404).json({ error: 'tenant not found' });

    var result = await db.query(
      'SELECT id, name, subdomain, plan_tier, theme_config, feature_flags, active, owner_email, stripe_customer_id FROM tenants WHERE id = $1',
      [tenantId]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'tenant not found' });

    var t = result.rows[0];
    res.json({
      id: t.id,
      name: t.name,
      subdomain: t.subdomain,
      plan_tier: t.plan_tier,
      theme_config: t.theme_config || {},
      feature_flags: t.feature_flags || tenantBilling.PLAN_FEATURES[t.plan_tier] || {},
      active: t.active,
      owner_email: t.owner_email,
      has_stripe: !!t.stripe_customer_id,
    });
  } catch (err) {
    logger.error('GET /tenant/me error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// PATCH /api/tenant/me — update name and theme_config
router.patch('/me', requireAuth, async function(req, res) {
  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'owner or admin required' });
  }
  try {
    var tenantId = req.tenantId;
    if (!tenantId) return res.status(404).json({ error: 'tenant not found' });

    var body = req.body || {};
    var updates = [];
    var params = [];

    if (body.name && typeof body.name === 'string') {
      updates.push('name = $' + (params.length + 1));
      params.push(body.name.slice(0, 100));
    }

    if (body.theme_config !== undefined) {
      var currentResult = await db.query('SELECT theme_config FROM tenants WHERE id = $1', [tenantId]);
      var currentTheme = (currentResult.rows[0] && currentResult.rows[0].theme_config) || {};
      var patch = sanitizeTheme(body.theme_config);

      // custom_domain and hide_seewhy_branding require enterprise plan
      var planResult = await db.query('SELECT plan_tier FROM tenants WHERE id = $1', [tenantId]);
      var plan = planResult.rows[0] && planResult.rows[0].plan_tier;
      if (plan !== 'enterprise' && plan !== 'admin') {
        delete patch.custom_domain;
        delete patch.hide_seewhy_branding;
      }

      var merged = Object.assign({}, currentTheme, patch);
      updates.push('theme_config = $' + (params.length + 1));
      params.push(JSON.stringify(merged));
    }

    if (!updates.length) return res.status(400).json({ error: 'nothing to update' });

    params.push(tenantId);
    await db.query('UPDATE tenants SET ' + updates.join(', ') + ' WHERE id = $' + params.length, params);

    res.json({ ok: true });
  } catch (err) {
    logger.error('PATCH /tenant/me error', { err: err.message });
    res.status(500).json({ error: 'internal server error' });
  }
});

// POST /api/tenant/billing-portal — open Stripe customer portal
router.post('/billing-portal', requireAuth, async function(req, res) {
  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'owner or admin required' });
  }
  try {
    var url = await tenantBilling.createTenantBillingPortalSession(req.tenantId);
    res.json({ url: url });
  } catch (err) {
    logger.error('POST /tenant/billing-portal error', { err: err.message });
    res.status(500).json({ error: 'could not open billing portal' });
  }
});

// GET /api/tenant/subdomain-check?name= — check if subdomain is taken
router.get('/subdomain-check', async function(req, res) {
  try {
    var name = String(req.query.name || '');
    var result = await tenantBilling.isSubdomainAvailable(name);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'internal server error' });
  }
});

// GET /api/tenant/billing-history — list recent Stripe invoices for the tenant
router.get('/billing-history', requireAuth, async function(req, res) {
  if (req.user.role !== 'owner' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'owner or admin required' });
  }
  try {
    var stripe = getStripe();
    var result = await db.query(
      'SELECT stripe_customer_id, plan_tier FROM tenants WHERE id = $1',
      [req.tenantId]
    );
    if (!result.rows.length) return res.json({ invoices: [] });
    var customerId = result.rows[0].stripe_customer_id;
    if (!customerId) return res.json({ invoices: [] });
    var list = await stripe.invoices.list({ customer: customerId, limit: 20 });
    var invoices = list.data.map(function(inv) {
      return {
        id: inv.id,
        amount_paid: inv.amount_paid,
        currency: inv.currency,
        status: inv.status,
        period_start: inv.period_start,
        period_end: inv.period_end,
        hosted_invoice_url: inv.hosted_invoice_url,
        created: inv.created,
        description: inv.lines && inv.lines.data && inv.lines.data[0] && inv.lines.data[0].description,
      };
    });
    res.json({ invoices: invoices });
  } catch (err) {
    logger.error('GET /tenant/billing-history error', { err: err.message });
    res.status(500).json({ error: 'could not load billing history' });
  }
});

// GET /api/tenant/list — tenants the signed-in user owns or belongs to
router.get('/list', requireAuth, async function(req, res) {
  try {
    var userId = req.user.userId || req.user.id;
    var rows = await db.query(
      'SELECT t.id, t.name, t.subdomain, t.plan_tier, t.active FROM tenants t JOIN tenant_members tm ON tm.tenant_id = t.id WHERE tm.user_id = $1 AND t.active = true ORDER BY t.name',
      [userId]
    );
    // Also include tenants where this user is owner
    var owned = await db.query(
      'SELECT id, name, subdomain, plan_tier, active FROM tenants WHERE owner_id = $1 AND active = true',
      [userId]
    );
    var seen = new Set(rows.rows.map(function(r) { return r.id; }));
    var all = rows.rows.slice();
    owned.rows.forEach(function(r) { if (!seen.has(r.id)) all.push(r); });
    res.json({ tenants: all });
  } catch (err) {
    // tenant_members may not exist — return empty gracefully
    res.json({ tenants: [] });
  }
});

module.exports = router;
