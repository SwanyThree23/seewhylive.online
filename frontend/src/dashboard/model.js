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
