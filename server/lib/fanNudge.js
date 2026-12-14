'use strict';
// "Tell my fans": let a creator's followers know they're live.
//
// Going live already does this once. The host can do it again from the
// room ("📣 Tell my fans") at most once every 10 minutes, which also counts
// the automatic go-live alert, so followers never get more than one ping in
// any 10-minute window. The text is always built here from the room title
// and the host's name: the client can't send its own message.

var COOLDOWN_MS = 10 * 60 * 1000;
var MAX_FOLLOWERS = 10000;
var SQL_CHUNK = 999;

function clean(s, max) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function createLimiter(cooldownMs) {
  var ms = cooldownMs || COOLDOWN_MS;
  var last = new Map();
  return {
    // How long until this host may ping again (0 = now).
    waitMs: function(key, now) {
      var at = last.get(key);
      if (!at) return 0;
      var left = at + ms - (now == null ? Date.now() : now);
      return left > 0 ? left : 0;
    },
    mark: function(key, now) {
      last.set(key, now == null ? Date.now() : now);
      if (last.size > 5000) {
        var cutoff = (now == null ? Date.now() : now) - ms;
        last.forEach(function(v, k) { if (v < cutoff) last.delete(k); });
      }
    },
    reset: function() { last.clear(); }
  };
}

// kind: 'start' (just went live) or 'reminder' (host pressed the button).
function buildNudge(opts) {
  var o = opts || {};
  var name = clean(o.hostName, 40);
  var title = clean(o.title, 80);
  var who = name || 'A creator you follow';
  var url = '/?room=' + encodeURIComponent(String(o.roomId || ''));
  var message, pushTitle, body;
  if (o.kind === 'reminder') {
    message = '🔴 ' + who + ' is still live' + (title ? ': ' + title : '') + '. Tap to join.';
    pushTitle = who + ' is live right now';
    body = title ? title + ' — come say hi' : 'Come say hi';
  } else {
    message = '🔴 ' + who + ' just went live' + (title ? ': ' + title : '') + '. Tap to join.';
    pushTitle = (title || who) + ' is LIVE!';
    body = title && name ? name + ' just went live — tap to join' : 'Tap to join the stream now';
  }
  return {
    inApp: { type: 'creator_live', message: message, url: url },
    push: { title: pushTitle, body: body, url: url }
  };
}

function waitText(ms) {
  var mins = Math.ceil(ms / 60000);
  return mins <= 1 ? 'in about a minute' : 'in ' + mins + ' minutes';
}

// Sends the nudge. deps: { pg, db, io, webpush, logger }.
// Returns { followers, online, pushed }.
async function sendToFollowers(deps, hostId, nudge) {
  var out = { followers: 0, online: 0, pushed: 0 };
  if (!hostId || !deps.pg) return out;
  var res = await deps.pg.query(
    'SELECT follower_id FROM follows WHERE following_id = $1 LIMIT ' + MAX_FOLLOWERS, [hostId]);
  var ids = (res.rows || []).map(function(r) { return String(r.follower_id); })
    .filter(function(id) { return id && id !== String(hostId); });
  out.followers = ids.length;
  if (!ids.length) return out;

  var payload = Object.assign({ ts: Date.now() }, nudge.inApp);
  var adapterRooms = deps.io && deps.io.sockets && deps.io.sockets.adapter && deps.io.sockets.adapter.rooms;
  ids.forEach(function(id) {
    var r = adapterRooms && adapterRooms.get('user:' + id);
    if (r && r.size) out.online++;
  });
  if (deps.io) {
    for (var i = 0; i < ids.length; i += 500) {
      deps.io.to(ids.slice(i, i + 500).map(function(id) { return 'user:' + id; })).emit('notification', payload);
    }
  }

  if (!deps.db) return out;
  var subs = [];
  for (var c = 0; c < ids.length; c += SQL_CHUNK) {
    var slice = ids.slice(c, c + SQL_CHUNK);
    var ph = slice.map(function() { return '?'; }).join(',');
    subs = subs.concat(deps.db.prepare(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (' + ph + ')').all(slice));
  }
  subs = subs.filter(function(s) { return s && s.endpoint; });
  if (!subs.length || !deps.webpush) return out;

  var body = JSON.stringify(nudge.push);
  var results = await Promise.allSettled(subs.map(function(s) {
    return deps.webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body)
      .then(function() { return { ok: true }; },
        function(err) { return { ok: false, gone: err && (err.statusCode === 410 || err.statusCode === 404) ? s.endpoint : null }; });
  }));
  var gone = [];
  results.forEach(function(r) {
    if (r.status !== 'fulfilled') return;
    if (r.value.ok) out.pushed++;
    else if (r.value.gone) gone.push(r.value.gone);
  });
  for (var g = 0; g < gone.length; g += SQL_CHUNK) {
    var ch = gone.slice(g, g + SQL_CHUNK);
    try {
      deps.db.prepare('DELETE FROM push_subscriptions WHERE endpoint IN (' + ch.map(function() { return '?'; }).join(',') + ')').run(ch);
    } catch (e) { if (deps.logger) deps.logger.warn('[fan-nudge] prune failed: ' + e.message); }
  }
  return out;
}

module.exports = { COOLDOWN_MS: COOLDOWN_MS, createLimiter: createLimiter, buildNudge: buildNudge, waitText: waitText, sendToFollowers: sendToFollowers, clean: clean };
