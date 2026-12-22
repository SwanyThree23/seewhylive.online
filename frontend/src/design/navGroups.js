/* One map of every tool, grouped the way a creator thinks about their work.
   Used by the top section bar (desktop) and the More drawer (phones). */
export var NAV_GROUPS = [
  { id: 'create', icon: '🎙', glyph: 'mic', label: 'Create', blurb: 'Set up and run your show', tabs: [
    { id: 'room', icon: '🎙', label: 'Live room' },
    { id: 'stage', icon: '🎤', label: 'Stage' },
    { id: 'panel', icon: '🪟', label: 'Panel studio' },
    { id: 'desktop-studio', icon: '🖥', label: 'Desktop studio' },
    { id: 'overlay', icon: '🎬', label: 'Overlays' },
    { id: 'brand', icon: '🎨', label: 'Brand' },
    { id: 'fades', icon: '⚡', label: 'Scenes' },
    { id: 'sfx', icon: '🎚', label: 'Sound board' },
    { id: 'music', icon: '🎵', label: 'Music studio' },
    { id: 'musicvid', icon: '🎞', label: 'Music video' },
    { id: 'avatar', icon: '🎭', label: 'Avatar' },
    { id: 'green', icon: '🟢', label: 'Green room' },
    { id: 'embed', icon: '🧩', label: 'Embed' },
    { id: 'forge', icon: '⚙️', label: 'Forge' },
  ] },
  { id: 'grow', icon: '🚀', glyph: 'rocket', label: 'Grow', blurb: 'Reach more people', tabs: [
    { id: 'discover', icon: '🔭', label: 'Discover' },
    { id: 'creators', icon: '🔍', label: 'Creators' },
    { id: 'schedule', icon: '📅', label: 'Schedule' },
    { id: 'upcoming', icon: '🗓', label: 'Upcoming' },
    { id: 'clips', icon: '✂️', label: 'Clips' },
    { id: 'replay', icon: '▶', label: 'Replays' },
    { id: 'vod', icon: '🎬', label: 'Videos' },
    { id: 'upload', icon: '📤', label: 'Upload' },
    { id: 'promote', icon: '📣', label: 'Promote' },
    { id: 'fanout', icon: '📡', label: 'Multistream' },
    { id: 'push', icon: '📺', label: 'Push to TV' },
    { id: 'share', icon: '🔗', label: 'Share' },
    { id: 'watch', icon: '👀', label: 'Watch' },
    { id: 'watchparty', icon: '🍿', label: 'Watch party' },
    { id: 'streams', icon: '📶', label: 'Streams' },
    { id: 'collab', icon: '🤝', label: 'Collabs' },
    { id: 'referral', icon: '🎁', label: 'Referrals' },
    { id: 'showcase', icon: '🏆', label: 'Showcase' },
    { id: 'portal', icon: '🌐', label: 'Portal' },
  ] },
  { id: 'earn', icon: '💰', glyph: 'wallet', label: 'Earn', blurb: 'You keep 90% of every sale', tabs: [
    { id: 'money', icon: '💰', label: 'Earnings' },
    { id: 'affiliates', icon: '🤝', label: 'Affiliates' },
    { id: 'merch', icon: '👕', label: 'Merch' },
    { id: 'analytics', icon: '📈', label: 'Stats', roles: ['host', 'cohost'] },
    { id: 'data', icon: '📊', label: 'Analytics' },
    { id: 'deepdata', icon: '🔬', label: 'Deep data' },
    { id: 'leaderboard', icon: '🏅', label: 'Leaderboard' },
    { id: 'rankings', icon: '🥇', label: 'Rankings' },
    { id: 'tips', icon: '💡', label: 'Creator tips' },
  ] },
  { id: 'play', icon: '🎲', glyph: 'gamepad', label: 'Play', blurb: 'Games, battles and helpers', tabs: [
    { id: 'classic', icon: '🎲', label: 'Domino Classic' },
    { id: 'trivia', icon: '🎯', label: 'Trivia' },
    { id: 'battles', icon: '⚡', label: 'Battles' },
    { id: 'vsbattle', icon: '⚔️', label: 'VS battle' },
    { id: 'pkbattle-arena', icon: '🥊', label: 'PK arena' },
    { id: 'bot', icon: '🤖', label: 'SwanyBot' },
    { id: 'aura', icon: '✨', label: 'AURA' },
    { id: 'swanai', icon: '🧠', label: 'SwanAI' },
    { id: 'livesync', icon: '🔄', label: 'Live sync' },
    { id: 'dms', icon: '💬', label: 'Messages' },
  ] },
  { id: 'account', icon: '👤', glyph: 'user', label: 'Account', blurb: 'Profile, safety and settings', tabs: [
    { id: 'profile', icon: '👤', label: 'Profile' },
    { id: 'team-dash', icon: '👥', label: 'Team dashboard' },
    { id: 'settings', icon: '⚙', label: 'Settings' },
    { id: 'billing', icon: '💳', label: 'Plans & billing' },
    { id: 'keys', icon: '🔑', label: 'Stream keys' },
    { id: 'guardian', icon: '🛡', label: 'Safety' },
    { id: 'blocks', icon: '🚫', label: 'Blocked' },
    { id: 'a11y', icon: '♿', label: 'Accessibility' },
    { id: 'n8n', icon: '🔁', label: 'Automations' },
    { id: 'mcp', icon: '🔌', label: 'Integrations' },
    { id: 'health', icon: '🩺', label: 'Platform health' },
    { id: 'admin-dash', icon: '🔐', label: 'Admin', roles: ['admin'] },
    { id: 'growth-admin', icon: '📈', label: 'Growth admin', roles: ['admin'] },
  ] },
];

export function groupOf(tabId) {
  for (var i = 0; i < NAV_GROUPS.length; i++) {
    for (var j = 0; j < NAV_GROUPS[i].tabs.length; j++) if (NAV_GROUPS[i].tabs[j].id === tabId) return NAV_GROUPS[i];
  }
  return NAV_GROUPS[0];
}

export function visibleTabs(group, role) {
  return group.tabs.filter(function (t) { return !t.roles || t.roles.indexOf(role) !== -1; });
}
