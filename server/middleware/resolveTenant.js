'use strict';

var db = require('../db');
var logger = require('../lib/logger');
var RESERVED_SUBDOMAINS = require('../tenantBilling').RESERVED_SUBDOMAINS;

var DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

var FALLBACK_TENANT = {
  id: DEFAULT_TENANT_ID,
  name: 'SeeWhy LIVE',
  subdomain: 'app',
  plan_tier: 'pro',
  theme_config: null,
  feature_flags: null,
  active: true
};

var cache = new Map();
var CACHE_TTL_MS = 60 * 1000;

function subdomainFromHost(host) {
  if (!host) return 'app';
  var h = String(host).trim().toLowerCase();
  // A bare IP address has no subdomain. MediaMTX calls the backend on
  // http://127.0.0.1:3001 (deploy/mediamtx.yml), and "127" is not a tenant:
  // without this every RTMP publish (OBS and the go-live bridge) was refused.
  if (h[0] === '[' || h.indexOf(':') !== h.lastIndexOf(':')) return 'app';  // IPv6, with or without brackets
  var bare = h.split(':')[0];
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(bare)) return 'app';
  var parts = bare.split('.');
  if (parts.length < 3) return 'app';
  // Platform hosts (api., media., rtmp., www. ...) are the main site, not a
  // creator's site: no tenant can ever be named one of these (signup refuses
  // them), and treating "api" as a tenant name refused every API call once
  // the database was reachable.
  if (RESERVED_SUBDOMAINS.indexOf(parts[0]) !== -1) return 'app';
  return parts[0];
}

var dbReachable = true;
var dbRetryAt = 0;
var DB_RETRY_INTERVAL = 30 * 1000;

async function lookupTenant(host) {
  var subdomain = subdomainFromHost(host);
  var hit = cache.get(subdomain);

  if (hit && hit.expires > Date.now()) {
    if (!hit.tenant.active) {
      var cached = new Error('tenant suspended');
      cached.code = 'TENANT_SUSPENDED';
      throw cached;
    }
    return hit.tenant;
  }

  if (!dbReachable && Date.now() < dbRetryAt) {
    cache.set(subdomain, { tenant: FALLBACK_TENANT, expires: Date.now() + CACHE_TTL_MS });
    return FALLBACK_TENANT;
  }

  try {
    var result = await db.query(
      'SELECT id, name, subdomain, plan_tier, theme_config, feature_flags, active ' +
      'FROM tenants WHERE subdomain = $1',
      [subdomain]
    );

    dbReachable = true;
    var tenant = result.rows[0];
    if (!tenant) {
      var notFound = new Error('unknown tenant');
      notFound.code = 'TENANT_NOT_FOUND';
      throw notFound;
    }
    if (!tenant.active) {
      var suspended = new Error('tenant suspended');
      suspended.code = 'TENANT_SUSPENDED';
      throw suspended;
    }

    cache.set(subdomain, { tenant: tenant, expires: Date.now() + CACHE_TTL_MS });
    return tenant;
  } catch (err) {
    if (err.code === 'TENANT_NOT_FOUND' || err.code === 'TENANT_SUSPENDED') throw err;
    // DB unreachable (ENOTFOUND, ECONNREFUSED, ETIMEDOUT, etc.) — fall back to default tenant
    dbReachable = false;
    dbRetryAt = Date.now() + DB_RETRY_INTERVAL;
    logger.warn('resolveTenant: DB unreachable, using fallback tenant', { err: err.message });
    cache.set(subdomain, { tenant: FALLBACK_TENANT, expires: Date.now() + CACHE_TTL_MS });
    return FALLBACK_TENANT;
  }
}

async function resolveTenant(req, res, next) {
  // Health check bypasses tenant resolution so the server is always monitorable
  // Health and the deploy webhook skip tenant lookup: the server must stay
  // monitorable and deployable even when the tenant table or database isn't.
  if (req.path === '/api/health' || req.path === '/health' || req.path === '/api/webhooks/deploy') {
    req.tenant = FALLBACK_TENANT;
    req.tenantId = DEFAULT_TENANT_ID;
    return next();
  }
  try {
    var tenant = await lookupTenant(req.hostname);
    req.tenant = tenant;
    req.tenantId = tenant.id;
    next();
  } catch (err) {
    if (err.code === 'TENANT_NOT_FOUND') return res.status(404).json({ error: 'unknown tenant' });
    if (err.code === 'TENANT_SUSPENDED') return res.status(403).json({ error: 'tenant suspended' });
    logger.error('resolveTenant error', { err: err.message });
    res.status(500).json({ error: 'tenant resolution failed' });
  }
}

async function forSocket(host) {
  return lookupTenant(host);
}

module.exports = resolveTenant;
module.exports.forSocket = forSocket;
module.exports.DEFAULT_TENANT_ID = DEFAULT_TENANT_ID;
module.exports.subdomainFromHost = subdomainFromHost;
