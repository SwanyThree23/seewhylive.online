// Stage roles: what each tier can do, for the room's legend and the co-host
// hand-off sheet. Mirrors the server's checks (host/cohost controls in
// index.js, lib/hostControls.js); the server stays the authority.

export var CREW_CONTROLS = [
  { id: 'invite', label: 'Bring people on stage' },
  { id: 'remove', label: 'Take people off stage' },
  { id: 'mute', label: 'Mute guests' },
  { id: 'backstage', label: 'Send guests backstage' },
  { id: 'approve', label: 'Approve raised hands' },
  { id: 'roles', label: 'Make or remove co-hosts' },
  { id: 'remove-room', label: 'Remove people from the room' },
  { id: 'access', label: 'Lock the stage, followers-only' },
  { id: 'codes', label: 'Make join codes' },
];

var HOST_ONLY = [
  { id: 'live', label: 'Go live and end the show' },
  { id: 'earnings', label: 'Earnings and payouts' },
];

var ON_AIR = [
  { id: 'camera', label: 'Camera and mic on air' },
];

var AUDIENCE = [
  { id: 'chat', label: 'Chat, react and tip' },
  { id: 'hand', label: 'Raise a hand to speak' },
];

export var ROLE_INFO = {
  host:      { label: 'Host', icon: '👑', blurb: 'Runs the show', powers: HOST_ONLY.concat(CREW_CONTROLS, ON_AIR, AUDIENCE) },
  cohost:    { label: 'Co-host', icon: '🛡', blurb: 'Helps run the stage', powers: CREW_CONTROLS.concat(ON_AIR, AUDIENCE) },
  producer:  { label: 'Producer', icon: '🎛', blurb: 'Co-host powers, off camera', powers: CREW_CONTROLS.concat(AUDIENCE) },
  guest:     { label: 'Guest', icon: '🎤', blurb: 'On stage', powers: ON_AIR.concat(AUDIENCE) },
  backstage: { label: 'Backstage', icon: '🚪', blurb: 'Ready, not on air yet', powers: [{ id: 'greenroom', label: 'Camera on for the crew only' }].concat(AUDIENCE) },
  viewer:    { label: 'Listener', icon: '👂', blurb: 'In the audience', powers: AUDIENCE },
};

export var LEGEND_ORDER = ['host', 'cohost', 'producer', 'guest', 'backstage', 'viewer'];

function ids(role) { return ((ROLE_INFO[role] || ROLE_INFO.viewer).powers).map(function(p) { return p.id; }); }
function byId(id) {
  var all = HOST_ONLY.concat(CREW_CONTROLS, ON_AIR, AUDIENCE, ROLE_INFO.backstage.powers);
  for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
}

// What changes when someone goes from one role to another.
// → { gains: [{id,label}], loses: [{id,label}] }
export function roleDiff(fromRole, toRole) {
  var a = ids(fromRole), b = ids(toRole);
  return {
    gains: b.filter(function(x) { return a.indexOf(x) < 0; }).map(byId),
    loses: a.filter(function(x) { return b.indexOf(x) < 0; }).map(byId),
  };
}

// Plain words for an audit entry's from → to.
export function auditPhrase(e) {
  var to = e && e.to;
  if (to === 'cohost') return 'made a co-host';
  if (e && e.from === 'cohost' && to !== 'removed') return 'no longer a co-host';
  if (to === 'stage') return e.from === 'backstage' ? 'put on air' : 'brought on stage';
  if (to === 'backstage') return 'sent backstage';
  if (to === 'audience' || to === 'viewer') return 'moved to the audience';
  if (to === 'removed') return 'removed from the room';
  if (to === 'guest') return 'made a guest';
  return (e && e.from ? e.from + ' → ' : '') + (to || '');
}
