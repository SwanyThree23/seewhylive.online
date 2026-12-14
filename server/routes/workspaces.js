'use strict';
// Workspace and team API.
//   /api/workspaces            your workspaces; create one; accept an invite
//   /api/w/:workspaceSlug/...  one workspace, checked with requirePermission
// Workspace and user ids always come from the URL slug and the session, never
// from the request body.

var express = require('express');
var { rateLimit } = require('express-rate-limit');
var { requireAuth } = require('../middleware/auth');
var workspaces = require('../lib/workspaces');

function create(opts) {
  var ws = opts.service;
  // lib/workspaceData.js (SQLite stats); looked up per request, as it is made after the routes.
  var getData = opts.getData || function () { return opts.data || null; };
  var auth = opts.requireAuth || requireAuth;
  var limit = opts.rateLimit !== false;
  var perUser = function (max, windowMs) {
    if (!limit) return function (_req, _res, next) { next(); };
    return rateLimit({
      windowMs: windowMs, max: max, standardHeaders: true, legacyHeaders: false,
      keyGenerator: function (req) { return 'u:' + ((req.user && req.user.id) || req.ip); },
      message: { error: 'too_many_requests' },
    });
  };
  var createLimit = perUser(10, 3600e3);
  var inviteLimit = perUser(30, 3600e3);
  var acceptLimit = perUser(20, 900e3);

  function run(fn) {
    return function (req, res) {
      Promise.resolve().then(function () { return fn(req, res); })
        .catch(function (e) { ws.sendError(res, e, req.method + ' ' + req.baseUrl + req.route.path); });
    };
  }

  function signedIn(req, res, next) {
    if (!req.user || !req.user.id || req.user.id === 'anon') return res.status(401).json({ error: 'unauthorized' });
    next();
  }

  function summary(w, role) {
    return { id: w.id, slug: w.slug, name: w.name, avatar_url: w.avatar_url || null, brand_colors: w.brand_colors || {}, plan: w.plan, is_personal: !!w.is_personal, role: role || w.role };
  }

  // ── /api/workspaces ──
  var list = express.Router();
  list.use(auth, signedIn);

  list.get('/', run(async function (req, res) {
    var rows = await ws.listMine(req.tenantId, req.user.id);
    var data = getData();
    if (data) {
      var personal = rows.find(function (w) { return w.is_personal && w.role === 'owner'; });
      if (personal) data.remember(req.user.id, personal);
    }
    res.json({ workspaces: rows.map(function (w) { return summary(w); }) });
  }));

  list.post('/', createLimit, run(async function (req, res) {
    var w = await ws.createWorkspace(req.tenantId, req.user.id, req.body || {}, req.ip);
    res.status(201).json({ workspace: summary(w, 'owner') });
  }));

  list.post('/invites/accept', acceptLimit, run(async function (req, res) {
    var out = await ws.acceptInvite(req.user.id, (req.body || {}).token, req.ip);
    res.json(out);
  }));

  // ── /api/w/:workspaceSlug ──
  var one = express.Router();
  one.use(auth, signedIn);
  var need = ws.requirePermission;

  one.get('/:workspaceSlug/me', need('workspace.view'), function (req, res) {
    res.json({ workspace: summary(req.workspace, req.wsRole), user_id: String(req.user.id), role: req.wsRole, permissions: workspaces.permissionsFor(req.wsRole) });
  });

  one.patch('/:workspaceSlug', need('settings.manage'), run(async function (req, res) {
    var w = await ws.updateSettings(req.workspace, req.user.id, req.body || {}, req.ip);
    res.json({ workspace: summary(w, req.wsRole) });
  }));

  one.delete('/:workspaceSlug', need('workspace.delete'), run(async function (req, res) {
    await ws.deleteWorkspace(req.workspace, req.user.id, req.ip);
    res.status(204).end();
  }));

  one.get('/:workspaceSlug/members', need('team.view'), run(async function (req, res) {
    res.json({ members: await ws.listMembers(req.workspace, req.wsRole) });
  }));

  one.patch('/:workspaceSlug/members/:userId', need('members.manage'), run(async function (req, res) {
    var m = await ws.changeRole(req.workspace, req.user.id, req.wsRole, req.params.userId, String((req.body || {}).role || ''), req.ip);
    res.json({ member: { user_id: m.user_id, role: m.role } });
  }));

  // Anyone may remove themselves (leave); removing others is checked inside.
  one.delete('/:workspaceSlug/members/:userId', need('workspace.view'), run(async function (req, res) {
    await ws.removeMember(req.workspace, req.user.id, req.wsRole, req.params.userId, req.ip);
    res.status(204).end();
  }));

  one.post('/:workspaceSlug/transfer', need('ownership.transfer'), run(async function (req, res) {
    await ws.transferOwnership(req.workspace, req.user.id, String((req.body || {}).user_id || ''), req.ip);
    res.status(204).end();
  }));

  one.get('/:workspaceSlug/invites', need('members.invite'), run(async function (req, res) {
    res.json({ invites: await ws.listInvites(req.workspace) });
  }));

  one.post('/:workspaceSlug/invites', need('members.invite'), inviteLimit, run(async function (req, res) {
    res.status(201).json(await ws.createInvite(req.workspace, req.user.id, req.wsRole, req.body || {}, req.ip));
  }));

  one.post('/:workspaceSlug/invites/:inviteId/resend', need('members.invite'), inviteLimit, run(async function (req, res) {
    res.json(await ws.resendInvite(req.workspace, req.user.id, req.wsRole, req.params.inviteId, req.ip));
  }));

  one.delete('/:workspaceSlug/invites/:inviteId', need('members.invite'), run(async function (req, res) {
    await ws.revokeInvite(req.workspace, req.user.id, req.wsRole, req.params.inviteId, req.ip);
    res.status(204).end();
  }));

  one.get('/:workspaceSlug/activity', need('overview.view'), run(async function (req, res) {
    res.json({ entries: await ws.listAudit(req.workspace, req.wsRole, req.query) });
  }));

  one.get('/:workspaceSlug/overview', need('overview.view'), run(async function (req, res) {
    var data = getData();
    if (!data) return res.status(503).json({ error: 'workspace_unavailable' });
    res.json(data.overview(req.workspace.id, { withEarnings: workspaces.can(req.wsRole, 'monetization.view') }));
  }));

  one.get('/:workspaceSlug/broadcasts', need('analytics.view'), run(async function (req, res) {
    var data = getData();
    if (!data) return res.status(503).json({ error: 'workspace_unavailable' });
    res.json({ broadcasts: data.broadcasts(req.workspace.id, req.query) });
  }));

  // ── Live Control ──
  // Destination labels and state only: stream keys never leave lib/liveRelays.js.
  var getRelays = opts.getRelays || function () { return null; };
  var ROOM_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  one.get('/:workspaceSlug/live', need('live.view'), run(async function (req, res) {
    var data = getData();
    if (!data) return res.status(503).json({ error: 'workspace_unavailable' });
    var relays = getRelays();
    var rooms = data.live(req.workspace.id).map(function (l) {
      return Object.assign({}, l, { destinations: relays ? relays.list(l.roomId) : [] });
    });
    res.json({ rooms: rooms, canControl: workspaces.can(req.wsRole, 'broadcast.control') });
  }));

  // The room must be this workspace's, whatever the caller's role elsewhere.
  function ownRoom(req, res, next) {
    var data = getData();
    var roomId = String(req.params.roomId || '').toLowerCase();
    if (!ROOM_RE.test(roomId) || !data || data.roomWorkspace(roomId) !== req.workspace.id) return res.status(404).json({ error: 'room_not_found' });
    if (!getRelays()) return res.status(503).json({ error: 'workspace_unavailable' });
    req.roomId = roomId;
    next();
  }

  one.delete('/:workspaceSlug/live/:roomId/destinations/:destId', need('broadcast.control'), ownRoom, run(async function (req, res) {
    var relays = getRelays();
    var before = relays.list(req.roomId).find(function (r) { return r.id === req.params.destId; });
    if (!before || !relays.remove(req.roomId, String(req.params.destId))) return res.status(404).json({ error: 'destination_not_found' });
    ws.audit(req.workspace.id, req.user.id, 'destination.stopped', { resource: 'destination', resourceId: before.id, old: { label: before.label, platform: before.platform, roomId: req.roomId }, ip: req.ip });
    res.status(204).end();
  }));

  one.post('/:workspaceSlug/live/:roomId/destinations/:destId/retry', need('broadcast.control'), ownRoom, run(async function (req, res) {
    var r = getRelays().retry(req.roomId, String(req.params.destId));
    if (!r) return res.status(409).json({ error: 'destination_running' });
    ws.audit(req.workspace.id, req.user.id, 'destination.retried', { resource: 'destination', resourceId: r.id, new: { label: r.label, platform: r.platform, roomId: req.roomId }, ip: req.ip });
    res.json({ destination: r });
  }));

  // ── Content plan (lib/contentPlan.js) ──
  // Everyone on the team sees it; editors and up change it. Assignees must be
  // members of this workspace. Creating, moving and removing are logged.
  var getPlan = opts.getPlan || function () { return null; };
  var planLimit = perUser(600, 3600e3);
  var ITEM_RE = /^[0-9a-f-]{36}$/i;

  function plan(res) {
    var p = getPlan();
    if (!p) res.status(503).json({ error: 'workspace_unavailable' });
    return p;
  }

  async function assigneeOk(req) {
    var b = req.body || {};
    if (!Object.prototype.hasOwnProperty.call(b, 'assignee_id') || b.assignee_id == null || b.assignee_id === '') return true;
    var members = await ws.listMembers(req.workspace, req.wsRole);
    return members.some(function (m) { return String(m.user_id) === String(b.assignee_id); });
  }

  function auditTitle(t) { return String(t || '').slice(0, 80); }

  one.get('/:workspaceSlug/plan', need('content.view'), function (req, res) {
    var p = plan(res); if (!p) return;
    res.json({ items: p.list(req.workspace.id), canEdit: workspaces.can(req.wsRole, 'content.manage') });
  });

  one.post('/:workspaceSlug/plan', need('content.manage'), planLimit, run(async function (req, res) {
    var p = plan(res); if (!p) return;
    if (!(await assigneeOk(req))) return res.status(400).json({ error: 'assignee_not_member' });
    var out = p.add(req.workspace.id, req.user.id, req.body || {});
    if (out.error) return res.status(out.status).json({ error: out.error });
    ws.audit(req.workspace.id, req.user.id, 'content.item_created', { resource: 'content', resourceId: out.item.id, new: { title: auditTitle(out.item.title), stage: out.item.stage }, ip: req.ip });
    res.status(201).json({ item: out.item });
  }));

  one.patch('/:workspaceSlug/plan/:itemId', need('content.manage'), planLimit, run(async function (req, res) {
    var p = plan(res); if (!p) return;
    if (!ITEM_RE.test(req.params.itemId)) return res.status(404).json({ error: 'item_not_found' });
    if (!(await assigneeOk(req))) return res.status(400).json({ error: 'assignee_not_member' });
    var out = p.update(req.workspace.id, req.params.itemId, req.body || {});
    if (out.error) return res.status(out.status).json({ error: out.error });
    if (out.before.stage !== out.item.stage) {
      ws.audit(req.workspace.id, req.user.id, 'content.item_moved', { resource: 'content', resourceId: out.item.id, old: { stage: out.before.stage }, new: { stage: out.item.stage, title: auditTitle(out.item.title) }, ip: req.ip });
    }
    res.json({ item: out.item });
  }));

  one.delete('/:workspaceSlug/plan/:itemId', need('content.manage'), planLimit, function (req, res) {
    var p = plan(res); if (!p) return;
    var gone = ITEM_RE.test(req.params.itemId) ? p.remove(req.workspace.id, req.params.itemId) : null;
    if (!gone) return res.status(404).json({ error: 'item_not_found' });
    ws.audit(req.workspace.id, req.user.id, 'content.item_deleted', { resource: 'content', resourceId: gone.id, old: { title: auditTitle(gone.title), stage: gone.stage }, ip: req.ip });
    res.status(204).end();
  });

  // ── Monthly goals (lib/workspaceGoals.js) ──
  // Everyone sees progress; the earnings goal only with monetization.view.
  // Editors and up set the targets.
  var getGoals = opts.getGoals || function () { return null; };
  var goalLimit = perUser(120, 3600e3);

  one.get('/:workspaceSlug/goals', need('overview.view'), function (req, res) {
    var g = getGoals();
    if (!g) return res.status(503).json({ error: 'workspace_unavailable' });
    var out = g.progress(req.workspace.id, { month: req.query.month, tzMin: req.query.tz, withEarnings: workspaces.can(req.wsRole, 'monetization.view') });
    if (out.error) return res.status(400).json({ error: out.error });
    res.json(Object.assign(out, { canEdit: workspaces.can(req.wsRole, 'content.manage') }));
  });

  one.put('/:workspaceSlug/goals', need('content.manage'), goalLimit, function (req, res) {
    var g = getGoals();
    if (!g) return res.status(503).json({ error: 'workspace_unavailable' });
    var body = (req.body || {}).goals;
    if (!workspaces.can(req.wsRole, 'monetization.view') && body && body.earningsCents != null) return res.status(403).json({ error: 'forbidden' });
    var out = g.set(req.workspace.id, req.user.id, body);
    if (out.error) return res.status(400).json({ error: out.error });
    // Which goals, not their values: the activity log is open to every role, the earnings goal is not.
    ws.audit(req.workspace.id, req.user.id, 'workspace.goals_updated', { resource: 'workspace', resourceId: req.workspace.id, new: { metrics: Object.keys(out.goals) }, ip: req.ip });
    res.json({ goals: out.goals });
  });

  return { list: list, one: one };
}

module.exports = { create: create };
