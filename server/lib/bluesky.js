'use strict';

// Bluesky (AT Protocol) for creators: link an account with an app password,
// post a short note with a link card back to SeeWhy, and optionally post one
// automatically when a live starts.
//
// - App passwords only (xxxx-xxxx-xxxx-xxxx): Bluesky's own way to let another
//   app post for you, revocable in Bluesky at any time. The account password
//   is refused, so a leak here can never take over someone's account.
// - The app password is stored AES-256-GCM encrypted (vault.encrypt, keyed by
//   VAULT_SECRET) in the local SQLite store and only decrypted right before a
//   request to Bluesky. It is never returned to a browser or logged.
// - Posts link only to this site (the "link back" card), so a linked account
//   can't be used to spray arbitrary links.

var SERVICE = 'https://bsky.social';
var MAX_GRAPHEMES = 300;          // Bluesky's post limit
var APP_PASSWORD_RE = /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i;

function ensureTable(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS bluesky_links (' +
    '  user_id TEXT PRIMARY KEY,' +
    '  handle TEXT NOT NULL,' +
    '  did TEXT NOT NULL,' +
    '  app_password_enc TEXT NOT NULL,' +
    '  auto_post INTEGER NOT NULL DEFAULT 0,' +
    '  broken INTEGER NOT NULL DEFAULT 0,' +
    '  last_post_at INTEGER,' +
    '  created_at INTEGER NOT NULL' +
    ')'
  );
}

// "@Name.bsky.social" -> "name.bsky.social"; also accepts the account email.
function cleanIdentifier(v) {
  var s = String(v == null ? '' : v).trim().replace(/^@/, '').toLowerCase();
  if (s.length < 3 || s.length > 253) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return s;                 // email
  if (/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(s)) return s; // handle
  return null;
}

function cleanAppPassword(v) {
  var s = String(v == null ? '' : v).trim();
  return APP_PASSWORD_RE.test(s) ? s.toLowerCase() : null;
}

function graphemes(s) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s), function(x) { return x.segment; });
  }
  return Array.from(s);
}

// The post body: the text, cut to fit with the link on its own line, the
// link marked as a link (facet, in UTF-8 byte offsets) and shown as a card.
function buildPost(opts) {
  var text = String((opts && opts.text) || '').replace(/\s+$/g, '').replace(/^\s+/g, '');
  var url = opts && opts.url ? String(opts.url) : '';
  var tail = url ? '\n' + url : '';
  var room = MAX_GRAPHEMES - graphemes(tail).length;
  var g = graphemes(text);
  if (g.length > room) text = g.slice(0, Math.max(0, room - 1)).join('').replace(/\s+$/, '') + '…';
  var full = text + tail;
  var record = { $type: 'app.bsky.feed.post', text: full, createdAt: (opts && opts.now) || new Date().toISOString() };
  if (url) {
    var start = Buffer.byteLength(text + '\n', 'utf8');
    record.facets = [{
      index: { byteStart: start, byteEnd: start + Buffer.byteLength(url, 'utf8') },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
    }];
    record.embed = {
      $type: 'app.bsky.embed.external',
      external: {
        uri: url,
        title: String((opts && opts.title) || 'SeeWhy LIVE').slice(0, 120),
        description: String((opts && opts.description) || 'Watch on SeeWhy LIVE').slice(0, 200),
      },
    };
  }
  return record;
}

// Only links to this site may go in a post.
function allowedUrl(url, appUrl) {
  try {
    var u = new URL(String(url));
    var base = new URL(appUrl);
    if (u.protocol !== 'https:' && base.protocol === 'https:') return false;
    var root = base.hostname.replace(/^www\./, '');
    return u.hostname === base.hostname || u.hostname === root || u.hostname.endsWith('.' + root);
  } catch (e) { return false; }
}

function BlueskyError(message, status) {
  var e = new Error(message);
  e.status = status;
  e.isBluesky = true;
  return e;
}

async function xrpc(fetchImpl, method, nsid, body, token) {
  var headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  var r;
  try {
    r = await fetchImpl(SERVICE + '/xrpc/' + nsid, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw BlueskyError('Could not reach Bluesky. Try again in a moment.', 502);
  }
  var data = await r.json().catch(function() { return {}; });
  if (!r.ok) {
    if (r.status === 401 || (data && data.error === 'AuthenticationRequired')) {
      throw BlueskyError('Bluesky did not accept that handle and app password.', 401);
    }
    if (r.status === 429) throw BlueskyError('Bluesky is rate-limiting posts. Try again in a few minutes.', 429);
    throw BlueskyError('Bluesky refused the request.', 502);
  }
  return data;
}

function session(fetchImpl, identifier, appPassword) {
  return xrpc(fetchImpl, 'POST', 'com.atproto.server.createSession', { identifier: identifier, password: appPassword });
}

function create(deps) {
  var db = deps.db, vault = deps.vault, fetchImpl = deps.fetch || fetch;
  var appUrl = deps.appUrl || 'https://seewhylive.online';
  var now = deps.now || Date.now;
  ensureTable(db);

  function row(userId) {
    return db.prepare('SELECT handle, did, app_password_enc, auto_post, broken, last_post_at FROM bluesky_links WHERE user_id = ?').get(String(userId));
  }

  function status(userId) {
    var r = row(userId);
    if (!r) return { linked: false };
    return { linked: true, handle: r.handle, autoPost: !!r.auto_post, needsRelink: !!r.broken };
  }

  async function link(userId, identifier, appPassword) {
    var id = cleanIdentifier(identifier);
    if (!id) throw BlueskyError('Enter your Bluesky handle, like name.bsky.social.', 400);
    var pw = cleanAppPassword(appPassword);
    if (!pw) throw BlueskyError('Use a Bluesky app password (four groups of four, like xxxx-xxxx-xxxx-xxxx), not your account password.', 400);
    var s = await session(fetchImpl, id, pw);
    if (!s || !s.did || !s.handle) throw BlueskyError('Bluesky refused the request.', 502);
    var enc;
    try { enc = vault.encrypt(pw); } catch (e) {
      throw BlueskyError('Bluesky linking isn\u2019t switched on for this server yet (it needs VAULT_SECRET).', 503);
    }
    var prev = row(userId);
    db.prepare(
      'INSERT INTO bluesky_links (user_id, handle, did, app_password_enc, auto_post, broken, created_at) VALUES (?, ?, ?, ?, ?, 0, ?) ' +
      'ON CONFLICT(user_id) DO UPDATE SET handle = excluded.handle, did = excluded.did, app_password_enc = excluded.app_password_enc, broken = 0'
    ).run(String(userId), s.handle, s.did, enc, prev ? prev.auto_post : 0, now());
    return status(userId);
  }

  function unlink(userId) {
    db.prepare('DELETE FROM bluesky_links WHERE user_id = ?').run(String(userId));
    return { linked: false };
  }

  function setAutoPost(userId, on) {
    var r = db.prepare('UPDATE bluesky_links SET auto_post = ? WHERE user_id = ?').run(on ? 1 : 0, String(userId));
    if (!r.changes) throw BlueskyError('Link a Bluesky account first.', 404);
    return status(userId);
  }

  async function post(userId, opts) {
    var r = row(userId);
    if (!r) throw BlueskyError('Link a Bluesky account first.', 404);
    if (opts.url && !allowedUrl(opts.url, appUrl)) throw BlueskyError('Posts can only link to your SeeWhy pages.', 400);
    if (!String(opts.text || '').trim() && !opts.url) throw BlueskyError('Write something to post.', 400);
    var pw;
    try { pw = vault.decrypt(r.app_password_enc); } catch (e) {
      db.prepare('UPDATE bluesky_links SET broken = 1 WHERE user_id = ?').run(String(userId));
      throw BlueskyError('Link your Bluesky account again.', 409);
    }
    var s;
    try { s = await session(fetchImpl, r.did, pw); } catch (e) {
      if (e.status === 401) db.prepare('UPDATE bluesky_links SET broken = 1 WHERE user_id = ?').run(String(userId));
      throw e;
    }
    var record = buildPost({ text: opts.text, url: opts.url, title: opts.title, description: opts.description });
    var out = await xrpc(fetchImpl, 'POST', 'com.atproto.repo.createRecord',
      { repo: s.did, collection: 'app.bsky.feed.post', record: record }, s.accessJwt);
    db.prepare('UPDATE bluesky_links SET last_post_at = ?, broken = 0 WHERE user_id = ?').run(now(), String(userId));
    var rkey = String(out && out.uri || '').split('/').pop();
    return { posted: true, url: rkey ? 'https://bsky.app/profile/' + s.handle + '/post/' + rkey : null };
  }

  // Called when a live starts. Quiet: never throws, never blocks going live.
  async function onLiveStart(userId, info) {
    try {
      var r = userId && row(userId);
      if (!r || !r.auto_post || r.broken) return null;
      if (r.last_post_at && now() - r.last_post_at < 10 * 60 * 1000) return null;   // one per 10 min
      var title = String((info && info.title) || '').trim();
      return await post(userId, {
        text: title ? '🔴 Live now: ' + title : '🔴 I\u2019m live now. Come hang out.',
        url: info && info.url,
        title: title || 'Live now on SeeWhy LIVE',
        description: 'Watch live on SeeWhy LIVE',
      });
    } catch (e) {
      if (deps.logger) deps.logger.warn('[bluesky] auto-post skipped: ' + (e.isBluesky ? e.message : 'error'));
      return null;
    }
  }

  return { status: status, link: link, unlink: unlink, setAutoPost: setAutoPost, post: post, onLiveStart: onLiveStart };
}

module.exports = { create: create, buildPost: buildPost, cleanIdentifier: cleanIdentifier, cleanAppPassword: cleanAppPassword, allowedUrl: allowedUrl, MAX_GRAPHEMES: MAX_GRAPHEMES };
