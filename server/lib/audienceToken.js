'use strict';
// Signed audience tokens for the embeddable player. The host mints one for a
// room; anyone holding it can watch that room (HLS or WHEP) even when the
// room is private, paid or subscribers-only. Optional: bind it to one site
// (the page that frames /embed must be that origin), and revoke all tokens
// for a room by bumping its "not before".
//
// Format: base64url(JSON{ r, exp, iat, o? }) + '.' + base64url(HMAC-SHA256)

var crypto = require('crypto');

var ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;
var MAX_TTL_S = 30 * 24 * 3600;

function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function unb64u(s) { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }

// Normalise a site to its origin ("https://example.com"), or null.
function normOrigin(o) {
  if (!o) return null;
  try {
    var u = new URL(String(o));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin;
  } catch (e) { return null; }
}

// purpose: 'embed' (default), 'overlay', 'chatin' … Each purpose has its own
// derived key, so a token minted for one is never accepted for another.
function create(secret, purpose) {
  if (!secret) throw new Error('audienceToken: secret required');
  purpose = purpose || 'embed';
  if (!/^[a-z]{2,20}$/.test(purpose)) throw new Error('audienceToken: bad purpose');
  var key = crypto.createHmac('sha256', String(secret)).update('seewhy-' + purpose + '-v1').digest();
  function mac(body) { return b64u(crypto.createHmac('sha256', key).update(body).digest()); }

  function sign(roomId, opts) {
    opts = opts || {};
    if (!ROOM_RE.test(String(roomId))) throw new Error('bad room id');
    var now = Math.floor((opts.now || Date.now()) / 1000);
    var ttl = Math.min(MAX_TTL_S, Math.max(60, parseInt(opts.ttlSeconds, 10) || 24 * 3600));
    var payload = { r: roomId, iat: now, exp: now + ttl };
    if (opts.origin) {
      var o = normOrigin(opts.origin);
      if (!o) throw new Error('bad origin');
      payload.o = o;
    }
    var body = b64u(JSON.stringify(payload));
    return { token: body + '.' + mac(body), payload: payload };
  }

  // → payload, or null. notBefore: tokens issued before this (seconds) are revoked.
  function verify(token, roomId, opts) {
    opts = opts || {};
    if (typeof token !== 'string' || token.length > 600) return null;
    var parts = token.split('.');
    if (parts.length !== 2) return null;
    var want = mac(parts[0]);
    if (want.length !== parts[1].length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(parts[1]))) return null;
    var p;
    try { p = JSON.parse(unb64u(parts[0]).toString('utf8')); } catch (e) { return null; }
    if (!p || p.r !== roomId) return null;
    var now = Math.floor((opts.now || Date.now()) / 1000);
    if (!(p.exp > now)) return null;
    if (opts.notBefore && !(p.iat >= opts.notBefore)) return null;
    return p;
  }

  return { sign: sign, verify: verify };
}

// Cheap shape check (so callers can tell a token from an ingest key).
function looksLikeToken(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{43}$/.test(s); }

module.exports = { create: create, normOrigin: normOrigin, looksLikeToken: looksLikeToken, MAX_TTL_S: MAX_TTL_S };
