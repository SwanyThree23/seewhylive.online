'use strict';
// Postgres storage for lib/workspaces.js. Tables come from
// supabase/migrations/20261213000000_workspaces.sql. Every query is scoped by
// the workspace id the caller already resolved; nothing takes an id from the
// client without that scope.

var DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';
var WS_COLS = 'w.id, w.tenant_id, w.slug, w.name, w.owner_id, w.plan, w.avatar_url, w.brand_colors, w.is_personal, w.created_at, w.updated_at';
var INVITE_COLS = 'id, workspace_id, email, role, invited_by, expires_at, accepted_at, revoked_at, created_at';

function tenantOf(t) { return t || DEFAULT_TENANT_ID; }

function uniqueViolation(e, constraint) {
  return e && e.code === '23505' && (!constraint || String(e.constraint || '').indexOf(constraint) !== -1);
}

function create(opts) {
  var db = opts.db;

  async function tx(fn) {
    var client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      var out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch (_) { /* connection gone */ }
      throw e;
    } finally {
      client.release();
    }
  }

  async function one(sql, params) {
    var r = await db.query(sql, params);
    return (r.rows && r.rows[0]) || null;
  }

  return {
    findBySlug: function (tenantId, slug) {
      return one('SELECT ' + WS_COLS + ' FROM workspaces w WHERE w.tenant_id = $1 AND w.slug = $2 AND w.deleted_at IS NULL', [tenantOf(tenantId), slug]);
    },

    membership: async function (workspaceId, userId) {
      var r = await one(
        'SELECT m.role FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id AND w.deleted_at IS NULL' +
        ' WHERE m.workspace_id = $1 AND m.user_id::text = $2', [workspaceId, String(userId)]);
      return r ? r.role : null;
    },

    member: function (workspaceId, userId) {
      return one('SELECT workspace_id, user_id::text AS user_id, role, joined_at FROM workspace_members WHERE workspace_id = $1 AND user_id::text = $2', [workspaceId, String(userId)]);
    },

    listForUser: async function (tenantId, userId) {
      var r = await db.query(
        'SELECT ' + WS_COLS + ', m.role FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id' +
        ' WHERE m.user_id::text = $1 AND w.tenant_id = $2 AND w.deleted_at IS NULL ORDER BY w.is_personal DESC, w.name', [String(userId), tenantOf(tenantId)]);
      return r.rows;
    },

    personalFor: function (userId) {
      return one('SELECT ' + WS_COLS + ' FROM workspaces w WHERE w.owner_id::text = $1 AND w.is_personal AND w.deleted_at IS NULL', [String(userId)]);
    },

    slugExists: async function (tenantId, slug) {
      return !!(await one('SELECT 1 AS x FROM workspaces WHERE tenant_id = $1 AND slug = $2', [tenantOf(tenantId), slug]));
    },

    countOwned: async function (userId) {
      var r = await one('SELECT count(*)::int AS n FROM workspaces WHERE owner_id::text = $1 AND deleted_at IS NULL', [String(userId)]);
      return r ? r.n : 0;
    },

    getUser: function (userId) {
      return one('SELECT id::text AS id, username, display_name, email, avatar_url, tenant_id::text AS tenant_id FROM users WHERE id::text = $1 AND deleted_at IS NULL', [String(userId)]);
    },

    createWorkspace: function (w) {
      return tx(async function (c) {
        var r;
        try {
          r = await c.query(
            'INSERT INTO workspaces (tenant_id, slug, name, owner_id, is_personal) VALUES ($1, $2, $3, $4, $5)' +
            ' RETURNING id, tenant_id, slug, name, owner_id, plan, avatar_url, brand_colors, is_personal, created_at, updated_at',
            [tenantOf(w.tenantId), w.slug, w.name, w.ownerId, !!w.isPersonal]);
        } catch (e) {
          if (uniqueViolation(e, 'slug')) { var err = new Error('slug_taken'); err.code = 'slug_taken'; throw err; }
          throw e;
        }
        await c.query("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [r.rows[0].id, w.ownerId]);
        return Object.assign({ role: 'owner' }, r.rows[0]);
      });
    },

    updateWorkspace: async function (workspaceId, fields) {
      var allowed = ['name', 'slug', 'avatar_url', 'brand_colors'];
      var sets = [];
      var params = [workspaceId];
      allowed.forEach(function (k) {
        if (fields[k] === undefined) return;
        params.push(k === 'brand_colors' ? JSON.stringify(fields[k]) : fields[k]);
        sets.push(k + ' = $' + params.length + (k === 'brand_colors' ? '::jsonb' : ''));
      });
      try {
        return await one('UPDATE workspaces w SET ' + sets.join(', ') + ', updated_at = now() WHERE w.id = $1 AND w.deleted_at IS NULL RETURNING ' + WS_COLS, params);
      } catch (e) {
        if (uniqueViolation(e, 'slug')) { var err = new Error('slug_taken'); err.code = 'slug_taken'; throw err; }
        throw e;
      }
    },

    softDelete: function (workspaceId) {
      return db.query('UPDATE workspaces SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL', [workspaceId]);
    },

    listMembers: async function (workspaceId) {
      var r = await db.query(
        'SELECT m.user_id::text AS user_id, m.role, m.joined_at, u.username, u.display_name, u.avatar_url, u.email' +
        ' FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1' +
        " ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 WHEN 'moderator' THEN 3 ELSE 4 END, m.joined_at", [workspaceId]);
      return r.rows;
    },

    memberByEmail: function (workspaceId, email) {
      return one('SELECT m.user_id::text AS user_id FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND lower(u.email) = $2', [workspaceId, email]);
    },

    setRole: function (workspaceId, userId, role) {
      return db.query("UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id::text = $2 AND role <> 'owner'", [workspaceId, String(userId), role]);
    },

    removeMember: function (workspaceId, userId) {
      return db.query("DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id::text = $2 AND role <> 'owner'", [workspaceId, String(userId)]);
    },

    // Payouts follow the owner's own Stripe account, so a new owner connects theirs.
    transferOwnership: function (workspaceId, fromId, toId) {
      return tx(async function (c) {
        var w = await c.query('SELECT owner_id::text AS owner_id FROM workspaces WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [workspaceId]);
        if (!w.rows[0] || w.rows[0].owner_id !== String(fromId)) { var e = new Error('owner_changed'); e.code = 'owner_changed'; throw e; }
        await c.query("UPDATE workspace_members SET role = 'admin' WHERE workspace_id = $1 AND user_id::text = $2", [workspaceId, String(fromId)]);
        var to = await c.query("UPDATE workspace_members SET role = 'owner' WHERE workspace_id = $1 AND user_id::text = $2 AND role = 'admin'", [workspaceId, String(toId)]);
        if (to.rowCount !== 1) { var e2 = new Error('not_a_member'); e2.code = 'not_a_member'; throw e2; }
        await c.query('UPDATE workspaces SET owner_id = $2, stripe_account_id = NULL, updated_at = now() WHERE id = $1', [workspaceId, toId]);
      });
    },

    countOpenInvites: async function (workspaceId) {
      var r = await one('SELECT count(*)::int AS n FROM workspace_invites WHERE workspace_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()', [workspaceId]);
      return r ? r.n : 0;
    },

    // An expired open invite still holds the (workspace, email) slot; clear it.
    openInviteFor: async function (workspaceId, email) {
      await db.query('UPDATE workspace_invites SET revoked_at = now() WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at <= now()', [workspaceId, email]);
      return one('SELECT ' + INVITE_COLS + ' FROM workspace_invites WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL', [workspaceId, email]);
    },

    createInvite: async function (i) {
      try {
        return await one(
          'INSERT INTO workspace_invites (workspace_id, email, role, token_hash, invited_by, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ' + INVITE_COLS,
          [i.workspaceId, i.email, i.role, i.tokenHash, i.invitedBy, i.expiresAt]);
      } catch (e) {
        if (uniqueViolation(e, 'workspace_invites_open')) { var err = new Error('already_invited'); err.code = 'already_invited'; throw err; }
        throw e;
      }
    },

    listInvites: async function (workspaceId) {
      var r = await db.query('SELECT ' + INVITE_COLS + ' FROM workspace_invites WHERE workspace_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC', [workspaceId]);
      return r.rows;
    },

    getInvite: function (workspaceId, inviteId) {
      if (!/^[0-9a-f-]{36}$/i.test(String(inviteId))) return Promise.resolve(null);
      return one('SELECT ' + INVITE_COLS + ' FROM workspace_invites WHERE workspace_id = $1 AND id = $2', [workspaceId, inviteId]);
    },

    refreshInvite: function (inviteId, tokenHash, expiresAt) {
      return one('UPDATE workspace_invites SET token_hash = $2, expires_at = $3 WHERE id = $1 RETURNING ' + INVITE_COLS, [inviteId, tokenHash, expiresAt]);
    },

    revokeInvite: function (inviteId) {
      return db.query('UPDATE workspace_invites SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL AND accepted_at IS NULL', [inviteId]);
    },

    acceptInvite: function (tokenHash, userId, email, at) {
      return tx(async function (c) {
        var r = await c.query(
          'SELECT i.id, i.workspace_id, i.email, i.role, i.invited_by, i.expires_at, w.slug, w.name FROM workspace_invites i' +
          ' JOIN workspaces w ON w.id = i.workspace_id AND w.deleted_at IS NULL' +
          ' WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL FOR UPDATE OF i', [tokenHash]);
        var inv = r.rows[0];
        if (!inv) return { error: 'invite_not_found' };
        if (new Date(inv.expires_at) <= at) return { error: 'invite_expired' };
        if (inv.email !== email) return { error: 'email_mismatch' };
        var ins = await c.query(
          'INSERT INTO workspace_members (workspace_id, user_id, role, invited_by) VALUES ($1, $2, $3, $4) ON CONFLICT (workspace_id, user_id) DO NOTHING',
          [inv.workspace_id, userId, inv.role, inv.invited_by]);
        var role = inv.role;
        if (ins.rowCount === 0) {
          var cur = await c.query('SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id::text = $2', [inv.workspace_id, String(userId)]);
          role = cur.rows[0] ? cur.rows[0].role : inv.role;
        }
        await c.query('UPDATE workspace_invites SET accepted_at = now(), accepted_by = $2 WHERE id = $1', [inv.id, userId]);
        return { workspace: { id: inv.workspace_id, slug: inv.slug, name: inv.name }, role: role, alreadyMember: ins.rowCount === 0 };
      });
    },

    insertAudit: function (a) {
      return db.query(
        'INSERT INTO audit_logs (workspace_id, user_id, action, resource, resource_id, old_value, new_value, ip_address) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::inet)',
        [a.workspace_id, a.user_id, a.action, a.resource, a.resource_id,
          a.old_value == null ? null : JSON.stringify(a.old_value), a.new_value == null ? null : JSON.stringify(a.new_value), a.ip_address]);
    },

    // Newest first. The IP address stays server-side.
    listAudit: async function (workspaceId, beforeId, limit) {
      var params = [workspaceId, limit];
      var where = 'a.workspace_id = $1';
      if (beforeId) { params.push(beforeId); where += ' AND a.id < $3'; }
      var r = await db.query(
        'SELECT a.id::text AS id, a.action, a.resource, a.resource_id, a.old_value, a.new_value, a.created_at,' +
        ' a.user_id::text AS user_id, u.username, u.display_name, u.avatar_url' +
        ' FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE ' + where + ' ORDER BY a.id DESC LIMIT $2', params);
      return r.rows;
    },
  };
}

module.exports = { create: create, DEFAULT_TENANT_ID: DEFAULT_TENANT_ID };
