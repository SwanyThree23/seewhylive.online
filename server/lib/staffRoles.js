'use strict';
// Admin role setup: the site owner adds or removes admins by @handle.
// - Only two roles can be set here: 'admin' and 'standard' (a normal account).
//   Nobody can be made 'owner', and owner accounts can't be changed.
// - Removing an admin takes effect at once: sign-in tokens issued before the
//   removal lose their admin role (middleware/auth.js setRoleCheck).
// - A new admin signs out and in again to get the role.
// - Every change is logged (who, whom, what, when). Emails are never read.
//
// create({ db (sqlite), pgQuery(sql, params), now? })

var SETTABLE = { admin: 'Admin', standard: 'Normal account' };
function err(status, message) { var e = new Error(message); e.status = status; return e; }

function create(deps) {
  var db = deps.db;
  var now = deps.now || function () { return Date.now(); };
  db.exec('CREATE TABLE IF NOT EXISTS staff_role_revocations (user_id TEXT PRIMARY KEY, revoked_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS staff_role_log (id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT, actor_id TEXT NOT NULL, target_id TEXT NOT NULL, target_handle TEXT, role TEXT NOT NULL, at INTEGER NOT NULL);');
  var revoked = new Map();
  db.prepare('SELECT user_id, revoked_at FROM staff_role_revocations').all().forEach(function (r) { revoked.set(r.user_id, r.revoked_at); });

  // middleware/auth.js: an admin/owner token issued before a removal is downgraded.
  function effectiveRole(userId, role, iatSec) {
    if (role !== 'admin') return role;
    var at = revoked.get(String(userId));
    if (!at) return role;
    var issued = (Number(iatSec) || 0) * 1000;
    return issued && issued > at ? role : 'viewer';
  }

  async function list(tenantId) {
    var r = await deps.pgQuery("SELECT id::text AS id, username, display_name, account_type FROM users WHERE (tenant_id = $1::uuid OR (tenant_id IS NULL AND $1::uuid = '00000000-0000-0000-0000-000000000001'::uuid)) AND account_type IN ('admin', 'owner') AND deleted_at IS NULL ORDER BY account_type DESC, username", [tenantId]);
    var log = db.prepare('SELECT target_handle, role, at FROM staff_role_log WHERE tenant_id = ? ORDER BY at DESC LIMIT 20').all(tenantId || '');
    return {
      team: (r.rows || []).map(function (u) { return { id: u.id, handle: u.username || '', name: u.display_name || u.username || 'Account', role: u.account_type }; }),
      log: log.map(function (l) { return { handle: l.target_handle, role: l.role, label: SETTABLE[l.role] || l.role, at: l.at }; }),
    };
  }

  async function setRole(o) {
    var role = String(o.role || '');
    if (!SETTABLE[role]) throw err(400, 'Pick Admin or Normal account.');
    var handle = String(o.handle || '').trim().replace(/^@/, '').slice(0, 40);
    if (!handle && !o.userId) throw err(400, 'Type their @handle.');
    var r = await deps.pgQuery(
      'SELECT id::text AS id, username, account_type FROM users WHERE (tenant_id = $1::uuid OR (tenant_id IS NULL AND $1::uuid = \'00000000-0000-0000-0000-000000000001\'::uuid)) AND deleted_at IS NULL AND ' + (o.userId ? 'id::text = $2' : 'lower(username) = lower($2)') + ' LIMIT 1',
      [o.tenantId, o.userId ? String(o.userId) : handle]);
    var u = r.rows && r.rows[0];
    if (!u) throw err(404, 'No account with that @handle here.');
    if (u.id === String(o.actorId)) throw err(400, "You can't change your own role.");
    if (u.account_type === 'owner') throw err(403, "The owner's role can't be changed.");
    if (u.account_type === role) return { id: u.id, handle: u.username, role: role, changed: false };
    var oldRole = u.account_type;
    await deps.pgQuery('UPDATE users SET account_type = $1 WHERE id::text = $2 AND (tenant_id = $3::uuid OR (tenant_id IS NULL AND $3::uuid = \'00000000-0000-0000-0000-000000000001\'::uuid))', [role, u.id, o.tenantId]);
    if (role === 'admin') { db.prepare('DELETE FROM staff_role_revocations WHERE user_id = ?').run(u.id); revoked.delete(u.id); }
    if (oldRole === 'admin' && role !== 'admin') {
      var t = now();
      db.prepare('INSERT INTO staff_role_revocations (user_id, revoked_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET revoked_at = excluded.revoked_at').run(u.id, t);
      revoked.set(u.id, t);
    }
    db.prepare('INSERT INTO staff_role_log (tenant_id, actor_id, target_id, target_handle, role, at) VALUES (?,?,?,?,?,?)').run(o.tenantId || '', String(o.actorId), u.id, u.username || '', role, now());
    return { id: u.id, handle: u.username, role: role, changed: true };
  }

  // For the older PATCH /api/admin/users/:id/role: record a removal the same way.
  function noteRoleChange(userId, oldRole, newRole) {
    userId = String(userId);
    if (newRole === 'admin') { db.prepare('DELETE FROM staff_role_revocations WHERE user_id = ?').run(userId); revoked.delete(userId); return; }
    if (oldRole === 'admin' || oldRole === 'owner') {
      var t = now();
      db.prepare('INSERT INTO staff_role_revocations (user_id, revoked_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET revoked_at = excluded.revoked_at').run(userId, t);
      revoked.set(userId, t);
    }
  }
  return { list: list, setRole: setRole, effectiveRole: effectiveRole, noteRoleChange: noteRoleChange, SETTABLE: SETTABLE };
}

module.exports = { create: create, SETTABLE: SETTABLE };
