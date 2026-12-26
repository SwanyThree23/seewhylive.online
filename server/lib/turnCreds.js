'use strict';
// TURN credentials for coturn's shared-secret REST API (use-auth-secret +
// static-auth-secret): username "<expiry unix>:<id>", password
// base64(HMAC-SHA1(secret, username)). coturn only accepts SHA1 here.
//
// TURN matters on networks that block UDP and high TCP ports (offices,
// schools, some hotels): the browser then reaches the media server through
// turns:…:443. Most viewers never need it, and nothing changes when TURN
// isn't configured.

var crypto = require('crypto');

var DEFAULT_TTL_SEC = 12 * 3600; // coturn re-checks the expiry on every refresh: cover a long show

function urlsFrom(env) {
  return [env.TURN_URL, env.TURNS_URL]
    .map(function(u) { return String(u || '').trim(); })
    .filter(function(u) { return /^turns?:[^\s]+$/i.test(u); });
}

// Fixed credentials (hosted TURN services such as Metered): TURN_USERNAME +
// TURN_CREDENTIAL. Used only when there's no shared secret; the secret is
// better (each guest gets an expiring login).
function staticCredentials(env, urls, nowMs) {
  var user = String(env.TURN_USERNAME || '').trim();
  var pass = String(env.TURN_CREDENTIAL || '').trim();
  if (!user || !pass || !urls.length) return null;
  // expiresAt only paces the browser's cache; these don't expire.
  return { iceServers: [{ urls: urls, username: user, credential: pass }], expiresAt: nowMs + DEFAULT_TTL_SEC * 1000 };
}

// Returns { iceServers:[...] } or null when TURN isn't configured.
function credentials(env, id, opts) {
  var o = opts || {};
  var secret = env && env.TURN_SECRET;
  var urls = urlsFrom(env || {});
  if (!secret) return staticCredentials(env || {}, urls, o.now == null ? Date.now() : o.now);
  if (!urls.length) return null;
  var now = Math.floor((o.now == null ? Date.now() : o.now) / 1000);
  var who = String(id || 'guest').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'guest';
  var username = (now + (o.ttlSec || DEFAULT_TTL_SEC)) + ':' + who;
  var credential = crypto.createHmac('sha1', String(secret)).update(username).digest('base64');
  return { iceServers: [{ urls: urls, username: username, credential: credential }], expiresAt: (now + (o.ttlSec || DEFAULT_TTL_SEC)) * 1000 };
}

module.exports = { credentials: credentials, urlsFrom: urlsFrom, DEFAULT_TTL_SEC: DEFAULT_TTL_SEC };
