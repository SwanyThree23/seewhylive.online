'use strict';
// Workspaces: one channel run by a team. Roles, permissions, team rules and
// the audit log. Storage lives behind a store (lib/workspaceStore.js for
// Postgres) so these rules are tested without a database.
//
// The server talks to Postgres as a role that bypasses RLS, so every check
// that matters is made here, from the database, never from a token claim.

var crypto = require('crypto');
var net = require('net');

var ROLES = ['viewer', 'moderator', 'editor', 'admin', 'owner'];
var RANK = { viewer: 1, moderator: 2, editor: 3, admin: 4, owner: 5 };
var INVITE_ROLES = ['admin', 'editor', 'moderator', 'viewer'];

// Each action needs at least this role. Unknown actions are refused.
var ACTION_MIN = {
  'workspace.view': 'viewer', 'overview.view': 'viewer', 'live.view': 'viewer',
  'analytics.view': 'viewer', 'content.view': 'viewer', 'team.view': 'viewer',
  'chat.moderate': 'moderator', 'alerts.manage': 'moderator', 'clips.create': 'moderator',
  'stream.edit': 'editor', 'broadcast.control': 'editor', 'content.manage': 'editor',
  'ads.run': 'editor', 'monetization.view': 'editor',
  'members.invite': 'admin', 'members.manage': 'admin', 'settings.manage': 'admin',
  'stream_key.view': 'admin', 'stream_key.rotate': 'admin',
  'members.manage_admins': 'owner', 'billing.manage': 'owner', 'payouts.manage': 'owner',
  'workspace.delete': 'owner', 'ownership.transfer': 'owner',
};
var ACTIONS = Object.keys(ACTION_MIN);

var SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
var RESERVED_SLUGS = ['new', 'join', 'api', 'admin', 'settings', 'dashboard', 'invite', 'invites', 'me', 'w'];
var EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
var INVITE_DAYS = 7;
var MAX_OWNED = 10;
var MAX_OPEN_INVITES = 50;
var ROLE_CACHE_MS = 30000;
var AUDIT_ACTION_RE = /^[a-z_]+\.[a-z_]+$/;

function WsError(status, code) {
  var e = new Error(code);
  e.status = status; e.code = code; e.isWsError = true;
  return e;
}

function can(role, action) {
  var min = ACTION_MIN[action];
  return !!(min && RANK[role] && RANK[role] >= RANK[min]);
}

function permissionsFor(role) {
  return ACTIONS.filter(function (a) { return can(role, a); });
}

function normSlug(s) {
  return String(s || '').trim().toLowerCase();
}

function validSlug(s) {
  return SLUG_RE.test(s) && RESERVED_SLUGS.indexOf(s) === -1;
}

// "Hana Live!" -> "hana-live"; too short -> "channel-1a2b3c".
function slugify(text) {
  var s = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  if (s.length < 3 || RESERVED_SLUGS.indexOf(s) !== -1) s = 'channel-' + crypto.randomBytes(3).toString('hex');
  return s;
}

function normEmail(e) {
  return String(e || '').trim().toLowerCase();
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function cleanName(n) {
  return String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
}

// Who may set `to` on member `target`? Returns an error code or null.
//   - nobody changes the owner or their own role
//   - only the owner gives or takes admin
function roleChangeError(actorRole, actorId, target, to) {
  if (INVITE_ROLES.indexOf(to) === -1) return 'invalid_role';
  if (!target) return 'not_a_member';
  if (target.role === 'owner') return 'cannot_change_owner';
  if (target.user_id === actorId) return 'cannot_change_own_role';
  if (!can(actorRole, 'members.manage')) return 'forbidden';
  if ((to === 'admin' || target.role === 'admin') && !can(actorRole, 'members.manage_admins')) return 'only_owner_manages_admins';
  return null;
}

function removeError(actorRole, actorId, target) {
  if (!target) return 'not_a_member';
  if (target.role === 'owner') return target.user_id === actorId ? 'owner_must_transfer_first' : 'cannot_remove_owner';
  if (target.user_id === actorId) return null; // leaving is always allowed
  if (!can(actorRole, 'members.manage')) return 'forbidden';
  if (target.role === 'admin' && !can(actorRole, 'members.manage_admins')) return 'only_owner_manages_admins';
  return null;
}

function create(opts) {
  var store = opts.store;
  var logger = opts.logger || { warn: function () {}, error: function () {}, info: function () {} };
  var now = opts.now || Date.now;
  var appUrl = String(opts.appUrl || 'https://seewhylive.online').replace(/\/+$/, '');

  // ── Roles, cached briefly; cleared on any member change. ──
  var roleCache = new Map();
  function cacheKey(wsId, userId) { return wsId + ':' + userId; }

  async function roleIn(userId, workspaceId) {
    if (!userId || !workspaceId) return null;
    var k = cacheKey(workspaceId, userId);
    var hit = roleCache.get(k);
    if (hit && hit.at > now() - ROLE_CACHE_MS) return hit.role;
    var role = await store.membership(workspaceId, userId);
    if (roleCache.size > 5000) roleCache.clear();
    roleCache.set(k, { role: role || null, at: now() });
    return role || null;
  }

  function invalidate(workspaceId, userId) {
    if (userId) { roleCache.delete(cacheKey(workspaceId, userId)); return; }
    var prefix = workspaceId + ':';
    roleCache.forEach(function (_v, k) { if (k.indexOf(prefix) === 0) roleCache.delete(k); });
  }

  // Fails closed: unknown action, no membership or any error -> false.
  async function hasPermission(userId, workspaceId, action) {
    if (!ACTION_MIN[action]) return false;
    try {
      return can(await roleIn(userId, workspaceId), action);
    } catch (e) {
      logger.warn('[workspaces] permission check failed', { err: e.message });
      return false;
    }
  }

  // ── Audit log: never blocks or fails the action it records. ──
  var auditQueue = [];
  var auditTimer = null;
  var AUDIT_QUEUE_MAX = 500;

  function flushAudit() {
    auditTimer = null;
    var batch = auditQueue.splice(0, 50);
    batch.reduce(function (p, row) {
      return p.then(function () {
        return store.insertAudit(row).catch(function (e) {
          row.tries = (row.tries || 0) + 1;
          if (row.tries < 5 && auditQueue.length < AUDIT_QUEUE_MAX) auditQueue.push(row);
          else logger.error('[workspaces] audit row dropped', { action: row.action, err: e.message });
        });
      });
    }, Promise.resolve()).then(function () {
      if (auditQueue.length && !auditTimer) scheduleAudit(30000);
    });
  }

  function scheduleAudit(ms) {
    if (auditTimer) return;
    auditTimer = setTimeout(flushAudit, ms);
    if (auditTimer.unref) auditTimer.unref();
  }

  function audit(workspaceId, userId, action, details) {
    var d = details || {};
    if (!workspaceId || !AUDIT_ACTION_RE.test(action)) return Promise.resolve(false);
    var ip = d.ip && net.isIP(String(d.ip).replace(/^::ffff:/, '')) ? String(d.ip).replace(/^::ffff:/, '') : null;
    var row = {
      workspace_id: workspaceId, user_id: userId || null, action: action,
      resource: d.resource ? String(d.resource).slice(0, 40) : null,
      resource_id: d.resourceId != null ? String(d.resourceId).slice(0, 100) : null,
      old_value: d.old === undefined ? null : d.old,
      new_value: d.new === undefined ? null : d.new,
      ip_address: ip,
    };
    return store.insertAudit(row).then(function () { return true; }, function (e) {
      logger.warn('[workspaces] audit write failed, will retry', { action: action, err: e.message });
      if (auditQueue.length < AUDIT_QUEUE_MAX) auditQueue.push(row);
      scheduleAudit(30000);
      return false;
    });
  }

  // ── Workspaces ──
  async function uniqueSlug(tenantId, base) {
    var slug = base;
    for (var n = 2; n < 50 && await store.slugExists(tenantId, slug); n++) {
      slug = base.slice(0, 40 - String(n).length - 1).replace(/-+$/, '') + '-' + n;
    }
    if (await store.slugExists(tenantId, slug)) slug = 'channel-' + crypto.randomBytes(3).toString('hex');
    return slug;
  }

  // Every creator has a personal workspace; make it on first visit.
  async function ensurePersonal(tenantId, userId) {
    var existing = await store.personalFor(userId);
    if (existing) return existing;
    var user = await store.getUser(userId);
    if (!user) throw WsError(404, 'user_not_found');
    // A personal workspace lives in the creator's own tenant.
    tenantId = user.tenant_id || tenantId;
    var slug = await uniqueSlug(tenantId, slugify(user.username));
    try {
      return await store.createWorkspace({ tenantId: tenantId, slug: slug, name: cleanName(user.display_name || user.username) || slug, ownerId: userId, isPersonal: true });
    } catch (e) {
      // Two first visits at once: the other one won.
      var again = await store.personalFor(userId);
      if (again) return again;
      // Someone else took the same slug at the same moment.
      if (e.code !== 'slug_taken') throw e;
      return store.createWorkspace({ tenantId: tenantId, slug: 'channel-' + crypto.randomBytes(3).toString('hex'), name: cleanName(user.display_name || user.username) || slug, ownerId: userId, isPersonal: true });
    }
  }

  async function listMine(tenantId, userId) {
    await ensurePersonal(tenantId, userId);
    return store.listForUser(tenantId, userId);
  }

  async function createWorkspace(tenantId, userId, input, ip) {
    var name = cleanName(input && input.name);
    if (!name) throw WsError(400, 'name_required');
    var slug = input && input.slug ? normSlug(input.slug) : slugify(name);
    if (!validSlug(slug)) throw WsError(400, 'invalid_slug');
    if (await store.countOwned(userId) >= MAX_OWNED) throw WsError(409, 'too_many_workspaces');
    if (await store.slugExists(tenantId, slug)) throw WsError(409, 'slug_taken');
    var ws;
    try {
      ws = await store.createWorkspace({ tenantId: tenantId, slug: slug, name: name, ownerId: userId, isPersonal: false });
    } catch (e) {
      if (e.code === 'slug_taken') throw WsError(409, 'slug_taken');
      throw e;
    }
    audit(ws.id, userId, 'workspace.created', { resource: 'workspace', resourceId: ws.id, new: { name: name, slug: slug }, ip: ip });
    return ws;
  }

  var HEX_RE = /^#[0-9a-fA-F]{6}$/;
  async function updateSettings(ws, userId, input, ip) {
    var b = input || {};
    var fields = {};
    if (b.name !== undefined) {
      var name = cleanName(b.name);
      if (!name) throw WsError(400, 'name_required');
      fields.name = name;
    }
    if (b.slug !== undefined) {
      var slug = normSlug(b.slug);
      if (!validSlug(slug)) throw WsError(400, 'invalid_slug');
      if (slug !== ws.slug && await store.slugExists(ws.tenant_id, slug)) throw WsError(409, 'slug_taken');
      fields.slug = slug;
    }
    if (b.avatar_url !== undefined) {
      var url = b.avatar_url == null ? null : String(b.avatar_url).trim();
      if (url && (!/^https:\/\/[^\s]+$/i.test(url) || url.length > 500)) throw WsError(400, 'invalid_avatar_url');
      fields.avatar_url = url || null;
    }
    if (b.brand_colors !== undefined) {
      var c = b.brand_colors || {};
      var colors = {};
      ['primary', 'accent'].forEach(function (k) {
        if (c[k] == null) return;
        if (!HEX_RE.test(String(c[k]))) throw WsError(400, 'invalid_color');
        colors[k] = String(c[k]).toLowerCase();
      });
      fields.brand_colors = colors;
    }
    if (!Object.keys(fields).length) throw WsError(400, 'nothing_to_change');
    var old = {};
    Object.keys(fields).forEach(function (k) { old[k] = ws[k] === undefined ? null : ws[k]; });
    var updated;
    try {
      updated = await store.updateWorkspace(ws.id, fields);
    } catch (e) {
      if (e.code === 'slug_taken') throw WsError(409, 'slug_taken');
      throw e;
    }
    audit(ws.id, userId, 'workspace.settings_updated', { resource: 'workspace', resourceId: ws.id, old: old, new: fields, ip: ip });
    return updated;
  }

  async function deleteWorkspace(ws, userId, ip) {
    if (ws.is_personal) throw WsError(409, 'cannot_delete_personal');
    await store.softDelete(ws.id);
    invalidate(ws.id);
    audit(ws.id, userId, 'workspace.deleted', { resource: 'workspace', resourceId: ws.id, ip: ip });
  }

  // ── Members ──
  async function listMembers(ws, actorRole) {
    var rows = await store.listMembers(ws.id);
    var showEmail = can(actorRole, 'members.invite');
    return rows.map(function (m) {
      var out = { user_id: m.user_id, username: m.username, display_name: m.display_name, avatar_url: m.avatar_url, role: m.role, joined_at: m.joined_at };
      if (showEmail) out.email = m.email || null;
      return out;
    });
  }

  async function changeRole(ws, actorId, actorRole, targetId, to, ip) {
    var target = await store.member(ws.id, targetId);
    var err = roleChangeError(actorRole, actorId, target, to);
    if (err) throw WsError(err === 'not_a_member' ? 404 : err === 'invalid_role' ? 400 : 403, err);
    if (target.role === to) return target;
    await store.setRole(ws.id, targetId, to);
    invalidate(ws.id, targetId);
    audit(ws.id, actorId, 'member.role_changed', { resource: 'member', resourceId: targetId, old: { role: target.role }, new: { role: to }, ip: ip });
    return Object.assign({}, target, { role: to });
  }

  async function removeMember(ws, actorId, actorRole, targetId, ip) {
    var target = await store.member(ws.id, targetId);
    var err = removeError(actorRole, actorId, target);
    if (err) throw WsError(err === 'not_a_member' ? 404 : err === 'owner_must_transfer_first' ? 409 : 403, err);
    await store.removeMember(ws.id, targetId);
    invalidate(ws.id, targetId);
    audit(ws.id, actorId, targetId === actorId ? 'member.left' : 'member.removed', { resource: 'member', resourceId: targetId, old: { role: target.role }, ip: ip });
  }

  async function transferOwnership(ws, actorId, toId, ip) {
    if (toId === actorId) throw WsError(400, 'already_owner');
    var target = await store.member(ws.id, toId);
    if (!target) throw WsError(404, 'not_a_member');
    if (target.role !== 'admin') throw WsError(409, 'new_owner_must_be_admin');
    if (ws.is_personal) throw WsError(409, 'cannot_transfer_personal');
    try {
      await store.transferOwnership(ws.id, actorId, toId);
    } catch (e) {
      if (e.code === 'owner_changed' || e.code === 'not_a_member') throw WsError(409, e.code);
      throw e;
    }
    invalidate(ws.id);
    audit(ws.id, actorId, 'ownership.transferred', { resource: 'workspace', resourceId: ws.id, old: { owner_id: actorId }, new: { owner_id: toId }, ip: ip });
  }

  // ── Invites: the token is shown once; only its hash is stored. ──
  function inviteUrl(token) {
    // A fragment, so the token stays out of server and proxy logs.
    return appUrl + '/dashboard/join#token=' + token;
  }

  function publicInvite(i) {
    return { id: i.id, email: i.email, role: i.role, invited_by: i.invited_by, expires_at: i.expires_at, created_at: i.created_at };
  }

  async function createInvite(ws, actorId, actorRole, input, ip) {
    var email = normEmail(input && input.email);
    var role = String((input && input.role) || 'viewer');
    if (!EMAIL_RE.test(email) || email.length > 320) throw WsError(400, 'invalid_email');
    if (INVITE_ROLES.indexOf(role) === -1) throw WsError(400, 'invalid_role');
    if (role === 'admin' && !can(actorRole, 'members.manage_admins')) throw WsError(403, 'only_owner_manages_admins');
    if (await store.memberByEmail(ws.id, email)) throw WsError(409, 'already_a_member');
    if (await store.openInviteFor(ws.id, email)) throw WsError(409, 'already_invited');
    if (await store.countOpenInvites(ws.id) >= MAX_OPEN_INVITES) throw WsError(409, 'too_many_invites');
    var token = crypto.randomBytes(32).toString('base64url');
    var invite;
    try {
      invite = await store.createInvite({ workspaceId: ws.id, email: email, role: role, tokenHash: hashToken(token), invitedBy: actorId, expiresAt: new Date(now() + INVITE_DAYS * 86400e3) });
    } catch (e) {
      if (e.code === 'already_invited') throw WsError(409, 'already_invited');
      throw e;
    }
    audit(ws.id, actorId, 'invite.created', { resource: 'invite', resourceId: invite.id, new: { email: email, role: role }, ip: ip });
    return { invite: publicInvite(invite), invite_url: inviteUrl(token) };
  }

  async function listInvites(ws) {
    return (await store.listInvites(ws.id)).map(publicInvite);
  }

  async function openInvite(ws, actorRole, inviteId) {
    var invite = await store.getInvite(ws.id, inviteId);
    if (!invite || invite.accepted_at || invite.revoked_at) throw WsError(404, 'invite_not_found');
    if (invite.role === 'admin' && !can(actorRole, 'members.manage_admins')) throw WsError(403, 'only_owner_manages_admins');
    return invite;
  }

  // New token and a fresh week; the old link stops working.
  async function resendInvite(ws, actorId, actorRole, inviteId, ip) {
    var invite = await openInvite(ws, actorRole, inviteId);
    var token = crypto.randomBytes(32).toString('base64url');
    var updated = await store.refreshInvite(invite.id, hashToken(token), new Date(now() + INVITE_DAYS * 86400e3));
    audit(ws.id, actorId, 'invite.resent', { resource: 'invite', resourceId: invite.id, ip: ip });
    return { invite: publicInvite(updated), invite_url: inviteUrl(token) };
  }

  async function revokeInvite(ws, actorId, actorRole, inviteId, ip) {
    var invite = await openInvite(ws, actorRole, inviteId);
    await store.revokeInvite(invite.id);
    audit(ws.id, actorId, 'invite.revoked', { resource: 'invite', resourceId: invite.id, old: { email: invite.email, role: invite.role }, ip: ip });
  }

  // The invite is for one email address: only the account with it may accept.
  async function acceptInvite(userId, token, ip) {
    if (!token || typeof token !== 'string' || token.length > 200) throw WsError(400, 'invalid_token');
    var user = await store.getUser(userId);
    if (!user) throw WsError(404, 'user_not_found');
    var result = await store.acceptInvite(hashToken(token), userId, normEmail(user.email), new Date(now()));
    if (result.error) {
      var status = { invite_not_found: 404, invite_expired: 410, email_mismatch: 403 }[result.error] || 400;
      throw WsError(status, result.error);
    }
    invalidate(result.workspace.id, userId);
    if (!result.alreadyMember) {
      audit(result.workspace.id, userId, 'member.joined', { resource: 'member', resourceId: userId, new: { role: result.role }, ip: ip });
    }
    return { workspace: { id: result.workspace.id, slug: result.workspace.slug, name: result.workspace.name }, role: result.role };
  }

  // Every member sees the activity feed; invitee email addresses only admins.
  function hideEmail(v) {
    if (!v || typeof v !== 'object' || !('email' in v)) return v;
    var out = Object.assign({}, v);
    delete out.email;
    return out;
  }

  async function listAudit(ws, actorRole, query) {
    var q = query || {};
    var limit = Math.min(Math.max(parseInt(q.limit, 10) || 50, 1), 100);
    var before = q.before != null && /^\d{1,18}$/.test(String(q.before)) ? String(q.before) : null;
    var rows = await store.listAudit(ws.id, before, limit);
    if (can(actorRole, 'members.invite')) return rows;
    return rows.map(function (r) { return Object.assign({}, r, { old_value: hideEmail(r.old_value), new_value: hideEmail(r.new_value) }); });
  }

  // ── Express middleware ──
  function sendError(res, e, logTag) {
    if (e && e.isWsError) return res.status(e.status).json({ error: e.code });
    logger.error('[workspaces] ' + (logTag || 'request failed'), { err: e && e.message });
    return res.status(503).json({ error: 'workspace_unavailable' });
  }

  // Resolves :workspaceSlug within the caller's tenant and checks the action.
  // Not a member: 404, so the workspace's existence isn't revealed.
  function requirePermission(action) {
    if (!ACTION_MIN[action]) throw new Error('unknown workspace action: ' + action);
    return function (req, res, next) {
      var userId = req.user && req.user.id;
      if (!userId || userId === 'anon') return res.status(401).json({ error: 'unauthorized' });
      var slug = normSlug(req.params.workspaceSlug);
      if (!SLUG_RE.test(slug)) return res.status(404).json({ error: 'workspace_not_found' });
      Promise.resolve().then(async function () {
        var ws = await store.findBySlug(req.tenantId, slug);
        var role = ws ? await roleIn(userId, ws.id) : null;
        if (!ws || !role) return res.status(404).json({ error: 'workspace_not_found' });
        if (!can(role, action)) return res.status(403).json({ error: 'forbidden', needs: ACTION_MIN[action] });
        req.workspace = ws;
        req.wsRole = role;
        next();
      }).catch(function (e) { sendError(res, e, 'permission check failed'); });
    };
  }

  return {
    roleIn: roleIn, hasPermission: hasPermission, requirePermission: requirePermission, invalidate: invalidate,
    audit: audit, ensurePersonal: ensurePersonal, listMine: listMine, createWorkspace: createWorkspace,
    updateSettings: updateSettings, deleteWorkspace: deleteWorkspace,
    listMembers: listMembers, changeRole: changeRole, removeMember: removeMember, transferOwnership: transferOwnership,
    createInvite: createInvite, listInvites: listInvites, resendInvite: resendInvite, revokeInvite: revokeInvite,
    acceptInvite: acceptInvite, listAudit: listAudit, sendError: sendError,
    _auditQueue: auditQueue, _flushAudit: flushAudit,
  };
}

module.exports = {
  create: create, can: can, permissionsFor: permissionsFor, slugify: slugify, validSlug: validSlug,
  hashToken: hashToken, roleChangeError: roleChangeError, removeError: removeError, WsError: WsError,
  ROLES: ROLES, INVITE_ROLES: INVITE_ROLES, ACTIONS: ACTIONS, ACTION_MIN: ACTION_MIN,
};
