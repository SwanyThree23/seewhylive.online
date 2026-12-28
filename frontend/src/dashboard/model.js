/* Team dashboard: routes, navigation and team rules, with no React, so they are
   tested from server/test/dashboardModel.test.js.
   The server checks every call; these only decide what to show. */

export var ROLES = ['owner', 'admin', 'editor', 'moderator', 'viewer'];
export var INVITE_ROLES = ['admin', 'editor', 'moderator', 'viewer'];

export var ROLE_LABEL = { owner: 'Owner', admin: 'Admin', editor: 'Editor', moderator: 'Moderator', viewer: 'Viewer' };
export var ROLE_BLURB = {
  owner: 'Everything, including billing, payouts and deleting the workspace',
  admin: 'Manages the team, settings and stream keys',
  editor: 'Runs broadcasts, edits streams and content, sees earnings',
  moderator: 'Moderates chat, manages alerts and makes clips',
  viewer: 'Sees the dashboard, read-only',
};

/* Sections in the left rail. `needs` is the permission that shows it. */
export var SECTIONS = [
  { id: 'overview', label: 'Overview', icon: '◎', needs: 'overview.view' },
  { id: 'live', label: 'Live Control', icon: '●', needs: 'live.view' },
  { id: 'plan', label: 'Plan', icon: '▦', needs: 'content.view' },
  { id: 'team', label: 'Team', icon: '👥', needs: 'team.view' },
  { id: 'settings', label: 'Settings', icon: '⚙', needs: 'workspace.view' },
];

var SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/* /dashboard                 -> { view: 'home' }       (redirects to a workspace)
   /dashboard/new             -> { view: 'new' }
   /dashboard/join            -> { view: 'join' }       (token in the #fragment)
   /dashboard/:slug[/section] -> { view: 'workspace', slug, section } */
export function parsePath(pathname) {
  var parts = String(pathname || '').replace(/\/+$/, '').split('/').filter(Boolean);
  if (parts[0] !== 'dashboard') return null;
  if (parts.length === 1) return { view: 'home' };
  if (parts[1] === 'new' && parts.length === 2) return { view: 'new' };
  if (parts[1] === 'join' && parts.length === 2) return { view: 'join' };
  var slug = String(parts[1]).toLowerCase();
  if (!SLUG_RE.test(slug) || parts.length > 3) return { view: 'notfound' };
  var section = parts[2] || 'overview';
  if (!SECTIONS.some(function (s) { return s.id === section; })) return { view: 'notfound' };
  return { view: 'workspace', slug: slug, section: section };
}

export function pathFor(slug, section) {
  return '/dashboard/' + slug + (section && section !== 'overview' ? '/' + section : '');
}

export function navFor(permissions) {
  var p = permissions || [];
  return SECTIONS.filter(function (s) { return p.indexOf(s.needs) !== -1; });
}

export function can(permissions, action) {
  return (permissions || []).indexOf(action) !== -1;
}

/* Which roles may `me` give `member`? Empty means the dropdown is disabled.
   Mirrors lib/workspaces.js roleChangeError on the server. */
export function assignableRoles(myRole, myId, member, permissions) {
  if (!member || member.role === 'owner' || member.user_id === myId) return [];
  if (!can(permissions, 'members.manage')) return [];
  var admins = can(permissions, 'members.manage_admins');
  if (member.role === 'admin' && !admins) return [];
  return INVITE_ROLES.filter(function (r) { return r !== 'admin' || admins; });
}

export function canRemove(myId, member, permissions) {
  if (!member || member.role === 'owner') return false;
  if (member.user_id === myId) return true;
  if (!can(permissions, 'members.manage')) return false;
  return member.role !== 'admin' || can(permissions, 'members.manage_admins');
}

export function invitableRoles(permissions) {
  if (!can(permissions, 'members.invite')) return [];
  return INVITE_ROLES.filter(function (r) { return r !== 'admin' || can(permissions, 'members.manage_admins'); });
}

/* Invite links carry the token after '#', so it never reaches a server log. */
export function inviteTokenFrom(hash) {
  var m = /(?:^#|&)token=([A-Za-z0-9_-]{20,200})(?:&|$)/.exec(String(hash || ''));
  return m ? m[1] : null;
}

var ERRORS = {
  unauthorized: 'Sign in to continue.',
  forbidden: 'Your role in this workspace can’t do that.',
  workspace_not_found: 'That workspace doesn’t exist, or you’re not a member.',
  workspace_unavailable: 'Workspaces are unavailable right now. Try again shortly.',
  name_required: 'Give it a name.',
  invalid_slug: 'Use 3–40 lowercase letters, numbers or dashes, starting and ending with a letter or number.',
  slug_taken: 'That address is taken.',
  too_many_workspaces: 'You own the maximum of 10 workspaces.',
  invalid_email: 'Enter a valid email address.',
  invalid_role: 'Pick a role.',
  already_a_member: 'That person is already on the team.',
  already_invited: 'That email already has an open invite. Resend it instead.',
  too_many_invites: 'Too many open invites. Revoke some first.',
  only_owner_manages_admins: 'Only the owner can add, change or remove admins.',
  cannot_change_owner: 'The owner’s role can’t be changed.',
  cannot_change_own_role: 'You can’t change your own role.',
  cannot_remove_owner: 'The owner can’t be removed.',
  owner_must_transfer_first: 'Hand ownership to an admin before leaving.',
  new_owner_must_be_admin: 'Make them an admin first, then transfer ownership.',
  cannot_delete_personal: 'Your personal workspace can’t be deleted.',
  cannot_transfer_personal: 'Your personal workspace can’t be handed over.',
  invite_not_found: 'This invite link is no longer valid. Ask for a new one.',
  invite_expired: 'This invite has expired. Ask for a new one.',
  email_mismatch: 'This invite was sent to a different email address. Sign in with that account.',
  invalid_color: 'Colors must be hex, like #b8902f.',
  invalid_avatar_url: 'The image address must start with https://',
  too_many_requests: 'Too many tries. Wait a little and try again.',
  title_required: 'Give it a title.',
  invalid_kind: 'Pick a type.',
  invalid_stage: 'Pick a stage.',
  invalid_date: 'Pick a date within five years.',
  invalid_link: 'Links must start with https://',
  invalid_checklist: 'A checklist holds up to 20 steps.',
  assignee_not_member: 'You can only assign people on this team.',
  item_not_found: 'That item was removed. Refresh to see the latest plan.',
  plan_full: 'The plan holds 500 items. Remove published ones to make room.',
  invalid_goals: 'Goals must be positive numbers.',
  invalid_month: 'Pick a month.',
};

export function errorText(err) {
  var code = err && (err.body && err.body.error || err.message);
  return ERRORS[code] || 'Something went wrong. Try again.';
}

export function liveLabel(live) {
  var list = live || [];
  if (!list.length) return { live: false, text: 'Offline' };
  var watching = list.reduce(function (n, l) { return n + (l.watchingNow || 0); }, 0);
  return { live: true, text: 'Live' + (list.length > 1 ? ' ×' + list.length : '') + ' · ' + watching + ' watching' };
}

export var LAST_KEY = 'seewhy.dash.last';

/* ── Live Control cards on a 12-column grid. `span` is columns on desktop;
   phones stack them. Which are hidden is saved per workspace in this browser. */
export var CARDS = [
  { id: 'status', title: 'On air', span: 8 },
  { id: 'actions', title: 'Quick actions', span: 4 },
  { id: 'viewers', title: 'Viewers', span: 8 },
  { id: 'destinations', title: 'Destinations', span: 4 },
  { id: 'activity', title: 'Team activity', span: 12 },
];

export function layoutKey(slug) { return 'seewhy.dash.layout.' + slug; }

export function readLayout(raw) {
  try {
    var v = JSON.parse(raw || '{}');
    var known = CARDS.map(function (c) { return c.id; });
    var hidden = Array.isArray(v.hidden) ? v.hidden.filter(function (id) { return known.indexOf(id) !== -1; }) : [];
    return { hidden: hidden };
  } catch (e) { return { hidden: [] }; }
}

export function toggleCard(layout, id) {
  var hidden = (layout.hidden || []).slice();
  var i = hidden.indexOf(id);
  if (i === -1) hidden.push(id); else hidden.splice(i, 1);
  return { hidden: hidden };
}

export function visibleCards(layout) {
  var hidden = (layout && layout.hidden) || [];
  return CARDS.filter(function (c) { return hidden.indexOf(c.id) === -1; });
}

export function fmtDuration(sec) {
  var s = Math.max(0, Math.floor(sec || 0));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  var mm = (h && m < 10 ? '0' : '') + m, ss = (r < 10 ? '0' : '') + r;
  return (h ? h + ':' : '') + mm + ':' + ss;
}

export var DEST_STATE = {
  starting: { label: 'Connecting', tone: 'wait' },
  live: { label: 'Sending', tone: 'good' },
  reconnecting: { label: 'Reconnecting', tone: 'warn' },
  stopped: { label: 'Stopped', tone: 'off' },
};

/* One line per activity entry, e.g. "Sam changed Alex from Viewer to Editor". */
export function activityText(e) {
  var who = (e && (e.display_name || e.username)) || 'Someone';
  var o = (e && e.old_value) || {}, n = (e && e.new_value) || {};
  var role = function (r) { return ROLE_LABEL[r] || r || ''; };
  switch (e && e.action) {
    case 'workspace.created': return who + ' created the workspace';
    case 'workspace.settings_updated': return who + ' updated ' + Object.keys(n).map(function (k) { return k === 'brand_colors' ? 'the brand color' : k === 'avatar_url' ? 'the picture' : 'the ' + k; }).join(', ');
    case 'workspace.deleted': return who + ' deleted the workspace';
    case 'member.joined': return who + ' joined as ' + role(n.role);
    case 'member.left': return who + ' left the team';
    case 'member.removed': return who + ' removed a ' + role(o.role).toLowerCase() + ' from the team';
    case 'member.role_changed': return who + ' changed a member from ' + role(o.role) + ' to ' + role(n.role);
    case 'invite.created': return who + ' invited ' + (n.email || 'someone') + ' as ' + role(n.role);
    case 'invite.resent': return who + ' sent a new invite link';
    case 'invite.revoked': return who + ' revoked an invite' + (o.email ? ' for ' + o.email : '');
    case 'ownership.transferred': return who + ' handed over ownership';
    case 'live.cohost_joined': return who + ' joined the live room as co-host';
    case 'live.producer_joined': return who + ' joined the live room as producer (off camera)';
    case 'live.moderator_joined': return who + ' joined the live room as moderator';
    case 'chat.message_deleted': return who + ' deleted a chat message';
    case 'chat.paused': return who + ' paused the chat';
    case 'chat.resumed': return who + ' opened the chat again';
    case 'link.pinned': return who + ' pinned a link';
    case 'link.removed': return who + ' removed a pinned link';
    case 'shop.spotlight': return who + ' showed a product in the live room';
    case 'shop.offer': return who + ' started a live-only offer';
    case 'shop.offer-ended': return who + ' ended the live-only offer';
    case 'room.sent': return who + ' sent everyone to another live room';
    case 'chat.user_banned': return who + ' banned ' + (n.username || 'someone') + ' from chat';
    case 'chat.user_unbanned': return who + ' lifted the ban on ' + (n.username || 'someone');
    case 'destination.stopped': return who + ' stopped streaming to ' + (o.label || 'a destination');
    case 'workspace.goals_updated': return who + ' updated the monthly goals';
    case 'content.item_created': return who + ' added “' + (n.title || 'an item') + '” to the plan';
    case 'content.item_moved': return who + ' moved “' + (n.title || 'an item') + '” to ' + (STAGE_LABEL[n.stage] || n.stage || 'a new stage');
    case 'content.item_deleted': return who + ' removed “' + (o.title || 'an item') + '” from the plan';
    case 'destination.retried': return who + ' restarted ' + (n.label || 'a destination');
    default: return who + ' · ' + String((e && e.action) || '').replace(/[._]/g, ' ');
  }
}

/* ── Content plan ─────────────────────────────────────────────────────────
   Mirrors server/lib/contentPlan.js. Dates are ms; "today" is the viewer's
   own calendar day. */
export var STAGES = ['idea', 'script', 'shoot', 'edit', 'review', 'approved', 'published'];
export var STAGE_LABEL = { idea: 'Idea', script: 'Script', shoot: 'Shoot', edit: 'Edit', review: 'In review', approved: 'Approved', published: 'Published' };
export var KINDS = ['stream', 'video', 'short', 'post', 'clip'];
export var KIND_LABEL = { stream: 'Live stream', video: 'Video', short: 'Short', post: 'Post', clip: 'Clip' };
export var KIND_ICON = { stream: '●', video: '▶', short: '▮', post: '✎', clip: '✂' };

var DAY_MS = 86400000;

export function startOfDay(ms) {
  var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime();
}

/* 'YYYY-MM-DD' (from <input type=date>) -> local noon, so a time zone shift
   never moves it to another day. '' -> null. */
export function dateToMs(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0, 0).getTime();
}

export function msToDate(ms) {
  if (ms == null) return '';
  var d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function stageStep(stage, dir) {
  var i = STAGES.indexOf(stage) + dir;
  return i >= 0 && i < STAGES.length ? STAGES[i] : null;
}

export function isOverdue(item, now) {
  return !!(item && item.due_at != null && item.stage !== 'published' && item.due_at < startOfDay(now));
}

/* What needs doing now: overdue, due today, due in the next 7 days, waiting
   for review, and (when myId is given) open work assigned to me. */
export function planToday(items, now, myId) {
  var today = startOfDay(now), tomorrow = today + DAY_MS, week = today + 8 * DAY_MS;
  var open = (items || []).filter(function (i) { return i.stage !== 'published'; });
  var byDue = function (a, b) { return (a.due_at == null ? 9e15 : a.due_at) - (b.due_at == null ? 9e15 : b.due_at); };
  return {
    overdue: open.filter(function (i) { return i.due_at != null && i.due_at < today; }).sort(byDue),
    today: open.filter(function (i) { return i.due_at != null && i.due_at >= today && i.due_at < tomorrow; }).sort(byDue),
    week: open.filter(function (i) { return i.due_at != null && i.due_at >= tomorrow && i.due_at < week; }).sort(byDue),
    review: open.filter(function (i) { return i.stage === 'review'; }).sort(byDue),
    mine: myId ? open.filter(function (i) { return i.assignee_id === myId; }).sort(byDue) : [],
  };
}

/* A month as weeks of 7 days, Monday first. Each day: { ms, inMonth, items }. */
export function monthGrid(year, month, items) {
  var first = new Date(year, month, 1);
  var lead = (first.getDay() + 6) % 7;
  var start = new Date(year, month, 1 - lead).getTime();
  var byDay = {};
  (items || []).forEach(function (i) {
    if (i.due_at == null) return;
    var k = msToDate(i.due_at);
    (byDay[k] = byDay[k] || []).push(i);
  });
  var weeks = [];
  for (var w = 0; w < 6; w++) {
    var row = [];
    for (var d = 0; d < 7; d++) {
      var day = new Date(start); day.setDate(day.getDate() + w * 7 + d);
      var ms = day.getTime();
      row.push({ ms: ms, inMonth: day.getMonth() === month, items: byDay[msToDate(ms)] || [] });
    }
    if (w >= 4 && !row.some(function (x) { return x.inMonth; })) break;
    weeks.push(row);
  }
  return weeks;
}

export function checklistText(list) {
  if (!list || !list.length) return '';
  return list.filter(function (c) { return c.done; }).length + '/' + list.length;
}

/* ── Monthly goals ── mirrors server/lib/workspaceGoals.js */
export var GOAL_METRICS = ['broadcasts', 'hoursStreamed', 'viewers', 'follows', 'watchHours', 'earningsCents'];
export var GOAL_LABEL = { broadcasts: 'Streams', hoursStreamed: 'Hours streamed', viewers: 'Viewers', follows: 'New follows', watchHours: 'Watch hours', earningsCents: 'Earnings (net)' };

export function fmtGoal(metric, v) {
  var n = Number(v) || 0;
  if (metric === 'earningsCents') return '$' + (n / 100).toLocaleString(undefined, { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 });
  if (metric === 'hoursStreamed' || metric === 'watchHours') return (Math.round(n * 10) / 10).toLocaleString();
  return Math.round(n).toLocaleString();
}

/* value against target, given how far through the month we are (0..1).
   A little slack (5% of the month) so day one isn't "behind". */
export function goalStatus(value, target, elapsed) {
  var v = Number(value) || 0, t = Number(target) || 0;
  if (t <= 0) return null;
  var frac = v / t;
  var pct = Math.min(100, Math.round(frac * 100));
  if (frac >= 1) return { pct: 100, state: 'done', text: 'Reached' };
  if (elapsed >= 1) return { pct: pct, state: 'missed', text: 'Missed' };
  if (frac + 0.05 >= (Number(elapsed) || 0)) return { pct: pct, state: 'on_track', text: 'On track' };
  var left = t - v;
  return { pct: pct, state: 'behind', text: 'Behind pace' , left: left };
}

/* Goal inputs: earnings in dollars on screen, cents on the wire. */
export function goalsFromForm(form) {
  var out = {};
  GOAL_METRICS.forEach(function (k) {
    if (!(k in form)) return;
    var raw = String(form[k] == null ? '' : form[k]).trim();
    if (!raw) { out[k] = null; return; }
    var n = Number(raw);
    out[k] = k === 'earningsCents' ? Math.round(n * 100) : n;
  });
  return out;
}
