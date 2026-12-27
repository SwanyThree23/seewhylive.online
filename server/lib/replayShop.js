'use strict';
/*
 * Replay shop: a host records a show's replay on the server and sells it.
 *
 * Consent. Being on stage means agreeing to be recorded, not to have the
 * replay sold. So everyone who goes on air while a sellable replay is being
 * recorded is written down, and each of them must turn on "Allow selling"
 * (off by default). The server enforces it:
 *   - the host can't put the replay on sale until every person on it allowed it;
 *   - if anyone turns it off later, the replay stops selling: the page says it
 *     isn't for sale and checkout refuses. People who already bought it keep
 *     their downloads (they paid while everyone agreed).
 *   - a guest who deletes their account counts as "not allowed".
 * The host confirms the rest is theirs to sell, like the song shop.
 *
 * Files. The program feed (what viewers see) is copied without re-encoding to
 * a private file under dataDir/replays. Nothing is public: there is a
 * 60-second preview, and the full MP4 goes only to a paid Stripe Checkout
 * Session for that replay, at most DOWNLOADS times within DOWNLOAD_DAYS.
 *
 * Storage. With a bucket set up (lib/objectStore.js: S3, R2, B2, Wasabi,
 * Spaces, MinIO), a finished recording and its preview are uploaded and the
 * server's copy is removed; downloads and previews are short-lived signed
 * links straight from the bucket. If an upload fails the file stays on disk
 * and a sweep retries it (and moves recordings made before the bucket).
 *
 * Checkout is the song shop's: a Connect destination charge, 90% to the
 * creator's connected account (looked up here, never taken from the page)
 * and a 10% application fee. Nothing about the buyer's card leaves Stripe.
 */
var crypto = require('crypto');
var fs = require('fs');
var path = require('path');
var songShop = require('./songShop');

var DOWNLOADS = 5;
var DOWNLOAD_DAYS = 30;
var PREVIEW_SECONDS = 60;
var MAX_RECORD_MS = 4 * 3600 * 1000;
var MIN_CENTS = 99;
var MAX_CENTS = 9900;
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var ACCT_RE = /^acct_[A-Za-z0-9]{8,32}$/;
var USER_RE = /^[A-Za-z0-9_-]{1,64}$/;

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function priceCents(v) {
  var n = typeof v === 'number' ? v : Number(String(v || '').replace(/^\$/, ''));
  if (!Number.isFinite(n)) return 0;
  var c = Math.round(n * 100);
  return c >= MIN_CENTS && c <= MAX_CENTS ? c : 0;
}
function err(status, message, extra) { var e = new Error(message); e.status = status; if (extra) e.extra = extra; return e; }

function runFfmpeg(spawn, args, ms) {
  return new Promise(function(resolve, reject) {
    var p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { stdio: 'ignore' });
    var t = setTimeout(function() { try { p.kill('SIGKILL'); } catch (e) {} }, ms || 600000);
    p.on('error', function(e) { clearTimeout(t); reject(e); });
    p.on('close', function(code) { clearTimeout(t); code === 0 ? resolve() : reject(new Error('ffmpeg exit ' + code)); });
  });
}

function receiptEmail(o) {
  var esc = function(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  return {
    subject: 'Your replay: ' + String(o.title).slice(0, 80),
    html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a140c">' +
      '<h1 style="font-size:22px;margin:0 0 6px">Thanks for buying \u201c' + esc(o.title) + '\u201d</h1>' +
      '<p style="font-size:15px;margin:0 0 18px;color:#4a3f2e">by ' + esc(o.creatorName) + ' \u00b7 $' + (o.cents / 100).toFixed(2) + ' \u00b7 90% goes to the creator</p>' +
      '<p><a href="' + esc(o.url) + '" style="background:#b8902f;color:#1a140c;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Download the replay</a></p>' +
      '<p style="font-size:13px;color:#6b5d48;line-height:1.5">The link works for ' + DOWNLOADS + ' downloads within ' + DOWNLOAD_DAYS + ' days of buying. Don\u2019t share it: anyone with it can use your downloads.</p>' +
      '<p style="font-size:12px;color:#6b5d48;margin-top:24px">You got this receipt because you bought a replay on SeeWhy LIVE. Your card statement shows the charge from Stripe.</p></div>',
  };
}

/*
 * deps: db, getStripe(), lookupCreator(hostId) → Promise<{ name, acct } | null>,
 * inputUrl(roomId) (the program feed), origin, dataDir, spawn, now, logger,
 * onChange(roomId, state) (room notice)
 */
function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var spawn = deps.spawn || require('child_process').spawn;
  var logger = deps.logger || { warn: function() {}, info: function() {} };
  var onChange = deps.onChange || function() {};
  var dir = path.join(deps.dataDir || path.join(__dirname, '..', 'data'), 'replays');
  db.exec(
    'CREATE TABLE IF NOT EXISTS replay_recordings (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, host_id TEXT NOT NULL, title TEXT NOT NULL,' +
    '  status TEXT NOT NULL, file TEXT, preview_file TEXT, bytes INTEGER, started_at INTEGER NOT NULL, ended_at INTEGER,' +
    '  price_cents INTEGER, active INTEGER NOT NULL DEFAULT 0, rights_at INTEGER, sales INTEGER NOT NULL DEFAULT 0);' +
    'CREATE INDEX IF NOT EXISTS idx_replay_rec_host ON replay_recordings(host_id, started_at);' +
    'CREATE TABLE IF NOT EXISTS replay_people (replay_id TEXT NOT NULL, user_id TEXT NOT NULL, name TEXT, allow_sell INTEGER NOT NULL DEFAULT 0,' +
    '  decided_at INTEGER, first_seen INTEGER NOT NULL, PRIMARY KEY (replay_id, user_id));' +
    'CREATE INDEX IF NOT EXISTS idx_replay_people_user ON replay_people(user_id);' +
    'CREATE TABLE IF NOT EXISTS replay_downloads (session_id TEXT PRIMARY KEY, replay_id TEXT NOT NULL, count INTEGER NOT NULL, first_at INTEGER NOT NULL);'
  );
  // Where each file lives once uploaded (lib/objectStore.js). Added later: older databases get the columns here.
  ['store_file', 'store_preview'].forEach(function(c) { try { db.exec('ALTER TABLE replay_recordings ADD COLUMN ' + c + ' TEXT'); } catch (e) { /* already there */ } });
  var store = deps.store && deps.store.enabled ? deps.store : null;
  // A crash or restart mid-recording: nothing finishes those, so mark them.
  db.prepare("UPDATE replay_recordings SET status = 'failed', ended_at = ? WHERE status IN ('recording','processing')").run(now());

  var active = new Map();      // roomId → { id, proc, timer, startedAt, hostId }
  var roomChoice = new Map();  // roomId → Map(userId → allow) said in the room, applied when recording

  function rec(id) { return ID_RE.test(String(id || '')) ? db.prepare('SELECT * FROM replay_recordings WHERE id = ?').get(String(id)) : null; }
  function people(id) { return db.prepare('SELECT user_id, name, allow_sell, decided_at FROM replay_people WHERE replay_id = ? ORDER BY first_seen').all(String(id)); }
  function waiting(id) { return people(id).filter(function(p) { return !p.allow_sell; }); }
  function fileOf(r, k) { return r && r[k] ? path.join(dir, r[k]) : ''; }
  var STORE_COL = { file: 'store_file', preview_file: 'store_preview' };
  // The file is somewhere: on this server's disk or in the bucket.
  function has(r, k) { return !!(r && ((store && r[STORE_COL[k]]) || fs.existsSync(fileOf(r, k)))); }
  // { url } (bucket, signed for 10 min) or { file } (disk).
  function where(r, k, name, inline) {
    if (store && r[STORE_COL[k]]) return { url: store.url(r[STORE_COL[k]], { expiresSec: 600, filename: name + '.mp4', inline: !!inline, contentType: 'video/mp4' }) };
    return { file: fileOf(r, k) };
  }

  // Upload a ready recording's files and free the disk. One at a time.
  var uploading = null;
  function upload(id) {
    if (!store) return Promise.resolve(false);
    if (uploading) return uploading.then(function() { return upload(id); });
    var r = rec(id);
    if (!r || r.status !== 'ready') return Promise.resolve(false);
    uploading = (async function() {
      var done = {};
      for (var k of ['file', 'preview_file']) {
        if (r[STORE_COL[k]] || !r[k] || !fs.existsSync(fileOf(r, k))) continue;
        done[k] = await store.put('replays/' + r[k], fileOf(r, k), 'video/mp4');
      }
      if (done.file) db.prepare('UPDATE replay_recordings SET store_file = ? WHERE id = ?').run(done.file, r.id);
      if (done.preview_file) db.prepare('UPDATE replay_recordings SET store_preview = ? WHERE id = ?').run(done.preview_file, r.id);
      var now2 = rec(r.id);
      // Deleted while uploading: take it back out of the bucket.
      if (!now2 || now2.status !== 'ready') { for (var kk in done) { await store.del(done[kk]).catch(function() {}); } return false; }
      for (var k2 in done) { try { fs.unlinkSync(fileOf(r, k2)); } catch (e) { /* gone */ } }
      logger.info('[replayShop] stored in bucket', { id: r.id });
      return true;
    })().catch(function(e) { logger.warn('[replayShop] upload failed (kept on disk, will retry): ' + e.message); return false; })
      .finally(function() { uploading = null; });
    return uploading;
  }
  // Recordings still only on disk (an upload failed, or made before the bucket).
  function sweep() {
    if (!store) return Promise.resolve(0);
    var rows = db.prepare("SELECT id FROM replay_recordings WHERE status = 'ready' AND file IS NOT NULL AND store_file IS NULL ORDER BY started_at LIMIT 20").all();
    return rows.reduce(function(p, x) { return p.then(function(n) { return upload(x.id).then(function(ok) { return n + (ok ? 1 : 0); }); }); }, Promise.resolve(0));
  }
  if (store && deps.sweepMs !== 0) {
    var sweepTimer = setInterval(function() { sweep(); }, deps.sweepMs || 10 * 60 * 1000);
    if (sweepTimer.unref) sweepTimer.unref();
    setTimeout(function() { sweep(); }, 30000).unref();
  }

  function state(roomId) {
    var a = active.get(roomId);
    return a ? { active: true, replayId: a.id, startedAt: a.startedAt } : { active: false };
  }

  // Host roles only (checked by the caller); the program feed must be on.
  function start(roomId, hostId, title) {
    if (!USER_RE.test(String(roomId || '')) || !USER_RE.test(String(hostId || ''))) throw err(400, 'bad-room');
    if (active.has(roomId)) return state(roomId);
    fs.mkdirSync(dir, { recursive: true });
    var id = crypto.randomBytes(9).toString('base64url');
    var raw = id + '.mkv';
    var p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-rw_timeout', '15000000', '-i', deps.inputUrl(roomId),
      '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-f', 'matroska', path.join(dir, raw)], { stdio: ['pipe', 'ignore', 'ignore'] });
    var a = { id: id, proc: p, startedAt: now(), hostId: String(hostId), roomId: roomId, raw: raw };
    db.prepare("INSERT INTO replay_recordings (id, room_id, host_id, title, status, file, started_at) VALUES (?,?,?,?,'recording',?,?)")
      .run(id, roomId, String(hostId), clean(title, 80) || 'Live show replay', raw, a.startedAt);
    p.on('error', function(e) { logger.warn('[replayShop] recorder: ' + e.message); });
    p.on('close', function() { if (active.get(roomId) === a) finish(roomId); });
    a.timer = setTimeout(function() { stop(roomId); }, MAX_RECORD_MS);
    if (a.timer.unref) a.timer.unref();
    active.set(roomId, a);
    onChange(roomId, state(roomId));
    return state(roomId);
  }

  function finish(roomId) {
    var a = active.get(roomId);
    if (!a) return Promise.resolve(null);
    active.delete(roomId);
    clearTimeout(a.timer);
    roomChoice.delete(roomId);
    onChange(roomId, state(roomId));
    db.prepare("UPDATE replay_recordings SET status = 'processing', ended_at = ? WHERE id = ?").run(now(), a.id);
    var src = path.join(dir, a.raw), mp4 = a.id + '.mp4', prev = a.id + '-preview.mp4';
    // Matroska survives a cut-off; make a web-friendly MP4 and a preview from it.
    a.done = runFfmpeg(spawn, ['-i', src, '-c', 'copy', '-movflags', '+faststart', path.join(dir, mp4)])
      .then(function() { return runFfmpeg(spawn, ['-i', path.join(dir, mp4), '-t', String(PREVIEW_SECONDS), '-c', 'copy', '-movflags', '+faststart', path.join(dir, prev)], 120000); })
      .then(function() {
        var bytes = 0;
        try { bytes = fs.statSync(path.join(dir, mp4)).size; } catch (e) {}
        try { fs.unlinkSync(src); } catch (e) {}
        db.prepare("UPDATE replay_recordings SET status = 'ready', file = ?, preview_file = ?, bytes = ? WHERE id = ?").run(mp4, prev, bytes, a.id);
        upload(a.id);
        return a.id;
      }, function(e) {
        logger.warn('[replayShop] finish: ' + e.message);
        db.prepare("UPDATE replay_recordings SET status = 'failed' WHERE id = ?").run(a.id);
        return null;
      });
    return a.done;
  }

  function stop(roomId) {
    var a = active.get(roomId);
    if (!a) return Promise.resolve(null);
    // 'q' lets FFmpeg close the file cleanly; SIGKILL if it doesn't.
    try { a.proc.stdin && a.proc.stdin.write('q'); } catch (e) {}
    var kill = setTimeout(function() { try { a.proc.kill('SIGKILL'); } catch (e) {} }, 8000);
    if (kill.unref) kill.unref();
    return new Promise(function(resolve) {
      if (a.proc.exitCode !== null && a.proc.exitCode !== undefined) return resolve(a.done || finish(roomId));
      a.proc.once('close', function() { clearTimeout(kill); resolve(a.done || finish(roomId)); });
    });
  }

  // Everyone on air while recording (not the host: that's the rights confirmation).
  function onAir(roomId, list) {
    var a = active.get(roomId);
    if (!a) return;
    var choice = roomChoice.get(roomId);
    (list || []).forEach(function(g) {
      var uid = String(g.userId || '');
      if (!USER_RE.test(uid) || uid === a.hostId) return;
      var c = choice && choice.has(uid) ? (choice.get(uid) ? 1 : 0) : 0;
      db.prepare('INSERT OR IGNORE INTO replay_people (replay_id, user_id, name, allow_sell, decided_at, first_seen) VALUES (?,?,?,?,?,?)')
        .run(a.id, uid, clean(g.name, 40) || 'Guest', c, choice && choice.has(uid) ? now() : null, now());
    });
  }

  // A choice made in the room: applies to the replay being recorded, and is
  // remembered for this show if they go on air later.
  function roomConsent(roomId, userId, allow) {
    if (!USER_RE.test(String(userId || ''))) throw err(400, 'bad-user');
    if (!roomChoice.has(roomId)) roomChoice.set(roomId, new Map());
    roomChoice.get(roomId).set(String(userId), !!allow);
    var a = active.get(roomId);
    if (a) db.prepare('UPDATE replay_people SET allow_sell = ?, decided_at = ? WHERE replay_id = ? AND user_id = ?').run(allow ? 1 : 0, now(), a.id, String(userId));
    return { allow: !!allow, replayId: a ? a.id : null };
  }
  function roomChoiceOf(roomId, userId) {
    var c = roomChoice.get(roomId);
    return c && c.has(String(userId)) ? c.get(String(userId)) : false;
  }

  // Afterwards, from "Replays I'm in".
  function consent(userId, replayId, allow) {
    var r = rec(replayId);
    var row = r && db.prepare('SELECT 1 FROM replay_people WHERE replay_id = ? AND user_id = ?').get(r.id, String(userId));
    if (!row) throw err(404, 'You aren\u2019t in this replay.');
    db.prepare('UPDATE replay_people SET allow_sell = ?, decided_at = ? WHERE replay_id = ? AND user_id = ?').run(allow ? 1 : 0, now(), r.id, String(userId));
    return inView(r, String(userId));
  }

  function hostView(r) {
    var ps = people(r.id);
    return { id: r.id, roomId: r.room_id, title: r.title, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, bytes: r.bytes || 0,
      priceCents: r.price_cents || 0, forSale: !!r.active, sales: r.sales,
      selling: !!r.active && r.status === 'ready' && ps.every(function(p) { return p.allow_sell; }),
      people: ps.map(function(p) { return { name: p.name || 'Guest', allow: !!p.allow_sell, decided: !!p.decided_at }; }),
      url: String(deps.origin || '') + '/replay.html?id=' + r.id };
  }
  function inView(r, userId) {
    var me = db.prepare('SELECT allow_sell FROM replay_people WHERE replay_id = ? AND user_id = ?').get(r.id, userId);
    return { id: r.id, title: r.title, startedAt: r.started_at, status: r.status, forSale: !!r.active, allow: !!(me && me.allow_sell) };
  }

  function mine(hostId) {
    return db.prepare("SELECT * FROM replay_recordings WHERE host_id = ? AND status != 'deleted' ORDER BY started_at DESC LIMIT 50").all(String(hostId)).map(hostView);
  }
  function imIn(userId) {
    return db.prepare("SELECT r.* FROM replay_recordings r JOIN replay_people p ON p.replay_id = r.id WHERE p.user_id = ? AND r.status != 'deleted' ORDER BY r.started_at DESC LIMIT 50")
      .all(String(userId)).map(function(r) { return inView(r, String(userId)); });
  }

  function own(hostId, id) {
    var r = rec(id);
    if (!r || r.host_id !== String(hostId) || r.status === 'deleted') throw err(404, 'Replay not found.');
    return r;
  }

  function list(hostId, id, o) {
    var opts = o || {};
    var r = own(hostId, id);
    if (r.status !== 'ready') throw err(409, r.status === 'failed' ? 'This recording didn\u2019t finish, so it can\u2019t be sold.' : 'The replay is still being prepared.');
    if (opts.rights !== true) throw err(400, 'Confirm the rest of this replay is yours to sell first.');
    var cents = priceCents(opts.price);
    if (!cents) throw err(400, 'Pick a price from $0.99 to $99.');
    var w = waiting(r.id);
    if (w.length) throw err(409, 'Everyone on this replay has to allow selling first. Waiting on: ' + w.map(function(p) { return p.name || 'Guest'; }).join(', ') + '.', { waiting: w.map(function(p) { return p.name || 'Guest'; }) });
    db.prepare('UPDATE replay_recordings SET title = ?, price_cents = ?, active = 1, rights_at = ? WHERE id = ?').run(clean(opts.title, 80) || r.title, cents, now(), r.id);
    return hostView(rec(r.id));
  }
  function unlist(hostId, id) {
    var r = own(hostId, id);
    db.prepare('UPDATE replay_recordings SET active = 0 WHERE id = ?').run(r.id);
    return hostView(rec(r.id));
  }
  function remove(hostId, id) {
    var r = own(hostId, id);
    if (r.status === 'recording') throw err(409, 'Stop recording first.');
    [fileOf(r, 'file'), fileOf(r, 'preview_file')].forEach(function(f) { if (f) { try { fs.unlinkSync(f); } catch (e) {} } });
    if (store) [r.store_file, r.store_preview].forEach(function(k) { if (k) store.del(k).catch(function(e) { logger.warn('[replayShop] bucket delete: ' + e.message); }); });
    db.prepare("UPDATE replay_recordings SET status = 'deleted', active = 0, file = NULL, preview_file = NULL, store_file = NULL, store_preview = NULL WHERE id = ?").run(r.id);
    return { ok: true };
  }

  // On sale: listed, file there, and every person on it still allows it.
  function sellable(id) {
    var r = rec(id);
    if (!r || !r.active || r.status !== 'ready' || !r.price_cents) return null;
    if (!has(r, 'file')) return null;
    if (waiting(r.id).length) return null;
    return r;
  }

  function accountReady(acct) {
    if (!ACCT_RE.test(String(acct || ''))) return Promise.resolve(false);
    var stripe;
    try { stripe = deps.getStripe(); } catch (e) { return Promise.resolve(false); }
    return stripe.accounts.retrieve(acct).then(function(a) { return !!(a && a.charges_enabled); }, function() { return false; });
  }

  async function publicInfo(id) {
    var r = sellable(id);
    if (!r) throw err(404, 'This replay isn\u2019t for sale.');
    var c = await Promise.resolve(deps.lookupCreator(r.host_id)).catch(function() { return null; });
    var mins = r.ended_at ? Math.max(1, Math.round((r.ended_at - r.started_at) / 60000)) : 0;
    return { id: r.id, title: r.title, priceCents: r.price_cents, creatorName: (c && c.name) || 'Creator', minutes: mins,
      date: new Date(r.started_at).toISOString().slice(0, 10), people: people(r.id).length, open: !!(c && await accountReady(c.acct)),
      // "More from this creator", shown after someone buys.
      more: byHost(r.host_id).filter(function(x) { return x.id !== r.id; }).slice(0, 4).map(function(x) { return { id: x.id, title: x.title, priceCents: x.priceCents, url: x.url }; }) };
  }
  // A creator's replays on sale (public), newest first: the profile's replay shelf.
  // Only what sellable() allows, so a replay someone withdrew from never shows.
  function byHost(hostId) {
    if (!USER_RE.test(String(hostId || ''))) return [];
    return db.prepare("SELECT id FROM replay_recordings WHERE host_id = ? AND active = 1 AND status = 'ready' ORDER BY started_at DESC LIMIT 60").all(String(hostId))
      .map(function(x) { return sellable(x.id); }).filter(Boolean).slice(0, 24)
      .map(function(r) {
        return { id: r.id, title: r.title, priceCents: r.price_cents, sales: r.sales, date: new Date(r.started_at).toISOString().slice(0, 10),
          minutes: r.ended_at ? Math.max(1, Math.round((r.ended_at - r.started_at) / 60000)) : 0, url: String(deps.origin || '') + '/replay.html?id=' + r.id };
      });
  }
  // { file } or { url }
  function preview(id) {
    var r = sellable(id);
    if (!r || !has(r, 'preview_file')) throw err(404, 'No preview.');
    return where(r, 'preview_file', 'preview', true);
  }

  // A creator's discount code (lib/fanCodes.js): the price it gives, or why not.
  function codeQuote(r, code) {
    if (!deps.fanCodes) throw err(400, 'Codes aren\u2019t available.');
    var q = deps.fanCodes.quote(r.host_id, code, r.price_cents);
    if (!q.ok) throw err(400, q.message);
    return q;
  }
  function quote(id, code) {
    var r = sellable(id);
    if (!r) throw err(404, 'This replay isn\u2019t for sale.');
    var q = codeQuote(r, code);
    return { code: q.code, percentOff: q.percentOff, fullCents: q.fullCents, priceCents: q.priceCents };
  }

  // What a gift card (lib/giftCards.js) covers here, after any code.
  function giftQuote(id, code, token) {
    var r = sellable(id);
    if (!r) throw err(404, 'This replay isn\u2019t for sale.');
    if (!deps.giftCards) throw err(400, 'Gift cards aren\u2019t available.');
    return deps.giftCards.quote(token, r.host_id, code ? codeQuote(r, code).priceCents : r.price_cents);
  }
  function hostOf(id) { var r = sellable(id); return r ? r.host_id : null; }

  async function checkout(id, code, giftToken) {
    var r = sellable(id);
    if (!r) throw err(404, 'This replay isn\u2019t for sale.');
    var q = code ? codeQuote(r, code) : null;
    var price = q ? q.priceCents : r.price_cents;
    // A gift card for this creator's shop (lib/giftCards.js), on what's left after any code.
    var gift = giftToken && deps.giftCards ? giftToken : null;
    var hold = null;
    if (gift) {
      if (deps.giftCards.quote(gift, r.host_id, price).payCents === 0) {
        // The card covers it all: the creator was paid when the card sold, so no second payment.
        var ref = deps.giftCards.spendAll(gift, r.host_id, 'replay', r.id, price);
        if (q) deps.fanCodes.redeem(q.codeId, ref);
        recordSale(r.id);
        return { url: '/replay.html?id=' + r.id + '&replay_session=' + ref, gift: true };
      }
      hold = deps.giftCards.holdPart(gift, r.host_id, 'replay', r.id, price);
      price = hold.payCents;
    }
    var c = await Promise.resolve(deps.lookupCreator(r.host_id)).catch(function() { return null; });
    if (!c || !(await accountReady(c.acct))) { if (hold) deps.giftCards.release(hold.ref); throw err(409, 'This creator can\u2019t take payments yet. Nothing was charged.'); }
    // The 90/10 split is worked out on what the fan actually pays (after any gift card).
    var s = songShop.split(price);
    var metadata = { type: 'replay', replayId: r.id, creatorId: r.host_id, title: r.title.slice(0, 80),
      creatorCents: String(s.creatorCents), platformCents: String(s.platformCents) };
    if (q) { metadata.fanCodeId = q.codeId; metadata.fanCode = q.code; metadata.fullCents = String(q.fullCents); }
    if (hold) metadata.giftCents = String(hold.useCents);
    var back = String(deps.origin || '') + '/replay.html?id=' + r.id;
    var params = {
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: price, product_data: { name: r.title + ' (replay)', description: 'by ' + clean(c.name, 40) } } }],
      payment_intent_data: { application_fee_amount: s.platformCents, transfer_data: { destination: c.acct }, metadata: metadata },
      metadata: metadata,
      success_url: back + '&replay_session={CHECKOUT_SESSION_ID}',
      cancel_url: back,
    };
    // A held gift card part is released if this Checkout isn't paid within 30 minutes.
    if (hold) params.expires_at = Math.floor(now() / 1000) + 30 * 60;
    var session;
    try { session = await deps.getStripe().checkout.sessions.create(params); } catch (e) { if (hold) deps.giftCards.release(hold.ref); throw e; }
    if (hold) deps.giftCards.attachSession(hold.ref, session.id);
    return { url: session.url };
  }

  // The full MP4 for a paid session. A buyer keeps it even if the replay
  // stops selling later; only a deleted file ends it.
  // The host's own copy: a signed link (1 hour) so a plain <a href> works.
  // Being on stage means agreeing to be recorded; this is not a sale.
  var OWN_LINK_MS = 3600 * 1000;
  function ownSig(id, exp) {
    return crypto.createHmac('sha256', String(deps.secret || '')).update('replay-own:' + id + ':' + exp).digest('hex');
  }
  function ownLink(hostId, id) {
    if (!deps.secret) throw err(503, 'Downloads aren\u2019t set up on this server.');
    var r = own(hostId, id);
    if (r.status !== 'ready' || !has(r, 'file')) throw err(409, r.status === 'failed' ? 'This recording didn\u2019t finish.' : 'The recording is still being prepared.');
    var exp = now() + OWN_LINK_MS;
    return { url: '/api/replay-sales/mine/' + r.id + '/file?e=' + exp + '&t=' + ownSig(r.id, exp), expiresAt: exp };
  }
  function ownFile(id, exp, tok) {
    var r = rec(id);
    var e = parseInt(exp, 10);
    if (!r || !deps.secret || !e) throw err(404, 'Not found.');
    if (e < now()) throw err(410, 'This link has expired. Get a new one from your replays.');
    var want = ownSig(r.id, e), got = String(tok || '');
    if (got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw err(403, 'Bad link.');
    if (r.status !== 'ready' || !has(r, 'file')) throw err(404, 'This recording isn\u2019t available any more.');
    var name = r.title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 60) || 'recording';
    return Object.assign({ name: name }, where(r, 'file', name));
  }

  async function download(id, sessionId) {
    var r = rec(id);
    if (!r || r.status !== 'ready' || !has(r, 'file')) throw err(404, 'This replay isn\u2019t available any more.');
    // Paid in full with a gift card: a gc_ grant stands in for the Checkout Session.
    var g = deps.giftCards ? deps.giftCards.grant(sessionId) : null;
    if (g && (g.itemType !== 'replay' || g.itemId !== r.id)) throw err(403, 'This download link isn\u2019t paid for.');
    if (!g && !SESSION_RE.test(String(sessionId || ''))) throw err(400, 'Bad download link.');
    var s = g ? { id: String(sessionId), payment_status: 'paid', metadata: { type: 'replay', replayId: r.id } }
      : await deps.getStripe().checkout.sessions.retrieve(String(sessionId)).catch(function() { return null; });
    var m = (s && s.metadata) || {};
    if (!g && s && m.type === 'replay' && m.replayId === r.id && s.payment_status === 'paid' && m.giftCents && deps.giftCards) deps.giftCards.confirm(s.id);
    if (s && m.type === 'replay' && m.replayId === r.id && s.payment_status === 'paid' && m.fanCodeId && deps.fanCodes) deps.fanCodes.redeem(m.fanCodeId, s.id);
    if (!s || m.type !== 'replay' || m.replayId !== r.id || s.payment_status !== 'paid') throw err(403, 'This download link isn\u2019t paid for.');
    var row = db.prepare('SELECT * FROM replay_downloads WHERE session_id = ?').get(s.id);
    if (row && row.replay_id !== r.id) throw err(403, 'This download link isn\u2019t paid for.');
    if (row && now() - row.first_at > DOWNLOAD_DAYS * 86400000) throw err(410, 'This download link has expired.');
    if (row && row.count >= DOWNLOADS) throw err(410, 'This link has been used ' + DOWNLOADS + ' times.');
    if (row) db.prepare('UPDATE replay_downloads SET count = count + 1 WHERE session_id = ?').run(s.id);
    else db.prepare('INSERT INTO replay_downloads (session_id, replay_id, count, first_at) VALUES (?,?,1,?)').run(s.id, r.id, now());
    var dname = r.title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 60) || 'replay';
    return Object.assign({ name: dname }, where(r, 'file', dname));
  }

  function recordSale(id) { db.prepare('UPDATE replay_recordings SET sales = sales + 1 WHERE id = ?').run(String(id)); }
  async function receipt(id, sessionId, cents) {
    var r = rec(id);
    if (!r || !SESSION_RE.test(String(sessionId || ''))) return null;
    var c = await Promise.resolve(deps.lookupCreator(r.host_id)).catch(function() { return null; });
    return receiptEmail({ title: r.title, creatorName: (c && c.name) || 'the creator', cents: cents || r.price_cents,
      url: String(deps.origin || '') + '/replay.html?id=' + r.id + '&replay_session=' + encodeURIComponent(sessionId) });
  }

  // Account deleted. As a host: their recordings and files go. As a guest:
  // their "allow" is withdrawn and their name dropped, so a replay they're in
  // never starts selling because they left.
  function purgeUser(userId) {
    var uid = String(userId);
    db.prepare("SELECT * FROM replay_recordings WHERE host_id = ?").all(uid).forEach(function(r) {
      [fileOf(r, 'file'), fileOf(r, 'preview_file')].forEach(function(f) { if (f) { try { fs.unlinkSync(f); } catch (e) {} } });
      db.prepare('DELETE FROM replay_people WHERE replay_id = ?').run(r.id);
      db.prepare('DELETE FROM replay_downloads WHERE replay_id = ?').run(r.id);
    });
    db.prepare('DELETE FROM replay_recordings WHERE host_id = ?').run(uid);
    db.prepare("UPDATE replay_people SET allow_sell = 0, name = 'Deleted account', decided_at = ? WHERE user_id = ?").run(now(), uid);
  }

  function idle() { return active.size === 0; }

  return { start: start, stop: stop, state: state, onAir: onAir, roomConsent: roomConsent, roomChoiceOf: roomChoiceOf, consent: consent,
    mine: mine, imIn: imIn, byHost: byHost, list: list, unlist: unlist, remove: remove, publicInfo: publicInfo, preview: preview, upload: upload, sweep: sweep, checkout: checkout, quote: quote, giftQuote: giftQuote, hostOf: hostOf,
    download: download, ownLink: ownLink, ownFile: ownFile, recordSale: recordSale, receipt: receipt, purgeUser: purgeUser, idle: idle };
}

module.exports = { create: create, priceCents: priceCents, receiptEmail: receiptEmail, ID_RE: ID_RE, DOWNLOADS: DOWNLOADS, DOWNLOAD_DAYS: DOWNLOAD_DAYS, PREVIEW_SECONDS: PREVIEW_SECONDS };
