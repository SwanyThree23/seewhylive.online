'use strict';
// One check for "may this person run this workspace?".
//
// The token's role claim is not enough on its own: a role says what someone is
// somewhere, not here. This asks the database, the same way login derives the
// role: the workspace's owner, or a live account in this workspace whose
// account type is owner or admin. Fails closed on any error.

var MANAGER_TYPES = ['owner', 'admin'];

function create(opts) {
  var db = opts.db;

  async function isManager(tenantId, userId) {
    if (!tenantId || !userId) return false;
    var r = await db.query(
      'SELECT (EXISTS (SELECT 1 FROM tenants WHERE id::text = $1 AND owner_id::text = $2)' +
      ' OR EXISTS (SELECT 1 FROM users WHERE id::text = $2 AND tenant_id::text = $1 AND deleted_at IS NULL' +
      ' AND account_type = ANY($3))) AS ok',
      [String(tenantId), String(userId), MANAGER_TYPES]
    );
    return !!(r && r.rows && r.rows[0] && r.rows[0].ok);
  }

  function requireManager(req, res, next) {
    var u = req.user || {};
    if (MANAGER_TYPES.indexOf(u.role) === -1) return res.status(403).json({ error: 'owner or admin required' });
    isManager(req.tenantId, u.id).then(function (ok) {
      if (!ok) return res.status(403).json({ error: 'owner or admin of this workspace required' });
      next();
    }, function () {
      res.status(503).json({ error: 'could not check workspace access' });
    });
  }

  return { isManager: isManager, requireManager: requireManager };
}

module.exports = { create: create, MANAGER_TYPES: MANAGER_TYPES };
