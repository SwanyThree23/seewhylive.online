// The media kit's "Last 30 days" numbers, shared by the page and its PDF.
// Pure (no React, no aliases) so the server tests import it.
import { sourceName, shares, duration } from './broadcastReport.js';

function n(v) { return (Number(v) || 0).toLocaleString('en-US'); }

export function audienceTiles(a) {
  if (!a) return [];
  return [
    { key: 'broadcasts', label: 'Broadcasts', value: n(a.broadcasts), sub: a.hoursStreamed + ' hours live' },
    { key: 'watch', label: 'Watch hours', value: n(a.watchHours), sub: 'time viewers spent watching' },
    { key: 'viewers', label: 'Viewers reached', value: n(a.viewers), sub: 'per broadcast, added up' },
    { key: 'avgwatch', label: 'Avg. watch time', value: duration(a.avgWatchSec), sub: 'per visit' },
    { key: 'peak', label: 'Avg. peak viewers', value: n(a.avgPeak), sub: 'best: ' + n(a.bestPeak) },
    { key: 'chat', label: 'Chat per 100 viewers', value: String(a.chatPer100), sub: n(a.chatMessages) + ' messages' },
    { key: 'follows', label: 'New followers', value: n(a.follows), sub: 'gained while live' },
  ];
}

export function audienceShares(a) {
  if (!a) return { sources: [], devices: [] };
  var dev = { mobile: 'Mobile', desktop: 'Desktop', tablet: 'Tablet', tv: 'TV', unknown: 'Unknown', other: 'Other' };
  return {
    sources: shares(a.sources).map(function (r) { return { name: sourceName(r.name), pct: r.pct }; }),
    devices: shares(a.devices).map(function (r) { return { name: dev[r.name] || r.name, pct: r.pct }; }),
  };
}

// One line for the PDF: "Direct link 47% · Newsletter 22% · …"
export function shareLine(rows) {
  return rows.map(function (r) { return r.name + ' ' + r.pct + '%'; }).join('  ·  ');
}
