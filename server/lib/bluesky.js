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
var APPVIEW = 'https://public.api.bsky.app';  // public, no sign-in: post counts
var MAX_IMAGE_BYTES = 976 * 1000;              // Bluesky's image blob limit
var MAX_PENDING = 20;                          // scheduled posts waiting, per user
var MAX_AHEAD_MS = 30 * 86400000;              // schedule up to 30 days ahead
var STATS_TTL_MS = 10 * 60 * 1000;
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
  // Every post made from here: for reach (Bluesky counts + clicks back).
  db.exec(
    'CREATE TABLE IF NOT EXISTS bluesky_posts (' +
    '  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, uri TEXT NOT NULL, web_url TEXT, text TEXT, link TEXT,' +
    '  has_image INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL, posted_at INTEGER NOT NULL, clicks INTEGER NOT NULL DEFAULT 0,' +
    '  likes INTEGER, reposts INTEGER, replies INTEGER, quotes INTEGER, stats_at INTEGER);' +
    'CREATE INDEX IF NOT EXISTS idx_bluesky_posts_user ON bluesky_posts(user_id, posted_at);' +
    'CREATE TABLE IF NOT EXISTS bluesky_scheduled (' +
    '  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, text TEXT, link TEXT, title TEXT, alt TEXT, image_file TEXT,' +
    '  run_at INTEGER NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, post_id TEXT, error TEXT, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_bluesky_sched_due ON bluesky_scheduled(status, run_at);'
  );
}

// JPEG only (the page converts every picture to JPEG first). Drops EXIF and
// other metadata segments (APP1..APP15, comments) so a phone photo's location
// never goes out. Returns the cleaned bytes, or null if it isn't a JPEG.
function cleanJpeg(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  var out = [buf.slice(0, 2)];
  var i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xFF) return null;
    var m = buf[i + 1];
    if (m === 0xDA) { out.push(buf.slice(i)); return Buffer.concat(out); }   // start of scan: the rest is image data
    if (m === 0xD8 || (m >= 0xD0 && m <= 0xD7) || m === 0x01) { out.push(buf.slice(i, i + 2)); i += 2; continue; }
    var len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    var drop = (m >= 0xE1 && m <= 0xEF) || m === 0xFE;
    if (!drop) out.push(buf.slice(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

// "data:image/jpeg;base64,..." or bare base64 → cleaned JPEG bytes.
function imageFrom(v) {
  if (!v) return null;
  var b64 = String(v).replace(/^data:image\/jpeg;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw BlueskyError('That picture couldn\u2019t be read. Try another.', 400);
  var buf = Buffer.from(b64, 'base64');
  if (buf.length > MAX_IMAGE_BYTES) throw BlueskyError('That picture is too big for Bluesky (1 MB max).', 400);
  var clean = cleanJpeg(buf);
  if (!clean) throw BlueskyError('Pictures must be JPEG.', 400);
  return clean;
}

function shortId() { return require('crypto').randomBytes(6).toString('base64url'); }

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
  // The link shows as written; it goes through the counted link (same site).
  var href = (opts && opts.href) || url;
  if (url) {
    var start = Buffer.byteLength(text + '\n', 'utf8');
    record.facets = [{
      index: { byteStart: start, byteEnd: start + Buffer.byteLength(url, 'utf8') },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: href }],
    }];
  }
  if (opts && opts.imageBlob) {
    record.embed = { $type: 'app.bsky.embed.images', images: [{ alt: String(opts.alt || '').slice(0, 1000), image: opts.imageBlob }] };
  } else if (url) {
    record.embed = {
      $type: 'app.bsky.embed.external',
      external: {
        uri: href,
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

async function uploadBlob(fetchImpl, bytes, token) {
  var r;
  try {
    r = await fetchImpl(SERVICE + '/xrpc/com.atproto.repo.uploadBlob', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ' + token }, body: bytes });
  } catch (e) { throw BlueskyError('Could not reach Bluesky. Try again in a moment.', 502); }
  var data = await r.json().catch(function() { return {}; });
  if (!r.ok || !data.blob) throw BlueskyError(r.status === 413 ? 'That picture is too big for Bluesky.' : 'Bluesky refused the picture.', 502);
  return data.blob;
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
    var image = opts.imageBytes || (opts.image ? imageFrom(opts.image) : null);
    var blob = image ? await uploadBlob(fetchImpl, image, s.accessJwt) : null;
    var pid = shortId();
    var href = opts.url ? appUrl + '/api/go/' + pid : '';
    var record = buildPost({ text: opts.text, url: opts.url, href: href, title: opts.title, description: opts.description, imageBlob: blob, alt: opts.alt });
    var out = await xrpc(fetchImpl, 'POST', 'com.atproto.repo.createRecord',
      { repo: s.did, collection: 'app.bsky.feed.post', record: record }, s.accessJwt);
    db.prepare('UPDATE bluesky_links SET last_post_at = ?, broken = 0 WHERE user_id = ?').run(now(), String(userId));
    var rkey = String(out && out.uri || '').split('/').pop();
    var web = rkey ? 'https://bsky.app/profile/' + s.handle + '/post/' + rkey : null;
    db.prepare('INSERT INTO bluesky_posts (id, user_id, uri, web_url, text, link, has_image, source, posted_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(pid, String(userId), String(out && out.uri || ''), web, record.text.slice(0, 300), opts.url || null, image ? 1 : 0,
        ['manual', 'scheduled', 'golive', 'clip'].indexOf(opts.source) >= 0 ? opts.source : 'manual', now());
    return { posted: true, url: web, id: pid };
  }

  // /api/go/<id>: where a post's link goes. Counts the click (not bots).
  function click(id, userAgent) {
    if (!/^[A-Za-z0-9_-]{8}$/.test(String(id || ''))) return null;
    var r = db.prepare('SELECT link FROM bluesky_posts WHERE id = ?').get(String(id));
    if (!r || !r.link || !allowedUrl(r.link, appUrl)) return null;
    if (!/bot|crawl|spider|preview|fetch|embed|curl|wget|python|http/i.test(String(userAgent || ''))) {
      db.prepare('UPDATE bluesky_posts SET clicks = clicks + 1 WHERE id = ?').run(String(id));
    }
    return r.link;
  }

  // Recent posts with reach: Bluesky's own counts (public, refreshed at most
  // every 10 minutes) and clicks back to this site.
  async function posts(userId) {
    var rows = db.prepare('SELECT * FROM bluesky_posts WHERE user_id = ? ORDER BY posted_at DESC LIMIT 25').all(String(userId));
    var stale = rows.filter(function(r) { return r.uri && (!r.stats_at || now() - r.stats_at > STATS_TTL_MS); });
    if (stale.length) {
      try {
        var q = stale.map(function(r) { return 'uris=' + encodeURIComponent(r.uri); }).join('&');
        var res = await fetchImpl(APPVIEW + '/xrpc/app.bsky.feed.getPosts?' + q);
        var data = res.ok ? await res.json() : { posts: [] };
        var upd = db.prepare('UPDATE bluesky_posts SET likes = ?, reposts = ?, replies = ?, quotes = ?, stats_at = ? WHERE id = ?');
        var byUri = {};
        (data.posts || []).forEach(function(p) { byUri[p.uri] = p; });
        stale.forEach(function(r) {
          var p = byUri[r.uri];
          if (!p) return;
          r.likes = p.likeCount || 0; r.reposts = p.repostCount || 0; r.replies = p.replyCount || 0; r.quotes = p.quoteCount || 0; r.stats_at = now();
          upd.run(r.likes, r.reposts, r.replies, r.quotes, r.stats_at, r.id);
        });
      } catch (e) { if (deps.logger) deps.logger.warn('[bluesky] post stats: ' + e.message); }
    }
    return rows.map(function(r) {
      return { id: r.id, url: r.web_url, text: r.text, link: r.link, hasImage: !!r.has_image, source: r.source, postedAt: r.posted_at,
        clicks: r.clicks, likes: r.likes, reposts: r.reposts, replies: r.replies, quotes: r.quotes,
        reach: r.likes == null ? null : (r.likes + r.reposts + r.replies + r.quotes + r.clicks) };
    });
  }

  // ── Scheduled posts ──────────────────────────────────────────────────────
  var imgDir = require('path').join(deps.dataDir || require('path').join(__dirname, '..', 'data'), 'bluesky-images');
  function schedView(r) {
    return { id: r.id, text: r.text, link: r.link, hasImage: !!r.image_file, runAt: r.run_at, status: r.status, error: r.error || null };
  }
  function schedule(userId, opts) {
    if (!row(userId)) throw BlueskyError('Link a Bluesky account first.', 404);
    var at = Number(opts.runAt);
    if (!Number.isFinite(at) || at < now() + 60000) throw BlueskyError('Pick a time at least a minute from now.', 400);
    if (at > now() + MAX_AHEAD_MS) throw BlueskyError('You can schedule up to 30 days ahead.', 400);
    if (opts.url && !allowedUrl(opts.url, appUrl)) throw BlueskyError('Posts can only link to your SeeWhy pages.', 400);
    if (!String(opts.text || '').trim() && !opts.url && !opts.image) throw BlueskyError('Write something to post.', 400);
    var n = db.prepare("SELECT COUNT(*) AS n FROM bluesky_scheduled WHERE user_id = ? AND status = 'pending'").get(String(userId)).n;
    if (n >= MAX_PENDING) throw BlueskyError('You have ' + MAX_PENDING + ' posts waiting. Cancel one or wait for it to go out.', 429);
    var id = shortId();
    var file = null;
    if (opts.image) {
      var img = imageFrom(opts.image);
      require('fs').mkdirSync(imgDir, { recursive: true });
      file = id + '.jpg';
      require('fs').writeFileSync(require('path').join(imgDir, file), img);
    }
    db.prepare('INSERT INTO bluesky_scheduled (id, user_id, text, link, title, alt, image_file, run_at, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, String(userId), String(opts.text || '').slice(0, 2000), opts.url || null, opts.title || null, opts.alt ? String(opts.alt).slice(0, 1000) : null, file, Math.floor(at), 'pending', now());
    return schedView(db.prepare('SELECT * FROM bluesky_scheduled WHERE id = ?').get(id));
  }
  function scheduled(userId) {
    return db.prepare("SELECT * FROM bluesky_scheduled WHERE user_id = ? AND (status = 'pending' OR created_at > ?) ORDER BY run_at ASC LIMIT 50")
      .all(String(userId), now() - 7 * 86400000).map(schedView);
  }
  function dropImage(file) {
    if (file) { try { require('fs').unlinkSync(require('path').join(imgDir, file)); } catch (e) { /* gone */ } }
  }
  function cancel(userId, id) {
    var r = db.prepare("SELECT * FROM bluesky_scheduled WHERE id = ? AND user_id = ? AND status = 'pending'").get(String(id), String(userId));
    if (!r) throw BlueskyError('That post isn\u2019t waiting any more.', 404);
    db.prepare("UPDATE bluesky_scheduled SET status = 'cancelled' WHERE id = ?").run(r.id);
    dropImage(r.image_file);
    return { cancelled: true };
  }
  // Called every 30 s. Posts what's due; a busy or unreachable Bluesky gets
  // two more tries five minutes apart, anything else fails with the reason.
  var running = false;
  async function runDue() {
    if (running) return 0;
    running = true;
    var done = 0;
    try {
      var due = db.prepare("SELECT * FROM bluesky_scheduled WHERE status = 'pending' AND run_at <= ? ORDER BY run_at ASC LIMIT 5").all(now());
      for (var i = 0; i < due.length; i++) {
        var r = due[i];
        db.prepare("UPDATE bluesky_scheduled SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND status = 'pending'").run(r.id);
        try {
          var bytes = r.image_file ? require('fs').readFileSync(require('path').join(imgDir, r.image_file)) : null;
          var out = await post(r.user_id, { text: r.text, url: r.link || '', title: r.title || '', alt: r.alt || '', imageBytes: bytes, source: 'scheduled' });
          db.prepare("UPDATE bluesky_scheduled SET status = 'posted', post_id = ?, error = NULL WHERE id = ?").run(out.id, r.id);
          dropImage(r.image_file);
          done++;
          if (deps.onScheduledPosted) deps.onScheduledPosted(r.user_id, out);
        } catch (e) {
          var retry = (e.status === 429 || e.status === 502) && r.attempts + 1 < 3;
          var msg = e.isBluesky ? e.message : 'Something went wrong.';
          if (retry) db.prepare("UPDATE bluesky_scheduled SET status = 'pending', run_at = ?, error = ? WHERE id = ?").run(now() + 5 * 60000, msg, r.id);
          else { db.prepare("UPDATE bluesky_scheduled SET status = 'failed', error = ? WHERE id = ?").run(msg, r.id); dropImage(r.image_file); }
          if (deps.logger) deps.logger.warn('[bluesky] scheduled post ' + (retry ? 'will retry' : 'failed') + ': ' + msg);
        }
      }
    } finally { running = false; }
    return done;
  }

  // Account deleted: the link, every post record, every waiting post and its picture.
  function purgeUser(userId) {
    db.prepare('SELECT image_file FROM bluesky_scheduled WHERE user_id = ?').all(String(userId)).forEach(function(r) { dropImage(r.image_file); });
    db.prepare('DELETE FROM bluesky_scheduled WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM bluesky_posts WHERE user_id = ?').run(String(userId));
    unlink(userId);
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
        source: 'golive',
      });
    } catch (e) {
      if (deps.logger) deps.logger.warn('[bluesky] auto-post skipped: ' + (e.isBluesky ? e.message : 'error'));
      return null;
    }
  }

  return { status: status, link: link, unlink: unlink, setAutoPost: setAutoPost, post: post, onLiveStart: onLiveStart,
    click: click, posts: posts, schedule: schedule, scheduled: scheduled, cancel: cancel, runDue: runDue, purgeUser: purgeUser };
}

module.exports = { create: create, buildPost: buildPost, cleanJpeg: cleanJpeg, imageFrom: imageFrom, MAX_IMAGE_BYTES: MAX_IMAGE_BYTES, MAX_PENDING: MAX_PENDING, cleanIdentifier: cleanIdentifier, cleanAppPassword: cleanAppPassword, allowedUrl: allowedUrl, MAX_GRAPHEMES: MAX_GRAPHEMES };
