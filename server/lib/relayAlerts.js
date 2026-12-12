'use strict';
// Crew-only relay alert feed for the Control Room (docs/DESIGN_SPEC_LIVE.md:
// crew-only alerts stay with the crew; recovery is announced once).
//
// rtmp.js runs one FFmpeg per room that sends to every platform, so when it
// restarts, every platform in it restarts. The feed groups those restarts by
// platform for the current trouble ("incident") and, when it clears, turns
// the whole incident into a single recovery line.
//
// Events: fanout-restarted (attempt), fanout-recovered, fanout-failed,
// fanout-started, fanout-stopped. Payloads carry platform ids only, never
// keys or URLs.

var PLATFORM_NAMES = {
  youtube: 'YouTube', twitch: 'Twitch', facebook: 'Facebook', tiktok: 'TikTok',
  kick: 'Kick', rumble: 'Rumble', x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn', custom: 'Custom destination'
};

function platformName(id) { return PLATFORM_NAMES[id] || PLATFORM_NAMES.custom; }

// Only known lowercase ids survive; everything else is "custom".
function platformsOf(destinations) {
  var seen = {};
  (destinations || []).forEach(function(d) {
    var p = String((d && d.platform) || 'custom').toLowerCase();
    seen[PLATFORM_NAMES[p] ? p : 'custom'] = 1;
  });
  return Object.keys(seen);
}

function listNames(ids) {
  var n = ids.map(platformName);
  if (n.length <= 1) return n.join('');
  return n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}

function durationText(ms) {
  var s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  var m = Math.round(s / 60);
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}

function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

// opts: { now(), maxPerRoom, ttlMs }
function create(opts) {
  opts = opts || {};
  var now = opts.now || Date.now;
  var MAX = opts.maxPerRoom || 20;
  var TTL = opts.ttlMs || 6 * 3600000;
  var rooms = new Map(); // roomId → { crew: Set<userId>, incident, items: [] }

  function roomOf(roomId, crew) {
    var r = rooms.get(roomId);
    if (!r) { r = { crew: new Set(), incident: null, items: [] }; rooms.set(roomId, r); }
    (crew || []).forEach(function(u) { if (u) r.crew.add(String(u)); });
    return r;
  }

  function push(r, item) {
    r.items.unshift(item);
    if (r.items.length > MAX) r.items.length = MAX;
  }

  // crew: user ids allowed to see this room's feed (host + co-hosts).
  function record(roomId, event, data, crew) {
    if (!roomId) return;
    var r = roomOf(String(roomId), crew);
    var t = now();
    var platforms = (data && data.platforms) || [];
    var inc = r.incident;
    if (event === 'fanout-restarted') {
      if (!inc) inc = r.incident = { roomId: String(roomId), state: 'recovering', startedAt: t, lastAt: t, restarts: 0, byPlatform: {} };
      inc.state = 'recovering';
      inc.lastAt = t;
      inc.restarts += 1;
      platforms.forEach(function(p) { inc.byPlatform[p] = (inc.byPlatform[p] || 0) + 1; });
      return;
    }
    if (event === 'fanout-failed') {
      if (!inc) inc = r.incident = { roomId: String(roomId), state: 'stopped', startedAt: t, lastAt: t, restarts: 0, byPlatform: {} };
      platforms.forEach(function(p) { if (!inc.byPlatform[p]) inc.byPlatform[p] = 0; });
      inc.state = 'stopped';
      inc.lastAt = t;
      return;
    }
    if (event === 'fanout-recovered' || event === 'fanout-started') {
      // One line for the whole incident, then it's over. A start with no
      // trouble before it says nothing.
      if (!inc) return;
      var ids = Object.keys(inc.byPlatform);
      if (!ids.length) ids = platforms;
      push(r, {
        kind: 'recovered', roomId: String(roomId), at: t, startedAt: inc.startedAt,
        platforms: ids, restarts: inc.restarts,
        text: 'Back on ' + (listNames(ids) || 'your platforms') +
          (inc.restarts ? ' after ' + plural(inc.restarts, 'restart', 'restarts') : '') +
          ' · ' + durationText(t - inc.startedAt)
      });
      r.incident = null;
      return;
    }
    if (event === 'fanout-stopped') {
      // The crew stopped it on purpose: close any incident quietly.
      r.incident = null;
    }
  }

  function incidentView(inc) {
    var groups = Object.keys(inc.byPlatform).map(function(p) {
      return { platform: p, name: platformName(p), restarts: inc.byPlatform[p] };
    }).sort(function(a, b) { return b.restarts - a.restarts || a.name.localeCompare(b.name); });
    var text = inc.state === 'stopped'
      ? 'Stopped sending to ' + (listNames(groups.map(function(g) { return g.platform; })) || 'your platforms') + ". It restarts when your camera is back; if it doesn't, check your stream keys."
      : 'Reconnecting to ' + (listNames(groups.map(function(g) { return g.platform; })) || 'your platforms') + '…';
    return { kind: 'incident', roomId: inc.roomId, state: inc.state, startedAt: inc.startedAt, at: inc.lastAt, restarts: inc.restarts, groups: groups, text: text };
  }

  // The caller's feed across the rooms they crew: open incidents first, then
  // recovery lines, newest first. Old rooms age out.
  function feed(userId, limit) {
    var t = now();
    var open = [];
    var done = [];
    rooms.forEach(function(r, id) {
      var last = r.incident ? r.incident.lastAt : (r.items[0] && r.items[0].at) || 0;
      if (t - last > TTL) { rooms.delete(id); return; }
      if (!r.crew.has(String(userId))) return;
      if (r.incident) open.push(incidentView(r.incident));
      r.items.forEach(function(it) { done.push(it); });
    });
    open.sort(function(a, b) { return b.at - a.at; });
    done.sort(function(a, b) { return b.at - a.at; });
    return { open: open, recent: done.slice(0, limit || 20) };
  }

  return { record: record, feed: feed, _rooms: rooms };
}

module.exports = { create: create, platformsOf: platformsOf, platformName: platformName, listNames: listNames, durationText: durationText, PLATFORM_NAMES: PLATFORM_NAMES };
