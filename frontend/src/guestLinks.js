// "Copy all guest links": one paste-ready block with every link a guest
// might need for this show. Used by the control room's share sheet and the
// green room, so both copy the same thing.

export function cohostLink(roomId, token) {
  return 'https://seewhylive.online/join/' + roomId + '?role=cohost&token=' + token;
}

// opts: { title, roomUrl, inviteUrl, cohostTokens: [token] }
export function guestLinksText(opts) {
  var o = opts || {};
  var lines = [];
  lines.push(o.title ? 'Links for "' + o.title + '"' : 'Links for the show');
  if (o.inviteUrl) lines.push('Join (invite-only room): ' + o.inviteUrl);
  else if (o.roomUrl) lines.push('Join the room: ' + o.roomUrl);
  (o.cohostTokens || []).forEach(function (t, i, all) {
    lines.push('Co-host link' + (all.length > 1 ? ' ' + (i + 1) : '') + ' (single use, keep private): ' + cohostLink(o.roomId, t));
  });
  return lines.join('\n');
}

export function linkCount(opts) {
  var o = opts || {};
  return ((o.inviteUrl || o.roomUrl) ? 1 : 0) + (o.cohostTokens || []).length;
}

// Active (not revoked) co-host tokens for a room; [] on any failure.
export function fetchCohostTokens(roomId) {
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
  if (!roomId || !tok) return Promise.resolve([]);
  return fetch('/api/invites/streams/' + encodeURIComponent(roomId) + '/links', { headers: { Authorization: 'Bearer ' + tok } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (d) { return Array.isArray(d) ? d.filter(function (l) { return l && l.token && !l.revoked_at; }).map(function (l) { return l.token; }) : []; })
    .catch(function () { return []; });
}
