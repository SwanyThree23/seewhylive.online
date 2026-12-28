'use strict';
// ✈️ Telegram: "I'm live" alerts through one SeeWhy LIVE bot.
//
//   Creators connect their Telegram channel or group: they get a one-time
//   code, add the bot (group: one tap; channel: add it as an admin who can
//   post) and send "/connect CODE" there. When they go live, the bot posts
//   the title and a Watch button. Up to 3 chats per creator.
//
//   Fans get alerts in a private chat with the bot, no SeeWhy account or
//   email needed: a "Telegram alerts" button opens t.me/<bot>?start=f_<creator>.
//   "/stop" in that chat stops every alert. Blocking the bot does too.
//
// Needs TELEGRAM_BOT_TOKEN (from @BotFather) in the server's environment.
// Without it everything reports "not configured" and nothing is sent.
// The token is never logged or returned. Telegram reaches us only at
// /api/telegram/webhook with a secret header derived from the server secret.
// Fans' Telegram chat ids are never shown to anyone, creators included.

var crypto = require('crypto');

var API = 'https://api.telegram.org';
var CODE_TTL_MS = 30 * 60 * 1000;
var MAX_CHATS = 3;
var MAX_FOLLOWS_PER_CHAT = 200;
var ANNOUNCE_COOLDOWN_MS = 30 * 60 * 1000;
var SEND_PER_SEC = 20;               // Telegram allows ~30/s per bot
var CREATOR_RE = /^[A-Za-z0-9_-]{1,60}$/;
var CODE_RE = /^[A-Za-z0-9]{10}$/;

function ensureSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS tg_codes (code TEXT PRIMARY KEY, creator_id TEXT NOT NULL, expires_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS tg_creator_chats (creator_id TEXT NOT NULL, chat_id TEXT NOT NULL, title TEXT, kind TEXT, linked_at INTEGER NOT NULL, PRIMARY KEY (creator_id, chat_id));' +
    'CREATE TABLE IF NOT EXISTS tg_fans (chat_id TEXT NOT NULL, creator_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (chat_id, creator_id));' +
    'CREATE INDEX IF NOT EXISTS idx_tg_fans_creator ON tg_fans(creator_id);' +
    // Photos a host picked for their Autopilot posts. Sent to Telegram as an upload, never hosted publicly.
    'CREATE TABLE IF NOT EXISTS tg_photos (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_tg_photos_creator ON tg_photos(creator_id);'
  );
}

var PHOTO_MAX_BYTES = 2 * 1024 * 1024;
var PHOTOS_PER_CREATOR = 12;
var PHOTO_ID_RE = /^[a-f0-9]{16}$/;
// The file's own first bytes decide the type, not what the browser says.
function photoMime(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'image/png';
  return null;
}
function plain(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 120); }

// deps: { db, env, fetch, now, secret, logger, apiBase, appUrl, nameOf(creatorId) -> Promise<string|null>, wait(ms) }
function create(deps) {
  var db = deps.db;
  var env = deps.env || process.env;
  var doFetch = deps.fetch || fetch;
  var now = deps.now || Date.now;
  var log = deps.logger || { warn: function() {}, info: function() {} };
  var apiBase = deps.apiBase || API;
  var nameOf = deps.nameOf || function() { return Promise.resolve(null); };
  var botUser = env.TELEGRAM_BOT_USERNAME ? String(env.TELEGRAM_BOT_USERNAME).replace(/^@/, '') : null;
  var lastAnnounce = new Map();
  var wait = deps.wait || function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };
  ensureSchema(db);

  function configured() { return !!env.TELEGRAM_BOT_TOKEN; }
  function ready() { return configured() && !!botUser; }

  function call(method, body) {
    if (!configured()) return Promise.reject(Object.assign(new Error('not configured'), { code: 'not_configured' }));
    return doFetch(apiBase + '/bot' + env.TELEGRAM_BOT_TOKEN + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
    }).then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(j) {
        if (j && j.ok) return j.result;
        var e = new Error('telegram ' + method + ' ' + r.status + ': ' + plain(j && j.description, 100));
        e.status = r.status; e.retryAfter = j && j.parameters && j.parameters.retry_after;
        throw e;
      });
    });
  }

  // Same as call(), for uploads (sendPhoto with the picture itself).
  function callForm(method, fields, file) {
    if (!configured()) return Promise.reject(Object.assign(new Error('not configured'), { code: 'not_configured' }));
    var form = new FormData();
    Object.keys(fields).forEach(function(k) { if (fields[k] != null) form.append(k, typeof fields[k] === 'string' ? fields[k] : JSON.stringify(fields[k])); });
    form.append(file.field, new Blob([file.bytes], { type: file.mime }), file.mime === 'image/png' ? 'photo.png' : 'photo.jpg');
    return doFetch(apiBase + '/bot' + env.TELEGRAM_BOT_TOKEN + '/' + method, {
      method: 'POST', body: form, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    }).then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(j) {
        if (j && j.ok) return j.result;
        var e = new Error('telegram ' + method + ' ' + r.status + ': ' + plain(j && j.description, 100));
        e.status = r.status; e.retryAfter = j && j.parameters && j.parameters.retry_after;
        throw e;
      });
    });
  }

  // ── photos for Autopilot posts ──
  function savePhoto(creatorId, buf) {
    var mime = photoMime(buf);
    if (!mime) return { ok: false, error: 'Pick a JPEG or PNG photo' };
    if (buf.length > PHOTO_MAX_BYTES) return { ok: false, error: 'That photo is over 2 MB' };
    var key = String(creatorId);
    var id = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT INTO tg_photos (id, creator_id, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)').run(id, key, mime, buf, now());
    var extra = db.prepare('SELECT id FROM tg_photos WHERE creator_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?').all(key, PHOTOS_PER_CREATOR);
    extra.forEach(function(r) { db.prepare('DELETE FROM tg_photos WHERE id = ?').run(r.id); });
    return { ok: true, id: id };
  }
  function getPhoto(creatorId, id) {
    if (!PHOTO_ID_RE.test(String(id || ''))) return null;
    var r = db.prepare('SELECT mime, bytes FROM tg_photos WHERE id = ? AND creator_id = ?').get(String(id), String(creatorId));
    return r ? { mime: r.mime, bytes: r.bytes } : null;
  }
  function deletePhoto(creatorId, id) { return db.prepare('DELETE FROM tg_photos WHERE id = ? AND creator_id = ?').run(String(id), String(creatorId)).changes > 0; }
  function purgeUser(creatorId) {
    var k = String(creatorId);
    db.prepare('DELETE FROM tg_photos WHERE creator_id = ?').run(k);
    db.prepare('DELETE FROM tg_creator_chats WHERE creator_id = ?').run(k);
    db.prepare('DELETE FROM tg_fans WHERE creator_id = ?').run(k);
    db.prepare('DELETE FROM tg_codes WHERE creator_id = ?').run(k);
  }

  function webhookSecret() { return crypto.createHmac('sha256', String(deps.secret)).update('telegram-webhook').digest('hex').slice(0, 48); }
  function verify(header) {
    var want = webhookSecret(), got = String(header || '');
    return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
  }

  // getMe (learn the bot's @name) and point Telegram at our webhook.
  function start(webhookUrl) {
    if (!configured()) return Promise.resolve(false);
    return call('getMe').then(function(me) {
      if (me && me.username) botUser = me.username;
      if (!webhookUrl) return true;
      return call('setWebhook', { url: webhookUrl, secret_token: webhookSecret(), allowed_updates: ['message', 'channel_post', 'my_chat_member'], drop_pending_updates: false }).then(function() { return true; });
    }).catch(function(e) { log.warn('[telegram] start failed', { error: e.message }); return false; });
  }

  // ── creators ──
  function newCode(creatorId) {
    var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var bytes = crypto.randomBytes(10), code = '';
    for (var i = 0; i < 10; i++) code += alphabet[bytes[i] % alphabet.length];
    db.prepare('DELETE FROM tg_codes WHERE expires_at < ? OR creator_id = ?').run(now(), String(creatorId));
    db.prepare('INSERT INTO tg_codes (code, creator_id, expires_at) VALUES (?, ?, ?)').run(code, String(creatorId), now() + CODE_TTL_MS);
    return {
      code: code, expiresAt: now() + CODE_TTL_MS, command: '/connect ' + code,
      groupUrl: botUser ? 'https://t.me/' + botUser + '?startgroup=' + code : null,
      channelUrl: botUser ? 'https://t.me/' + botUser + '?startchannel&admin=post_messages' : null,
      bot: botUser ? '@' + botUser : null,
    };
  }
  function takeCode(code) {
    if (!CODE_RE.test(String(code || ''))) return null;
    var r = db.prepare('SELECT creator_id, expires_at FROM tg_codes WHERE code = ?').get(code);
    if (!r) return null;
    db.prepare('DELETE FROM tg_codes WHERE code = ?').run(code);
    return r.expires_at >= now() ? r.creator_id : null;
  }
  function chats(creatorId) {
    return db.prepare('SELECT chat_id, title, kind, linked_at FROM tg_creator_chats WHERE creator_id = ? ORDER BY linked_at').all(String(creatorId))
      .map(function(r) { return { id: r.chat_id, title: r.title || 'Telegram chat', kind: r.kind, linkedAt: r.linked_at }; });
  }
  function linkChat(creatorId, chat) {
    var id = String(chat.id);
    var have = chats(creatorId);
    if (!have.some(function(c) { return c.id === id; }) && have.length >= MAX_CHATS) return { ok: false, error: 'full' };
    db.prepare('INSERT INTO tg_creator_chats (creator_id, chat_id, title, kind, linked_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(creator_id, chat_id) DO UPDATE SET title = excluded.title, kind = excluded.kind')
      .run(String(creatorId), id, plain(chat.title || chat.username, 80) || null, chat.type === 'channel' ? 'channel' : 'group', now());
    return { ok: true };
  }
  function unlinkChat(creatorId, chatId) {
    return db.prepare('DELETE FROM tg_creator_chats WHERE creator_id = ? AND chat_id = ?').run(String(creatorId), String(chatId)).changes > 0;
  }
  function fanCount(creatorId) { return db.prepare('SELECT COUNT(*) AS n FROM tg_fans WHERE creator_id = ?').get(String(creatorId)).n; }
  function fanUrl(creatorId) {
    if (!botUser || !CREATOR_RE.test(String(creatorId || ''))) return null;
    return 'https://t.me/' + botUser + '?start=f_' + creatorId;
  }

  function say(chatId, text, url, photo, button) {
    var markup = url ? { inline_keyboard: [[{ text: button || '▶ Watch live', url: url }]] } : null;
    if (photo) {
      // A photo post: the text is its caption (Telegram allows 1,024 characters).
      return callForm('sendPhoto', { chat_id: String(chatId), caption: String(text || '').slice(0, 1024), reply_markup: markup },
        { field: 'photo', bytes: photo.bytes, mime: photo.mime });
    }
    var body = { chat_id: chatId, text: text, disable_web_page_preview: true };
    if (markup) body.reply_markup = markup;
    return call('sendMessage', body);
  }
  // Try again when Telegram says "too many requests" (it says how long to
  // wait, up to 30 s) or for a brief error on its side or the network. Not for
  // a blocked bot or a removed chat: those won't get better.
  function sayWithRetry(chatId, text, url, photo, button, tries) {
    tries = tries == null ? 2 : tries;
    return say(chatId, text, url, photo, button).catch(function(e) {
      var transient = e.status === 429 || !e.status || e.status >= 500;
      if (!transient || tries <= 0) throw e;
      var ms = e.status === 429 ? Math.min(30, Math.max(1, Number(e.retryAfter) || 3)) * 1000 : 2000;
      return wait(ms).then(function() { return sayWithRetry(chatId, text, url, photo, button, tries - 1); });
    });
  }

  // ── updates from Telegram ──
  function handleUpdate(u) {
    if (!u || typeof u !== 'object') return Promise.resolve();
    var mcm = u.my_chat_member;
    if (mcm && mcm.chat && mcm.new_chat_member && /^(left|kicked)$/.test(mcm.new_chat_member.status)) {
      var cid = String(mcm.chat.id);
      db.prepare('DELETE FROM tg_creator_chats WHERE chat_id = ?').run(cid);
      db.prepare('DELETE FROM tg_fans WHERE chat_id = ?').run(cid);
      return Promise.resolve();
    }
    var msg = u.message || u.channel_post;
    if (!msg || !msg.chat || typeof msg.text !== 'string') return Promise.resolve();
    var chat = msg.chat, text = msg.text.trim();
    var cmd = /^\/([a-z]+)(?:@([A-Za-z0-9_]+))?(?:\s+(\S+))?\s*$/.exec(text);
    if (!cmd) return Promise.resolve();
    if (cmd[2] && botUser && cmd[2].toLowerCase() !== botUser.toLowerCase()) return Promise.resolve(); // meant for another bot
    var name = cmd[1], arg = cmd[3] || '';

    if (chat.type === 'private') {
      if (name === 'stop') {
        var n = db.prepare('DELETE FROM tg_fans WHERE chat_id = ?').run(String(chat.id)).changes;
        return say(chat.id, n ? 'Done: no more live alerts from SeeWhy LIVE. You can turn them back on from any creator\u2019s live room.' : 'You weren\u2019t getting any alerts.').catch(function() {});
      }
      if (name === 'start' && /^f_[A-Za-z0-9_-]{1,60}$/.test(arg)) {
        var creatorId = arg.slice(2);
        var count = db.prepare('SELECT COUNT(*) AS n FROM tg_fans WHERE chat_id = ?').get(String(chat.id)).n;
        if (count >= MAX_FOLLOWS_PER_CHAT) return say(chat.id, 'You already get alerts from ' + MAX_FOLLOWS_PER_CHAT + ' creators, the most we allow.').catch(function() {});
        db.prepare('INSERT OR IGNORE INTO tg_fans (chat_id, creator_id, created_at) VALUES (?, ?, ?)').run(String(chat.id), creatorId, now());
        return nameOf(creatorId).catch(function() { return null; }).then(function(nm) {
          return say(chat.id, '🔔 You\u2019ll get a message here when ' + (plain(nm, 40) || 'this creator') + ' goes live on SeeWhy LIVE.\n\nSend /stop any time to stop all alerts.');
        }).catch(function() {});
      }
      if (name === 'start' || name === 'help') return say(chat.id, 'This is the SeeWhy LIVE bot. Tap \u201cTelegram alerts\u201d in a creator\u2019s live room to hear when they go live. Send /stop to stop all alerts.').catch(function() {});
      return Promise.resolve();
    }

    // Groups and channels: "/connect CODE" (or the startgroup deep link's "/start CODE").
    if ((name === 'connect' || name === 'start') && arg) {
      // In a group only its admins may connect it (channels: only admins can post).
      var adminCheck = chat.type === 'channel' ? Promise.resolve(true)
        : (msg.from && msg.from.id ? call('getChatMember', { chat_id: chat.id, user_id: msg.from.id }).then(function(m) { return !!m && (m.status === 'creator' || m.status === 'administrator'); }, function() { return false; }) : Promise.resolve(false));
      return adminCheck.then(function(isAdmin) {
        if (!isAdmin) return say(chat.id, 'Only an admin of this group can connect it to SeeWhy LIVE.').catch(function() {});
        return connect(chat, msg, arg);
      });
    }
    return Promise.resolve();
  }

  function connect(chat, msg, arg) {
    {
      var who = takeCode(arg);
      if (!who) return say(chat.id, 'That code didn\u2019t work or has expired. Get a new one in SeeWhy LIVE: Settings \u2192 Telegram & WhatsApp.').catch(function() {});
      var r = linkChat(who, chat);
      if (chat.type === 'channel' && msg.message_id) call('deleteMessage', { chat_id: chat.id, message_id: msg.message_id }).catch(function() {});
      if (!r.ok) return say(chat.id, 'This creator already has ' + MAX_CHATS + ' Telegram chats connected. Remove one in SeeWhy LIVE first.').catch(function() {});
      return say(chat.id, '✅ Connected to SeeWhy LIVE. When the show goes live, a message with a Watch button will be posted here.').catch(function() {});
    }
  }

  // ── going live ──
  function message(info) {
    var who = plain(info.hostName, 40) || 'A creator';
    var title = plain(info.title, 120);
    return '🔴 ' + who + ' is live on SeeWhy LIVE' + (title ? '\n\n' + title : '');
  }
  function sendAll(targets, text, url, onGone, photo, button) {
    var sent = 0, failed = 0, i = 0;
    return new Promise(function(resolve) {
      function next() {
        if (i >= targets.length) return resolve({ sent: sent, failed: failed });
        var batch = targets.slice(i, i + SEND_PER_SEC); i += SEND_PER_SEC;
        Promise.all(batch.map(function(t) {
          return sayWithRetry(t, text, url, photo, button).then(function() { sent++; }, function(e) {
            failed++;
            if (e.status === 403 || e.status === 400) onGone(t);   // blocked the bot, left, or chat gone
          });
        })).then(function() { if (i < targets.length) setTimeout(next, 1000); else next(); });
      }
      next();
    });
  }
  // { hostName, title, url } → { sent, failed } or { skipped }
  function announce(creatorId, info, opts) {
    opts = opts || {};
    if (!ready()) return Promise.resolve({ skipped: 'not_configured' });
    var key = String(creatorId);
    if (!opts.force && lastAnnounce.has(key) && now() - lastAnnounce.get(key) < ANNOUNCE_COOLDOWN_MS) return Promise.resolve({ skipped: 'cooldown' });
    lastAnnounce.set(key, now());
    var chatIds = chats(key).map(function(c) { return c.id; });
    var fanIds = opts.chatsOnly ? [] : db.prepare('SELECT chat_id FROM tg_fans WHERE creator_id = ? LIMIT 20000').all(key).map(function(r) { return r.chat_id; });
    var targets = chatIds.concat(fanIds.filter(function(f) { return chatIds.indexOf(f) < 0; }));
    return sendAll(targets, opts.text || message(info), info.url, function(t) {
      db.prepare('DELETE FROM tg_fans WHERE chat_id = ? AND creator_id = ?').run(String(t), key);
    }, opts.photo || null, opts.button || null);
  }
  function testPost(creatorId, info) {
    return announce(creatorId, info, { force: true, chatsOnly: true, text: '✅ Test from SeeWhy LIVE: your live alerts will look like the next one.\n\n' + message(info) });
  }

  return {
    configured: configured, ready: ready, botName: function() { return botUser; },
    webhookSecret: webhookSecret, verify: verify, start: start, handleUpdate: handleUpdate,
    newCode: newCode, chats: chats, unlinkChat: unlinkChat, fanCount: fanCount, fanUrl: fanUrl,
    announce: announce, testPost: testPost, message: message,
    savePhoto: savePhoto, getPhoto: getPhoto, deletePhoto: deletePhoto, purgeUser: purgeUser, sayWithRetry: sayWithRetry,
  };
}

module.exports = { create: create, MAX_CHATS: MAX_CHATS, ANNOUNCE_COOLDOWN_MS: ANNOUNCE_COOLDOWN_MS, PHOTO_MAX_BYTES: PHOTO_MAX_BYTES, PHOTOS_PER_CREATOR: PHOTOS_PER_CREATOR, photoMime: photoMime };
