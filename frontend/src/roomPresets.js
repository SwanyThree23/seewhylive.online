// Room settings presets: one tap sets the room up for a kind of show.
// Each preset lists only the settings it cares about.
export var PRESETS = [
  { id: 'hangout', icon: '🛋', name: 'Open hangout', hint: 'Anyone can hop on camera and chat freely.',
    set: { stageLocked: false, privateMode: false, slowMode: 0, chatPaused: false, followersOnly: false } },
  { id: 'talk', icon: '🎙', name: 'Talk show', hint: 'Guests ask to come on; chat slowed a little.',
    set: { stageLocked: true, privateMode: false, slowMode: 5, chatPaused: false } },
  { id: 'big', icon: '🏟', name: 'Big audience', hint: 'Stage by invite, slower chat, fans only.',
    set: { stageLocked: true, privateMode: false, slowMode: 10, chatPaused: false, followersOnly: true } },
  { id: 'private', icon: '🔒', name: 'Private meeting', hint: 'Invite link only; everyone inside can join on camera.',
    set: { stageLocked: false, privateMode: true, slowMode: 0, chatPaused: false, followersOnly: false } }
];

// The settings a preset would change, given the room as it is now.
export function presetChanges(preset, current) {
  var out = [];
  Object.keys(preset.set).forEach(function (k) {
    if ((current[k] || 0) !== (preset.set[k] || 0)) out.push({ key: k, value: preset.set[k] });
  });
  return out;
}

// Which preset the room matches right now (or null for a custom mix).
export function activePreset(current) {
  for (var i = 0; i < PRESETS.length; i++) if (!presetChanges(PRESETS[i], current).length) return PRESETS[i].id;
  return null;
}

export var SLOW_STEPS = [0, 3, 5, 10, 30, 60];
