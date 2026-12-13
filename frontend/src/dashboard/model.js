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
    case 'live.moderator_joined': return who + ' joined the live room as moderator';
    case 'chat.message_deleted': return who + ' deleted a chat message';
    case 'chat.user_banned': return who + ' banned ' + (n.username || 'someone') + ' from chat';
    case 'chat.user_unbanned': return who + ' lifted the ban on ' + (n.username || 'someone');
    case 'destination.stopped': return who + ' stopped streaming to ' + (o.label || 'a destination');
    case 'destination.retried': return who + ' restarted ' + (n.label || 'a destination');
    default: return who + ' · ' + String((e && e.action) || '').replace(/[._]/g, ' ');
  }
}
