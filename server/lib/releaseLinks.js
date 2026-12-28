'use strict';
// 🎵 Release links: one page per song or release, between an ad (or a post)
// and the streaming services. Each tap through to Spotify, Apple Music and
// the rest is counted, by where the visitor came from (utm_source /
// utm_campaign on the page link), so the creator sees taps per ad and, with
// the ad spend they type in, what each tap cost them.
//
// Only links to real music services are allowed (checked by host), so a
// page can't be used to send people to a look-alike login page. Counts are
// totals per day; no visitor is stored. An optional Meta Pixel id lets the
// page tell the creator's ads which taps happened.

var crypto = require('crypto');

var SERVICES = [
  { id: 'spotify', label: 'Spotify', hosts: ['open.spotify.com', 'spotify.link'] },
  { id: 'apple', label: 'Apple Music', hosts: ['music.apple.com'] },
  { id: 'youtube_music', label: 'YouTube Music', hosts: ['music.youtube.com'] },
  { id: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'] },
  { id: 'soundcloud', label: 'SoundCloud', hosts: ['soundcloud.com', 'on.soundcloud.com', 'm.soundcloud.com'] },
  { id: 'tidal', label: 'TIDAL', hosts: ['tidal.com', 'listen.tidal.com'] },
  { id: 'amazon', label: 'Amazon Music', hosts: ['music.amazon.com', 'music.amazon.co.uk', 'music.amazon.ca', 'music.amazon.de', 'music.amazon.fr', 'music.amazon.com.au'] },
  { id: 'deezer', label: 'Deezer', hosts: ['www.deezer.com', 'deezer.com', 'link.deezer.com'] },
  { id: 'bandcamp', label: 'Bandcamp', suffix: '.bandcamp.com', hosts: ['bandcamp.com'] },
  { id: 'audiomack', label: 'Audiomack', hosts: ['audiomack.com'] },
  { id: 'seewhy', label: 'Watch on SeeWhy LIVE', hosts: ['seewhylive.online', 'www.seewhylive.online'] },
];
var BY_ID = {}; SERVICES.forEach(function(s) { BY_ID[s.id] = s; });
var MAX_PAGES = 50;
var DEDUPE_MS = 30 * 60 * 1000;
var BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|preview|embedly|whatsapp|telegram|discord|twitterbot|linkedin|headless/i;

function text(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function tag(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

// A service link: https, the service's own host, no name:password@. Returns the URL or null.
function serviceUrl(serviceId, raw) {
  var s = BY_ID[serviceId];
  if (!s) return null;
  var v = String(raw || '').trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  if (v.length > 400 || /[\s\u0000-\u001f]/.test(v)) return null;
  var u; try { u = new URL(v); } catch (e) { return null; }
  if (u.username || u.password || u.port) return null;
  var h = u.hostname.toLowerCase();
  var ok = s.hosts.indexOf(h) >= 0 || (s.suffix && h.length > s.suffix.length && h.slice(-s.suffix.length) === s.suffix && /^[a-z0-9-]+$/.test(h.slice(0, -s.suffix.length)));
  if (!ok) return null;
  u.protocol = 'https:';
  return u.toString();
}

function coverUrl(raw) {
  var v = String(raw || '').trim();
  if (!v) return '';
  if (v.length > 500 || !/^https:\/\//i.test(v) || /[\s"'<>\u0000-\u001f]/.test(v)) return null;
  try { var u = new URL(v); if (u.username || u.password) return null; return u.toString(); } catch (e) { return null; }
}

// Cost per tap, in cents, and the plain verdict against the 15-30¢ guide.
function costPerTap(spendCents, taps) {
  if (!spendCents || !taps) return null;
  var c = spendCents / taps;
  return { cents: Math.round(c * 10) / 10, verdict: c <= 30 ? 'good' : c <= 60 ? 'watch' : 'pause' };
}

function ensureSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS release_pages (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, creator_id TEXT NOT NULL, title TEXT NOT NULL, artist TEXT,' +
    '  cover_url TEXT, links_json TEXT NOT NULL, pixel_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_release_pages_creator ON release_pages(creator_id);' +
    'CREATE TABLE IF NOT EXISTS release_stats (page_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, service TEXT NOT NULL, source TEXT NOT NULL, campaign TEXT NOT NULL,' +
    '  n INTEGER NOT NULL, PRIMARY KEY (page_id, day, kind, service, source, campaign));' +
    'CREATE TABLE IF NOT EXISTS release_spend (page_id TEXT NOT NULL, campaign TEXT NOT NULL, cents INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (page_id, campaign));'
  );
}

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var seen = new Map();          // hash(ip, page, kind, service) → time; memory only
  var salt = crypto.randomBytes(16).toString('hex');
  ensureSchema(db);

  function row2page(r) {
    if (!r) return null;
    var links = {}; try { links = JSON.parse(r.links_json) || {}; } catch (e) {}
    return { id: r.id, slug: r.slug, creatorId: r.creator_id, title: r.title, artist: r.artist || '', cover: r.cover_url || '', links: links, pixelId: r.pixel_id || '', createdAt: r.created_at, updatedAt: r.updated_at };
  }
  function bySlug(slug) { return row2page(db.prepare('SELECT * FROM release_pages WHERE slug = ?').get(String(slug || '').toLowerCase())); }
  function byId(id) { return row2page(db.prepare('SELECT * FROM release_pages WHERE id = ?').get(String(id || ''))); }
  function mine(creatorId) { return db.prepare('SELECT * FROM release_pages WHERE creator_id = ? ORDER BY created_at DESC').all(String(creatorId)).map(row2page); }

  // body: { title, artist, cover, links: { spotify: url, ... }, pixelId, slug }
  function clean(body) {
    body = body || {};
    var title = text(body.title, 80);
    if (!title) return { error: 'Give it a title (the song or release name)' };
    var links = {}, bad = [];
    var src = body.links && typeof body.links === 'object' ? body.links : {};
    Object.keys(src).forEach(function(k) {
      if (!BY_ID[k] || !String(src[k] || '').trim()) return;
      var u = serviceUrl(k, src[k]);
      if (u) links[k] = u; else bad.push(BY_ID[k].label);
    });
    if (bad.length) return { error: 'These links aren\u2019t ' + bad.join(', ') + ' links. Paste the share link from the app.', field: 'links' };
    if (!Object.keys(links).length) return { error: 'Add at least one streaming link (Spotify, Apple Music…)', field: 'links' };
    var cover = coverUrl(body.cover);
    if (cover === null) return { error: 'The cover picture must be an https:// image link', field: 'cover' };
    var pixel = String(body.pixelId || '').trim();
    if (pixel && !/^\d{10,20}$/.test(pixel)) return { error: 'A Meta Pixel ID is the long number in Events Manager (digits only)', field: 'pixelId' };
    return { title: title, artist: text(body.artist, 60), cover: cover, links: links, pixelId: pixel };
  }

  function slugFor(want, title) {
    var s = String(want || '').toLowerCase().trim();
    if (s) {
      if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(s)) return { error: 'Link name: 3-40 letters, numbers or dashes', field: 'slug' };
      return { slug: s };
    }
    var base = tag(title).replace(/[._]/g, '-').slice(0, 30) || 'release';
    return { slug: base + '-' + crypto.randomBytes(2).toString('hex') };
  }

  function createPage(creatorId, body) {
    if (mine(creatorId).length >= MAX_PAGES) return { ok: false, error: 'Up to ' + MAX_PAGES + ' release links: delete an old one first' };
    var c = clean(body); if (c.error) return { ok: false, error: c.error, field: c.field };
    var sl = slugFor(body && body.slug, c.title); if (sl.error) return { ok: false, error: sl.error, field: sl.field };
    if (bySlug(sl.slug)) return { ok: false, error: 'That link name is taken', field: 'slug' };
    var id = crypto.randomBytes(8).toString('hex'), t = now();
    db.prepare('INSERT INTO release_pages (id, slug, creator_id, title, artist, cover_url, links_json, pixel_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, sl.slug, String(creatorId), c.title, c.artist, c.cover, JSON.stringify(c.links), c.pixelId || null, t, t);
    return { ok: true, page: byId(id) };
  }
  function updatePage(creatorId, id, body) {
    var p = byId(id);
    if (!p || p.creatorId !== String(creatorId)) return { ok: false, error: 'Not found', status: 404 };
    var c = clean(Object.assign({ title: p.title, artist: p.artist, cover: p.cover, links: p.links, pixelId: p.pixelId }, body || {}));
    if (c.error) return { ok: false, error: c.error, field: c.field };
    db.prepare('UPDATE release_pages SET title = ?, artist = ?, cover_url = ?, links_json = ?, pixel_id = ?, updated_at = ? WHERE id = ?')
      .run(c.title, c.artist, c.cover, JSON.stringify(c.links), c.pixelId || null, now(), p.id);
    return { ok: true, page: byId(p.id) };
  }
  function deletePage(creatorId, id) {
    var p = byId(id);
    if (!p || p.creatorId !== String(creatorId)) return false;
    db.prepare('DELETE FROM release_pages WHERE id = ?').run(p.id);
    db.prepare('DELETE FROM release_stats WHERE page_id = ?').run(p.id);
    db.prepare('DELETE FROM release_spend WHERE page_id = ?').run(p.id);
    return true;
  }

  // Count a view or a tap. who: { ip, ua }. Bots and repeats (30 min) aren't counted.
  function count(page, kind, service, who, src) {
    who = who || {};
    if (BOT_RE.test(String(who.ua || ''))) return false;
    var key = crypto.createHash('sha256').update(salt + '|' + (who.ip || '') + '|' + page.id + '|' + kind + '|' + service).digest('hex').slice(0, 24);
    var t = now(), last = seen.get(key);
    if (last && t - last < DEDUPE_MS) return false;
    seen.set(key, t);
    if (seen.size > 50000) { var cut = t - DEDUPE_MS; seen.forEach(function(v, k) { if (v < cut) seen.delete(k); }); }
    var day = new Date(t).toISOString().slice(0, 10);
    db.prepare('INSERT INTO release_stats (page_id, day, kind, service, source, campaign, n) VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT(page_id, day, kind, service, source, campaign) DO UPDATE SET n = n + 1')
      .run(page.id, day, kind, service || '', tag(src && src.source) || 'direct', tag(src && src.campaign) || '');
    return true;
  }

  // Where a tap goes: the service link, tagged so the service's own stats can show us too.
  function destination(page, service, src) {
    var raw = page.links[service];
    if (!raw) return null;
    var u = new URL(raw);
    {
      if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'seewhylive');
      if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'release-link');
      var c = tag(src && src.campaign);
      if (c && !u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', c);
    }
    return u.toString();
  }

  function setSpend(creatorId, id, campaign, dollars) {
    var p = byId(id);
    if (!p || p.creatorId !== String(creatorId)) return { ok: false, error: 'Not found', status: 404 };
    var c = tag(campaign);
    var cents = Math.round(Number(dollars) * 100);
    if (!Number.isFinite(cents) || cents < 0 || cents > 100000000) return { ok: false, error: 'Type the amount spent, like 12.50' };
    if (!cents) db.prepare('DELETE FROM release_spend WHERE page_id = ? AND campaign = ?').run(p.id, c);
    else db.prepare('INSERT INTO release_spend (page_id, campaign, cents, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(page_id, campaign) DO UPDATE SET cents = excluded.cents, updated_at = excluded.updated_at').run(p.id, c, cents, now());
    return { ok: true };
  }

  // Totals for the creator: by service, by source+campaign (with spend → cost per tap), by day.
  function stats(page, days) {
    days = Math.max(1, Math.min(365, Number(days) || 30));
    var since = new Date(now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    var rows = db.prepare('SELECT day, kind, service, source, campaign, n FROM release_stats WHERE page_id = ? AND day >= ?').all(page.id, since);
    var spend = {}; db.prepare('SELECT campaign, cents FROM release_spend WHERE page_id = ?').all(page.id).forEach(function(s) { spend[s.campaign] = s.cents; });
    var views = 0, taps = 0, svc = {}, camp = {}, day = {};
    rows.forEach(function(r) {
      var ck = r.source + '|' + r.campaign;
      if (!camp[ck]) camp[ck] = { source: r.source, campaign: r.campaign, views: 0, taps: 0 };
      if (!day[r.day]) day[r.day] = { day: r.day, views: 0, taps: 0 };
      if (r.kind === 'view') { views += r.n; camp[ck].views += r.n; day[r.day].views += r.n; }
      else { taps += r.n; camp[ck].taps += r.n; day[r.day].taps += r.n; svc[r.service] = (svc[r.service] || 0) + r.n; }
    });
    // Spend is per campaign name (any source); cost per tap over all of that campaign's taps.
    var campTaps = {};
    Object.keys(camp).forEach(function(k) { var c = camp[k]; campTaps[c.campaign] = (campTaps[c.campaign] || 0) + c.taps; });
    var campaigns = Object.keys(camp).map(function(k) { var c = camp[k]; c.tapRate = c.views ? Math.round(c.taps / c.views * 1000) / 10 : null; return c; })
      .sort(function(a, b) { return b.taps - a.taps || b.views - a.views; });
    var spendList = Object.keys(spend).map(function(c) { return { campaign: c, dollars: spend[c] / 100, taps: campTaps[c] || 0, costPerTap: costPerTap(spend[c], campTaps[c] || 0) }; });
    return {
      days: days, views: views, taps: taps, tapRate: views ? Math.round(taps / views * 1000) / 10 : null,
      services: Object.keys(svc).map(function(k) { return { service: k, label: BY_ID[k] ? BY_ID[k].label : k, taps: svc[k] }; }).sort(function(a, b) { return b.taps - a.taps; }),
      campaigns: campaigns, spend: spendList,
      byDay: Object.keys(day).sort().map(function(d) { return day[d]; }),
    };
  }

  return { bySlug: bySlug, byId: byId, mine: mine, createPage: createPage, updatePage: updatePage, deletePage: deletePage, count: count, destination: destination, setSpend: setSpend, stats: stats };
}

module.exports = { create: create, SERVICES: SERVICES, serviceUrl: serviceUrl, costPerTap: costPerTap, tag: tag, BOT_RE: BOT_RE };
