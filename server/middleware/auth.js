'use strict';

var jwt = require('jsonwebtoken');

// Valid roles ordered from least to most privileged
var ROLE_RANK = { viewer: 0, guest: 1, cohost: 2, host: 3, owner: 4, admin: 5 };

function extractRole(decoded) {
  // Supabase Auth JWT stores custom role in app_metadata
  if (decoded.app_metadata && decoded.app_metadata.role) return decoded.app_metadata.role;
  // Fall back to top-level role claim (our own JWTs)
  return decoded.role || 'viewer';
}

// Set by index.js (lib/staffRoles.js): removed admins lose the role at once.
var _roleCheck = null;
function setRoleCheck(fn) { _roleCheck = typeof fn === 'function' ? fn : null; }

function requireAuth(req, res, next) {
  var header = req.headers.authorization || '';
  var token  = header.startsWith('Bearer ') ? header.slice(7) : header;

  if (!token) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  if (!process.env.JWT_SECRET) {
    var _env = process.env.NODE_ENV || '';
    if (_env === 'development' || _env === 'test') {
      req.user = { id: 'anon', userId: 'anon', role: 'viewer', tenantId: req.tenantId };
      return next();
    }
    return res.status(500).json({ error: 'server misconfigured: JWT_SECRET not set' });
  }

  try {
    var decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    var uid = decoded.userId || decoded.sub || decoded.id;

    if (decoded.tenantId && req.tenantId && decoded.tenantId !== req.tenantId) {
      return res.status(403).json({ error: 'token not valid for this dashboard' });
    }

    var role = extractRole(decoded);
    if (_roleCheck) { try { role = _roleCheck(uid, role, decoded.iat) || role; } catch (e) { /* keep the token role */ } }
    req.user = { id: uid, userId: uid, role: role, tenantId: decoded.tenantId || req.tenantId };
    next();
  } catch (_) {
    res.status(401).json({ error: 'invalid token' });
  }
}

/**
 * requireRole(roles) — middleware factory.
 *
 * Accepts a string or array of allowed roles.
 * Also allows any role with a higher rank (e.g. requireRole('host') lets 'owner'
 * and 'admin' through automatically).
 *
 * Usage:
 *   router.post('/start', requireAuth, requireRole(['host', 'owner']), handler);
 *   router.delete('/room', requireAuth, requireRole('admin'), handler);
 */
function requireRole(roles) {
  var allowed = Array.isArray(roles) ? roles : [roles];
  var minRank = allowed.reduce(function(min, r) {
    var rank = ROLE_RANK[r];
    return (rank !== undefined && rank < min) ? rank : min;
  }, Infinity);

  return function(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    var userRank = ROLE_RANK[req.user.role];
    if (userRank === undefined || userRank < minRank) {
      var needed = allowed.join(' or ');
      return res.status(403).json({ error: 'requires role: ' + needed });
    }
    next();
  };
}

/**
 * requireOwnerOrSelf(paramName) — allows access when the route param matches
 * the authenticated user's id, or the user is admin/owner.
 *
 * Usage:
 *   router.get('/:userId/profile', requireAuth, requireOwnerOrSelf('userId'), handler);
 */
function requireOwnerOrSelf(paramName) {
  return function(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    var paramId = req.params && req.params[paramName];
    if (paramId === req.user.id) return next();
    if (req.user.role === 'admin' || req.user.role === 'owner') return next();
    return res.status(403).json({ error: 'forbidden' });
  };
}

/**
 * isSiteOperator(req) — may this person change things that are shared by the
 * whole site (not one workspace)? A platform admin, or the owner of the main
 * SeeWhy workspace. Owners of other (self-serve) workspaces are customers.
 */
var MAIN_TENANT_ID = '00000000-0000-0000-0000-000000000001'; // middleware/resolveTenant DEFAULT_TENANT_ID
function isSiteOperator(req) {
  var u = req && req.user;
  if (!u) return false;
  if (u.role === 'admin') return true;
  return u.role === 'owner' && String(req.tenantId || '') === MAIN_TENANT_ID;
}

/**
 * isAccount(req): a real signed-in account (not a guest invite link, not anon).
 * Use it for creator actions on the person's OWN things (their schedule, tiers,
 * rewards, streams). Account roles are 'viewer'/'standard' for normal creators:
 * 'host' is a room role, never an account role, so don't gate on it.
 */
function isAccount(req) {
  var u = req && req.user;
  if (!u) return false;
  var id = String(u.userId || u.id || '');
  if (!id || id.indexOf('anon') === 0) return false;
  return u.role !== 'guest';
}

module.exports = requireAuth;
module.exports.isSiteOperator = isSiteOperator;
module.exports.isAccount = isAccount;
module.exports.setRoleCheck = setRoleCheck;
// Middleware form, for routes that run the whole site (promos, ads, payouts,
// safety reports). Use after requireAuth.
module.exports.requireSiteOperator = function requireSiteOperator(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  if (!isSiteOperator(req)) return res.status(403).json({ error: 'site operators only' });
  next();
};
module.exports.requireAuth      = requireAuth; // routes/*.js import it as { requireAuth }
module.exports.requireRole      = requireRole;
module.exports.requireOwnerOrSelf = requireOwnerOrSelf;
module.exports.ROLE_RANK        = ROLE_RANK;
