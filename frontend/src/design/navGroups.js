import { focusFilter } from '../templates.js';
/* One map of every tool, grouped the way a creator thinks about their work.
   Used by the top section bar (desktop) and the More drawer (phones). */
export var NAV_GROUPS = [
  { id: 'create', icon: '🎙', glyph: 'mic', label: 'Create', blurb: 'Set up and run your show', tabs: [
    { id: 'room', icon: '🎙', glyph: 'mic', label: 'Live room' },
    { id: 'templates', icon: '🧩', glyph: 'layout-template', label: 'Templates' },
    { id: 'autopilot', icon: '🤖', glyph: 'bot', label: 'Autopilot' },
    { id: 'stage', icon: '🎤', glyph: 'mic-vocal', label: 'Stage' },
    { id: 'panel', icon: '🪟', glyph: 'layout-panel-left', label: 'Panel studio' },
    { id: 'desktop-studio', icon: '🖥', glyph: 'monitor', label: 'Desktop studio' },
    { id: 'overlay', icon: '🎬', glyph: 'layers', label: 'Overlays' },
    { id: 'brand', icon: '🎨', glyph: 'palette', label: 'Brand' },
    { id: 'fades', icon: '⚡', glyph: 'zap', label: 'Scenes' },
    { id: 'sfx', icon: '🎚', glyph: 'sliders-vertical', label: 'Sound board' },
    { id: 'music', icon: '🎵', glyph: 'music', label: 'Music studio' },
    { id: 'musicvid', icon: '🎞', glyph: 'film', label: 'Music video' },
    { id: 'videomaker', icon: '🌙', glyph: 'moon', label: 'Video maker' },
    { id: 'remix', icon: '🪄', glyph: 'sparkles', label: 'Remix Studio' },
    { id: 'avatar', icon: '🎭', glyph: 'drama', label: 'Avatar' },
    { id: 'green', icon: '🟢', glyph: 'door-open', label: 'Green room' },
    { id: 'embed', icon: '🧩', glyph: 'code', label: 'Embed' },
  ] },
  { id: 'grow', icon: '🚀', glyph: 'rocket', label: 'Grow', blurb: 'Reach more people', tabs: [
    { id: 'discover', icon: '🔭', glyph: 'compass', label: 'Discover' },
    { id: 'creators', icon: '🔍', glyph: 'search', label: 'Creators' },
    { id: 'schedule', icon: '📅', glyph: 'calendar', label: 'Schedule' },
    { id: 'upcoming', icon: '🗓', glyph: 'calendar-clock', label: 'Upcoming' },
    { id: 'clips', icon: '✂️', glyph: 'scissors', label: 'Clips' },
    { id: 'replay', icon: '▶', glyph: 'play', label: 'Replays' },
    { id: 'vod', icon: '🎬', glyph: 'clapperboard', label: 'Videos' },
    { id: 'upload', icon: '📤', glyph: 'upload', label: 'Upload' },
    { id: 'promote', icon: '📣', glyph: 'megaphone', label: 'Promote' },
    { id: 'releases', icon: '🎵', glyph: 'music', label: 'Release links' },
    { id: 'newsletter', icon: '✉️', glyph: 'mail', label: 'Newsletter' },
    { id: 'fanout', icon: '📡', glyph: 'radio-tower', label: 'Multistream' },
    { id: 'push', icon: '📺', glyph: 'tv', label: 'Push to TV' },
    { id: 'share', icon: '🔗', glyph: 'share-2', label: 'Share' },
    { id: 'watch', icon: '👀', glyph: 'eye', label: 'Watch' },
    { id: 'watchparty', icon: '🍿', glyph: 'popcorn', label: 'Watch party' },
    { id: 'streams', icon: '📶', glyph: 'signal', label: 'Streams' },
    { id: 'collab', icon: '🤝', glyph: 'handshake', label: 'Collabs' },
    { id: 'referral', icon: '🎁', glyph: 'gift', label: 'Referrals' },
    { id: 'showcase', icon: '🏆', glyph: 'trophy', label: 'Showcase' },
    { id: 'portal', icon: '🌐', glyph: 'globe', label: 'Portal' },
  ] },
  { id: 'earn', icon: '💰', glyph: 'wallet', label: 'Earn', blurb: 'You keep 90% of every sale', tabs: [
    { id: 'money', icon: '💰', glyph: 'wallet', label: 'Earnings' },
    { id: 'affiliates', icon: '🤝', glyph: 'link', label: 'Affiliates' },
    { id: 'merch', icon: '👕', glyph: 'shirt', label: 'Merch' },
    { id: 'replaysales', icon: '🎬', glyph: 'clapperboard', label: 'Sell replays' },
    { id: 'analytics', icon: '📈', glyph: 'chart-column', label: 'Stats', roles: ['host', 'cohost'] },
    { id: 'data', icon: '📊', glyph: 'chart-line', label: 'Analytics' },
    { id: 'deepdata', icon: '🔬', glyph: 'database', label: 'Deep data' },
    { id: 'leaderboard', icon: '🏅', glyph: 'medal', label: 'Leaderboard' },
    { id: 'rankings', icon: '🥇', glyph: 'list-ordered', label: 'Rankings' },
    { id: 'tips', icon: '💡', glyph: 'heart-handshake', label: 'Creator tips' },
  ] },
  { id: 'play', icon: '🎲', glyph: 'gamepad', label: 'Play', blurb: 'Games, battles and helpers', tabs: [
    { id: 'classic', icon: '🎲', glyph: 'spade', label: 'Domino Classic' },
    { id: 'trivia', icon: '🎯', glyph: 'circle-help', label: 'Trivia' },
    { id: 'battles', icon: '⚡', glyph: 'swords', label: 'Battles' },
    { id: 'vsbattle', icon: '⚔️', glyph: 'shield', label: 'VS battle' },
    { id: 'pkbattle-arena', icon: '🥊', glyph: 'crosshair', label: 'PK arena' },
    { id: 'bot', icon: '🤖', glyph: 'bot', label: 'SwanyBot' },
    { id: 'aura', icon: '✨', glyph: 'sparkles', label: 'AURA' },
    { id: 'swanai', icon: '🧠', glyph: 'brain', label: 'SwanAI' },
    { id: 'livesync', icon: '🔄', glyph: 'refresh-cw', label: 'Live sync' },
    { id: 'dms', icon: '💬', glyph: 'message-circle', label: 'Messages' },
  ] },
  { id: 'account', icon: '👤', glyph: 'user', label: 'Account', blurb: 'Profile, safety and settings', tabs: [
    { id: 'profile', icon: '👤', glyph: 'user', label: 'Profile' },
    { id: 'team-dash', icon: '👥', glyph: 'users', label: 'Team dashboard' },
    { id: 'settings', icon: '⚙', glyph: 'settings', label: 'Settings' },
    { id: 'billing', icon: '💳', glyph: 'credit-card', label: 'Plans & billing' },
    { id: 'keys', icon: '🔑', glyph: 'key-round', label: 'Stream keys' },
    { id: 'guardian', icon: '🛡', glyph: 'shield-check', label: 'Safety' },
    { id: 'blocks', icon: '🚫', glyph: 'ban', label: 'Blocked' },
    { id: 'a11y', icon: '♿', glyph: 'accessibility', label: 'Accessibility' },
    { id: 'support', icon: '📮', glyph: 'circle-help', label: 'Support' },
    { id: 'n8n', icon: '🔁', glyph: 'workflow', label: 'Automations' },
    { id: 'mcp', icon: '🔌', glyph: 'plug', label: 'Integrations' },
    { id: 'health', icon: '🩺', glyph: 'activity', label: 'Platform health' },
    { id: 'admin-dash', icon: '🔐', glyph: 'layout-dashboard', label: 'Admin', roles: ['admin'] },
    { id: 'growth-admin', icon: '📈', glyph: 'trending-up', label: 'Growth admin', roles: ['admin'] },
    { id: 'forge', icon: '⚙️', glyph: 'wrench', label: 'Server status', roles: ['admin'] },
  ] },
];

export function groupOf(tabId) {
  for (var i = 0; i < NAV_GROUPS.length; i++) {
    for (var j = 0; j < NAV_GROUPS[i].tabs.length; j++) if (NAV_GROUPS[i].tabs[j].id === tabId) return NAV_GROUPS[i];
  }
  return NAV_GROUPS[0];
}

// focus / keepId: Templates' focus mode (templates.js focusFilter), keeping the open tab.
export function visibleTabs(group, role, focus, keepId) {
  var tabs = group.tabs.filter(function (t) { return !t.roles || t.roles.indexOf(role) !== -1; });
  return focus ? focusFilter(tabs, focus, keepId) : tabs;
}
