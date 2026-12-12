// Shapes /api/broadcast-stats responses for the Stream Analytics broadcast
// report. Pure functions (no React, no aliases) so the server tests import them.

export function hours(sec) {
  var h = (Number(sec) || 0) / 3600;
  if (h === 0) return '0';
  if (h < 10) return h.toFixed(1);
  return Math.round(h).toLocaleString('en-US');
}

export function duration(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return h + 'h ' + (m < 10 ? '0' : '') + m + 'm';
  if (m) return m + 'm ' + (s < 10 ? '0' : '') + s + 's';
  return s + 's';
}

export function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }

export function dateLabel(ms) {
  var d = new Date(ms);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// Health: share of minutes with a healthy video score. null = not measured
// (RTMP, or audio only). Status always comes with a word, not color alone.
export function health(pct) {
  if (pct === null || pct === undefined) return { label: 'Not measured', level: 'none' };
  if (pct >= 90) return { label: 'Good · ' + pct + '%', level: 'good' };
  if (pct >= 70) return { label: 'Fair · ' + pct + '%', level: 'warning' };
  return { label: 'Poor · ' + pct + '%', level: 'critical' };
}

// Headline numbers for one broadcast, in display order.
export function headline(b) {
  if (!b) return [];
  return [
    { key: 'peak', label: 'Peak viewers', value: num(b.peakViewers) },
    { key: 'unique', label: 'Unique viewers', value: num(b.uniqueViewers) },
    { key: 'hours', label: 'Watch hours', value: hours(b.watchSeconds) },
    { key: 'avg', label: 'Avg. watch time', value: duration(b.avgWatchSec) },
    { key: 'chat', label: 'Chat messages', value: num(b.chatMessages), sub: num(b.chatters) + ' chatters' },
    { key: 'follows', label: 'New followers', value: num(b.follows) },
  ];
}

// Viewers per minute → chart rows. Long shows are averaged into at most
// maxPoints buckets so the line stays readable.
export function viewerSeries(samples, maxPoints) {
  samples = samples || [];
  maxPoints = maxPoints || 120;
  if (samples.length <= maxPoints) return samples.map(function (s) { return { minute: s.minute, viewers: s.viewers || 0, chat: s.chat || 0 }; });
  var size = Math.ceil(samples.length / maxPoints), out = [];
  for (var i = 0; i < samples.length; i += size) {
    var chunk = samples.slice(i, i + size);
    out.push({
      minute: chunk[0].minute,
      viewers: Math.round(chunk.reduce(function (a, s) { return a + (s.viewers || 0); }, 0) / chunk.length),
      chat: chunk.reduce(function (a, s) { return a + (s.chat || 0); }, 0),
    });
  }
  return out;
}

export function minuteLabel(m) {
  m = Number(m) || 0;
  return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}

// History list: filter by text and by days back.
export function filterBroadcasts(list, query, days, now) {
  var q = String(query || '').trim().toLowerCase();
  var since = days ? (now || Date.now()) - days * 86400000 : 0;
  return (list || []).filter(function (b) {
    if (b.startedAt < since) return false;
    if (!q) return true;
    return String(b.title || 'Untitled broadcast').toLowerCase().indexOf(q) !== -1;
  });
}

// Totals across the visible history (the row above the list).
export function totals(list) {
  return (list || []).reduce(function (t, b) {
    t.broadcasts++;
    t.watchSeconds += b.watchSeconds || 0;
    t.peak = Math.max(t.peak, b.peakViewers || 0);
    t.chat += b.chatMessages || 0;
    t.follows += b.follows || 0;
    return t;
  }, { broadcasts: 0, watchSeconds: 0, peak: 0, chat: 0, follows: 0 });
}

var SOURCE_NAMES = { direct: 'Direct link', embed: 'Embedded player', 'twitter.com': 'X / Twitter', 'x.com': 'X / Twitter', 't.co': 'X / Twitter',
  'youtube.com': 'YouTube', 'facebook.com': 'Facebook', 'instagram.com': 'Instagram', 'ig': 'Instagram', 'reddit.com': 'Reddit',
  'google.com': 'Google search', 'tiktok.com': 'TikTok', 'discord.com': 'Discord', other: 'Other', unknown: 'Unknown' };

export function sourceName(s) { return SOURCE_NAMES[s] || s; }

export function shares(rows) {
  var total = (rows || []).reduce(function (a, r) { return a + (r.visits || 0); }, 0);
  return (rows || []).map(function (r) { return { name: r.name, visits: r.visits, pct: total ? Math.round(100 * r.visits / total) : 0 }; });
}

export function toCsv(list) {
  var head = ['Date', 'Title', 'Duration (min)', 'Peak viewers', 'Unique viewers', 'Watch hours', 'Avg watch (min)', 'Chat messages', 'Chatters', 'Reactions', 'New followers', 'Video health %'];
  var esc = function (v) { var s = String(v === null || v === undefined ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var rows = (list || []).map(function (b) {
    return [new Date(b.startedAt).toISOString(), b.title || '', Math.round((b.durationSec || 0) / 60), b.peakViewers, b.uniqueViewers,
      ((b.watchSeconds || 0) / 3600).toFixed(2), ((b.avgWatchSec || 0) / 60).toFixed(1), b.chatMessages, b.chatters, b.reactions, b.follows,
      b.healthPct === null || b.healthPct === undefined ? '' : b.healthPct].map(esc).join(',');
  });
  return [head.join(',')].concat(rows).join('\n');
}
