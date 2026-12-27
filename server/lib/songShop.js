'use strict';
/*
 * Song shop: a host sells a song they made in Remix Studio as an MP3.
 *
 * - Listing needs the song's audio made and the host's confirmation that the
 *   song is theirs to sell (guests' words can be in the lyrics, so they must
 *   have agreed). The server refuses a listing without it and keeps the time.
 * - Anyone can open the song page and hear a 30-second preview. The full file
 *   is never public: it is sent only to a paid Stripe Checkout Session for
 *   this song, at most DOWNLOADS times within DOWNLOAD_DAYS.
 * - Checkout is a Connect destination charge like the tip jar: 90% to the
 *   creator's connected account, a 10% application fee. The creator's
 *   account is looked up here, never taken from the page.
 * - Nothing about the buyer's card or email leaves Stripe.
 */
var crypto = require('crypto');
var fs = require('fs');
var path = require('path');

var CREATOR_SPLIT = 0.90;
var MIN_CENTS = 99;
var MAX_CENTS = 5000;
var DOWNLOADS = 5;
var DOWNLOAD_DAYS = 30;
var PREVIEW_SECONDS = 30;
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function split(cents) {
  var creator = Math.floor(cents * CREATOR_SPLIT);
  return { creatorCents: creator, platformCents: cents - creator };
}

// "1.29" or 129 → cents, or 0 when out of range.
function priceCents(v) {
  var n = typeof v === 'number' ? v : Number(String(v || '').replace(/^\$/, ''));
  if (!Number.isFinite(n)) return 0;
  var c = Math.round(n * 100);
  return c >= MIN_CENTS && c <= MAX_CENTS ? c : 0;
}

// FFmpeg: the first 30 seconds with a 3-second fade out, smaller bitrate.
function ffmpegPreview(src, dst) {
  return new Promise(function(resolve, reject) {
    var p = require('child_process').spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-t', String(PREVIEW_SECONDS),
      '-af', 'afade=t=out:st=' + (PREVIEW_SECONDS - 3) + ':d=3', '-b:a', '96k', dst], { stdio: 'ignore' });
    var t = setTimeout(function() { p.kill('SIGKILL'); }, 60000);
    p.on('error', function(e) { clearTimeout(t); reject(e); });
    p.on('close', function(code) { clearTimeout(t); code === 0 ? resolve() : reject(new Error('ffmpeg exit ' + code)); });
  });
}

/*
 * deps: db (better-sqlite3), remix (lib/showRemix instance), getStripe(),
 * lookupCreator(hostId) → Promise<{ name, acct } | null>, origin, dataDir,
 * makePreview(src, dst) → Promise (default FFmpeg), now, logger
 */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function receiptEmail(o) {
  var t = esc(o.title), by = esc(o.creatorName), price = '$' + (o.cents / 100).toFixed(2);
  var noun = o.kind === 'drama' ? 'episode' : 'song';
  return {
    subject: 'Your ' + noun + ': ' + String(o.title).slice(0, 80),
    html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a140c">' +
      '<h1 style="font-size:22px;margin:0 0 6px">Thanks for buying \u201c' + t + '\u201d</h1>' +
      '<p style="font-size:15px;margin:0 0 18px;color:#4a3f2e">by ' + by + ' \u00b7 ' + price + ' \u00b7 90% goes to the creator</p>' +
      '<p><a href="' + esc(o.url) + '" style="background:#b8902f;color:#1a140c;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Download your MP3</a></p>' +
      '<p style="font-size:13px;color:#6b5d48;line-height:1.5">The link works for ' + o.maxDownloads + ' downloads within ' + o.days + ' days of buying, on any device. Keep this email so you can come back to it, and don\u2019t share the link: anyone with it can use your downloads.</p>' +
      '<p style="font-size:12px;color:#6b5d48;margin-top:24px">You got this receipt because you bought ' + (noun === 'episode' ? 'an episode' : 'a song') + ' on SeeWhy LIVE. Your card statement shows the charge from Stripe.</p></div>',
  };
}

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var logger = deps.logger || { warn: function() {}, info: function() {} };
  var dir = path.join(deps.dataDir || path.join(__dirname, '..', 'data'), 'song-previews');
  var makePreview = deps.makePreview || ffmpegPreview;
  db.exec(
    'CREATE TABLE IF NOT EXISTS song_listings (' +
    '  id TEXT PRIMARY KEY, remix_id TEXT NOT NULL UNIQUE, host_user_id TEXT NOT NULL, title TEXT NOT NULL,' +
    '  price_cents INTEGER NOT NULL, preview_file TEXT, active INTEGER NOT NULL DEFAULT 1,' +
    '  rights_confirmed_at INTEGER NOT NULL, sales INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_song_listings_host ON song_listings(host_user_id);' +
    'CREATE TABLE IF NOT EXISTS song_downloads (' +
    '  session_id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, count INTEGER NOT NULL, first_at INTEGER NOT NULL);'
  );
  // The song's story: a few lines from the creator, shown with the song.
  try { db.exec('ALTER TABLE song_listings ADD COLUMN story TEXT'); } catch (e) { /* already there */ }
  // Mini drama episodes are sold here too: a series name, an episode number,
  // and an episode can be free (the hook). Songs are never free.
  ['kind TEXT', 'series TEXT', 'episode INTEGER'].forEach(function(c) { try { db.exec('ALTER TABLE song_listings ADD COLUMN ' + c); } catch (e) { /* already there */ } });
  function epFields(l) { return { kind: l.kind || 'song', series: l.series || '', episode: l.episode || 0, free: l.price_cents === 0 }; }

  function err(status, message) { var e = new Error(message); e.status = status; return e; }

  function view(l) {
    return Object.assign({ id: l.id, remixId: l.remix_id, title: l.title, priceCents: l.price_cents, active: !!l.active, sales: l.sales, story: l.story || '',
      url: String(deps.origin || '') + '/song.html?id=' + l.id }, epFields(l));
  }

  function byRemix(hostId, remixId) {
    var l = db.prepare('SELECT * FROM song_listings WHERE remix_id = ? AND host_user_id = ?').get(String(remixId), String(hostId));
    return l ? view(l) : null;
  }

  // Put a song up for sale, or change its price/title. Needs the rights confirmation every time.
  async function list(hostId, remixId, o) {
    var opts = o || {};
    if (opts.rights !== true) throw err(400, 'Confirm the song is yours to sell first.');
    var song = deps.remix.songFile(hostId, remixId); // owner + kind + audio checks
    var drama = song.kind === 'drama';
    var free = drama && opts.free === true;
    var cents = free ? 0 : priceCents(opts.price);
    if (!free && !cents) throw err(400, 'Pick a price from $0.99 to $50.');
    var series = drama ? clean(opts.series, 60) : '';
    var episode = drama ? parseInt(opts.episode, 10) : 0;
    if (drama && !series) throw err(400, 'Name the series this episode belongs to.');
    if (drama && !(episode >= 1 && episode <= 99)) throw err(400, 'Pick an episode number from 1 to 99.');
    if (drama) {
      var clash = db.prepare('SELECT 1 FROM song_listings WHERE host_user_id = ? AND series = ? AND episode = ? AND remix_id != ? AND active = 1').get(String(hostId), series, episode, String(remixId));
      if (clash) throw err(409, 'Episode ' + episode + ' of ' + series + ' is already for sale.');
    }
    var title = clean(opts.title, 80) || song.title;
    // Line breaks kept, other control characters dropped, 600 characters max.
    var story = String(opts.story == null ? '' : opts.story).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
    var existing = db.prepare('SELECT * FROM song_listings WHERE remix_id = ?').get(String(remixId));
    if (existing && existing.host_user_id !== String(hostId)) throw err(404, 'Song not found.');
    var id = existing ? existing.id : crypto.randomBytes(9).toString('base64url');
    var file = id + '.mp3';
    if (!existing || !existing.preview_file || !fs.existsSync(path.join(dir, existing.preview_file))) {
      fs.mkdirSync(dir, { recursive: true });
      try { await makePreview(song.file, path.join(dir, file)); }
      catch (e) { logger.warn('[songShop] preview: ' + e.message); throw err(500, 'Could not make the preview. Try again.'); }
    }
    if (existing) {
      db.prepare('UPDATE song_listings SET title = ?, price_cents = ?, active = 1, rights_confirmed_at = ?, preview_file = ?, story = ?, kind = ?, series = ?, episode = ? WHERE id = ?')
        .run(title, cents, now(), file, story || null, song.kind || 'song', series || null, episode || null, id);
    } else {
      db.prepare('INSERT INTO song_listings (id, remix_id, host_user_id, title, price_cents, preview_file, active, rights_confirmed_at, created_at, story, kind, series, episode) VALUES (?,?,?,?,?,?,1,?,?,?,?,?,?)')
        .run(id, String(remixId), String(hostId), title, cents, file, now(), now(), story || null, song.kind || 'song', series || null, episode || null);
    }
    return byRemix(hostId, remixId);
  }

  function unlist(hostId, remixId) {
    db.prepare('UPDATE song_listings SET active = 0 WHERE remix_id = ? AND host_user_id = ?').run(String(remixId), String(hostId));
    return byRemix(hostId, remixId);
  }

  // A listing anyone may see: active, and the song's audio still exists.
  function liveListing(id) {
    if (!ID_RE.test(String(id || ''))) return null;
    var l = db.prepare('SELECT * FROM song_listings WHERE id = ? AND active = 1').get(String(id));
    if (!l) return null;
    try { deps.remix.songFile(l.host_user_id, l.remix_id); } catch (e) { return null; }
    return l;
  }

  function accountReady(acct) {
    if (!ACCT_RE.test(String(acct || ''))) return Promise.resolve(false);
    var stripe;
    try { stripe = deps.getStripe(); } catch (e) { return Promise.resolve(false); }
    return stripe.accounts.retrieve(acct).then(function(a) { return !!(a && a.charges_enabled); }, function() { return false; });
  }

  async function publicInfo(id) {
    var l = liveListing(id);
    if (!l) throw err(404, 'This song isn\u2019t for sale.');
    var c = await Promise.resolve(deps.lookupCreator(l.host_user_id)).catch(function() { return null; });
    var info = Object.assign({ id: l.id, title: l.title, priceCents: l.price_cents, story: l.story || '', creatorName: (c && c.name) || 'Creator',
      open: l.price_cents === 0 || !!(c && await accountReady(c.acct)) }, epFields(l));
    if (l.series) {
      // The other episodes of this series that anyone can see, in order.
      info.episodes = db.prepare('SELECT * FROM song_listings WHERE host_user_id = ? AND series = ? AND active = 1 ORDER BY episode LIMIT 60').all(l.host_user_id, l.series)
        .filter(function(x) { return !!liveListing(x.id); })
        .map(function(x) { return { id: x.id, title: x.title, episode: x.episode || 0, free: x.price_cents === 0, priceCents: x.price_cents, current: x.id === l.id }; });
    }
    // "More from this creator", shown after someone buys: up to 4 other
    // listings, not this one's own series (that's already listed above).
    info.more = byHost(l.host_user_id).filter(function(x) { return x.id !== l.id && !(l.series && x.series === l.series); })
      .slice(0, 4).map(function(x) { return { id: x.id, title: x.title, priceCents: x.priceCents, url: x.url }; });
    return info;
  }

  // The buyer's receipt: what they bought and a link back to their download
  // (the same paid page, 5 downloads within 30 days). Built from the listing,
  // never from anything the buyer typed.
  async function receipt(listingId, sessionId, amountCents) {
    var l = db.prepare('SELECT * FROM song_listings WHERE id = ?').get(String(listingId || ''));
    if (!l || !SESSION_RE.test(String(sessionId || ''))) return null;
    var c = await Promise.resolve(deps.lookupCreator(l.host_user_id)).catch(function() { return null; });
    return receiptEmail({ kind: l.kind || 'song', title: l.title, creatorName: (c && c.name) || 'the creator', cents: amountCents || l.price_cents,
      url: String(deps.origin || '') + '/song.html?id=' + l.id + '&song_session=' + encodeURIComponent(sessionId), maxDownloads: DOWNLOADS, days: DOWNLOAD_DAYS });
  }

  // A creator's songs for sale, newest first, for their profile's music shelf.
  function byHost(hostId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(hostId || ''))) return [];
    return db.prepare('SELECT * FROM song_listings WHERE host_user_id = ? AND active = 1 ORDER BY created_at DESC LIMIT 40').all(String(hostId))
      .filter(function(l) { return !!liveListing(l.id); })
      .slice(0, 24)
      .map(function(l) { return Object.assign({ id: l.id, title: l.title, priceCents: l.price_cents, story: l.story || '', sales: l.sales, url: String(deps.origin || '') + '/song.html?id=' + l.id }, epFields(l)); });
  }

  function freeListen(id) {
    var l = liveListing(id);
    if (!l || l.price_cents !== 0) throw err(404, 'Not a free episode.');
    return deps.remix.songFile(l.host_user_id, l.remix_id).file;
  }

  function previewPath(id) {
    var l = liveListing(id);
    if (!l || !l.preview_file) throw err(404, 'No preview.');
    return path.join(dir, l.preview_file);
  }

  // A creator's discount code (lib/fanCodes.js): the price it gives, or why not.
  function codeQuote(l, code) {
    if (!deps.fanCodes) throw err(400, 'Codes aren\u2019t available.');
    if (l.price_cents === 0) throw err(400, 'This episode is free.');
    var q = deps.fanCodes.quote(l.host_user_id, code, l.price_cents);
    if (!q.ok) throw err(400, q.message);
    return q;
  }
  function quote(id, code) {
    var l = liveListing(id);
    if (!l) throw err(404, 'This song isn\u2019t for sale.');
    var q = codeQuote(l, code);
    return { code: q.code, percentOff: q.percentOff, fullCents: q.fullCents, priceCents: q.priceCents };
  }

  // What a gift card (lib/giftCards.js) covers here, after any code.
  function giftQuote(id, code, token) {
    var l = liveListing(id);
    if (!l || !l.price_cents) throw err(404, 'This song isn\u2019t for sale.');
    if (!deps.giftCards) throw err(400, 'Gift cards aren\u2019t available.');
    return deps.giftCards.quote(token, l.host_user_id, code ? codeQuote(l, code).priceCents : l.price_cents);
  }
  function hostOf(id) { var l = liveListing(id); return l && l.price_cents ? l.host_user_id : null; }

  async function checkout(id, code, giftToken) {
    var l = liveListing(id);
    if (!l) throw err(404, 'This song isn\u2019t for sale.');
    if (l.price_cents === 0) throw err(400, 'This episode is free: no checkout needed.');
    var q = code ? codeQuote(l, code) : null;
    var price = q ? q.priceCents : l.price_cents;
    // A gift card for this creator's shop (lib/giftCards.js), on what's left after any code.
    var gift = giftToken && deps.giftCards ? giftToken : null;
    var hold = null;
    if (gift) {
      if (deps.giftCards.quote(gift, l.host_user_id, price).payCents === 0) {
        // The card covers it all: the creator was paid when the card sold, so no second payment.
        var ref = deps.giftCards.spendAll(gift, l.host_user_id, 'song', l.id, price);
        if (q) deps.fanCodes.redeem(q.codeId, ref);
        recordSale(l.id);
        return { url: '/song.html?id=' + l.id + '&song_session=' + ref, gift: true };
      }
      hold = deps.giftCards.holdPart(gift, l.host_user_id, 'song', l.id, price);
      price = hold.payCents;
    }
    var c = await Promise.resolve(deps.lookupCreator(l.host_user_id)).catch(function() { return null; });
    if (!c || !(await accountReady(c.acct))) { if (hold) deps.giftCards.release(hold.ref); throw err(409, 'This creator can\u2019t take payments yet. Nothing was charged.'); }
    // The 90/10 split is worked out on what the fan actually pays (after any gift card).
    var s = split(price);
    var metadata = { type: 'song', listingId: l.id, creatorId: l.host_user_id, title: l.title.slice(0, 80),
      creatorCents: String(s.creatorCents), platformCents: String(s.platformCents) };
    if (q) { metadata.fanCodeId = q.codeId; metadata.fanCode = q.code; metadata.fullCents = String(q.fullCents); }
    if (hold) metadata.giftCents = String(hold.useCents);
    var back = String(deps.origin || '') + '/song.html?id=' + l.id;
    var params = {
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: price, product_data: { name: l.title + ' (MP3)', description: 'by ' + clean(c.name, 40) } } }],
      payment_intent_data: { application_fee_amount: s.platformCents, transfer_data: { destination: c.acct }, metadata: metadata },
      metadata: metadata,
      success_url: back + '&song_session={CHECKOUT_SESSION_ID}',
      cancel_url: back,
    };
    // A held gift card part is released if this Checkout isn't paid within 30 minutes.
    if (hold) params.expires_at = Math.floor(now() / 1000) + 30 * 60;
    var session;
    try { session = await deps.getStripe().checkout.sessions.create(params); } catch (e) { if (hold) deps.giftCards.release(hold.ref); throw e; }
    if (hold) deps.giftCards.attachSession(hold.ref, session.id);
    return { url: session.url };
  }

  // The full MP3 for a paid session of this song. Counts each download.
  async function download(id, sessionId) {
    var l = liveListing(id);
    if (!l) throw err(404, 'This song isn\u2019t available any more.');
    var safeName = l.title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 60) || 'song';
    if (l.price_cents === 0) return { file: deps.remix.songFile(l.host_user_id, l.remix_id).file, name: safeName };   // a free episode
    // Paid in full with a gift card: a gc_ grant stands in for the Checkout Session.
    var g = deps.giftCards ? deps.giftCards.grant(sessionId) : null;
    if (g && (g.itemType !== 'song' || g.itemId !== l.id)) throw err(403, 'This download link isn\u2019t paid for.');
    if (!g && !SESSION_RE.test(String(sessionId || ''))) throw err(400, 'Bad download link.');
    var s = g ? { id: String(sessionId), payment_status: 'paid', metadata: { type: 'song', listingId: l.id } }
      : await deps.getStripe().checkout.sessions.retrieve(String(sessionId)).catch(function() { return null; });
    var m = (s && s.metadata) || {};
    if (!g && s && m.type === 'song' && m.listingId === l.id && s.payment_status === 'paid' && m.giftCents && deps.giftCards) deps.giftCards.confirm(s.id);
    if (s && m.type === 'song' && m.listingId === l.id && s.payment_status === 'paid' && m.fanCodeId && deps.fanCodes) deps.fanCodes.redeem(m.fanCodeId, s.id);
    if (!s || m.type !== 'song' || m.listingId !== l.id || s.payment_status !== 'paid') throw err(403, 'This download link isn\u2019t paid for.');
    var row = db.prepare('SELECT * FROM song_downloads WHERE session_id = ?').get(s.id);
    if (row && row.listing_id !== l.id) throw err(403, 'This download link isn\u2019t paid for.');
    if (row && now() - row.first_at > DOWNLOAD_DAYS * 86400000) throw err(410, 'This download link has expired.');
    if (row && row.count >= DOWNLOADS) throw err(410, 'This link has been used ' + DOWNLOADS + ' times.');
    if (row) db.prepare('UPDATE song_downloads SET count = count + 1 WHERE session_id = ?').run(s.id);
    else db.prepare('INSERT INTO song_downloads (session_id, listing_id, count, first_at) VALUES (?,?,1,?)').run(s.id, l.id, now());
    var song = deps.remix.songFile(l.host_user_id, l.remix_id);
    return { file: song.file, name: l.title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 60) || 'song' };
  }

  // Stripe webhook saw a paid song session (once per session).
  function recordSale(listingId) {
    db.prepare('UPDATE song_listings SET sales = sales + 1 WHERE id = ?').run(String(listingId));
  }

  // Account deleted: listings, previews and download counters of this host.
  function purgeUser(hostId) {
    var rows = db.prepare('SELECT id, preview_file FROM song_listings WHERE host_user_id = ?').all(String(hostId));
    rows.forEach(function(r) {
      if (r.preview_file) { try { fs.unlinkSync(path.join(dir, r.preview_file)); } catch (e) { /* gone */ } }
      db.prepare('DELETE FROM song_downloads WHERE listing_id = ?').run(r.id);
    });
    db.prepare('DELETE FROM song_listings WHERE host_user_id = ?').run(String(hostId));
    return rows.length;
  }

  return { list: list, unlist: unlist, byRemix: byRemix, byHost: byHost, freeListen: freeListen, receipt: receipt, publicInfo: publicInfo, previewPath: previewPath, checkout: checkout, quote: quote, giftQuote: giftQuote, hostOf: hostOf,
    download: download, recordSale: recordSale, purgeUser: purgeUser };
}

module.exports = { create: create, receiptEmail: receiptEmail, priceCents: priceCents, split: split, ffmpegPreview: ffmpegPreview, ID_RE: ID_RE,
  DOWNLOADS: DOWNLOADS, DOWNLOAD_DAYS: DOWNLOAD_DAYS, MIN_CENTS: MIN_CENTS, MAX_CENTS: MAX_CENTS };
