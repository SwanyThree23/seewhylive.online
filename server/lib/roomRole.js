'use strict';
// What role someone gets in a room when they join it.
//
// The account role in a login token says what someone is on their account,
// not in THIS room. Only the site's operators carry room powers everywhere: a
// platform admin, or the owner of the main workspace. Everyone else who is
// signed in claims a role for this visit:
//   host    checked against the room's owner by the caller (join-room)
//   guest   the stage queue still applies
//   viewer
//   cohost  only if this room's host made them co-host (room.cohostIds), or
//           they are an editor or above in the room's workspace (teamCohost)
// A co-stream guest token (routes/guestAuth.js, role 'guest') joins as guest.

var ROOM_POWER_ACCOUNT_ROLES = ['owner', 'host', 'cohost'];

// opts: { accountRole, signedIn, operator, claimed, userId, room, teamCohost }
function decide(opts) {
  var acct = opts.accountRole || 'viewer';
  var claimed = String(opts.claimed || '').toLowerCase();
  if (opts.operator) return acct;
  if (acct === 'guest') return 'guest';
  if (opts.signedIn && acct !== 'viewer') {
    if (claimed === 'host' || claimed === 'guest' || claimed === 'viewer') return claimed;
    if (claimed === 'cohost' && (opts.teamCohost || (opts.room && opts.room.cohostIds && opts.room.cohostIds.has(opts.userId)))) return 'cohost';
  }
  return ROOM_POWER_ACCOUNT_ROLES.indexOf(acct) >= 0 ? 'viewer' : acct;
}

module.exports = { decide: decide };
