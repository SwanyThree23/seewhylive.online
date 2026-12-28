'use strict';
// 💬 A creator's WhatsApp and Telegram communities: one WhatsApp link
// (a Channel or a group invite) and one Telegram link (a channel, group or
// invite). Shown to viewers in the creator's live room so fans can join.
// Only real WhatsApp / Telegram addresses are accepted.

function ensureSchema(db) {
  db.exec('CREATE TABLE IF NOT EXISTS creator_messengers (creator_id TEXT PRIMARY KEY, whatsapp TEXT, telegram TEXT, updated_at INTEGER NOT NULL)');
}

function parse(raw) {
  var s = String(raw || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (s.length > 200 || /[\s\u0000-\u001f]/.test(s)) return false;
  try { var u = new URL(s); } catch (e) { return false; }
  if (u.username || u.password || u.port) return false;
  return u;
}

// WhatsApp Channel (whatsapp.com/channel/<id>) or group invite (chat.whatsapp.com/<code>).
// '' → null (clear); bad → false.
function cleanWhatsApp(raw) {
  var u = parse(raw);
  if (u === null || u === false) return u;
  var host = u.hostname.toLowerCase();
  var m;
  if ((host === 'whatsapp.com' || host === 'www.whatsapp.com') && (m = /^\/channel\/([A-Za-z0-9]{10,40})\/?$/.exec(u.pathname))) return 'https://whatsapp.com/channel/' + m[1];
  if (host === 'chat.whatsapp.com' && (m = /^\/(?:invite\/)?([A-Za-z0-9]{10,40})\/?$/.exec(u.pathname))) return 'https://chat.whatsapp.com/' + m[1];
  return false;
}

// Telegram: @name, t.me/name, t.me/+invite, t.me/joinchat/invite (telegram.me too).
function cleanTelegram(raw) {
  var s = String(raw || '').trim();
  if (/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(s)) return 'https://t.me/' + s.slice(1);
  var u = parse(s);
  if (u === null || u === false) return u;
  var host = u.hostname.toLowerCase();
  if (host !== 't.me' && host !== 'telegram.me' && host !== 'www.t.me' && host !== 'www.telegram.me') return false;
  var p = u.pathname.replace(/\/+$/, '');
  var m;
  if ((m = /^\/([A-Za-z][A-Za-z0-9_]{4,31})$/.exec(p))) return 'https://t.me/' + m[1];
  if ((m = /^\/\+([A-Za-z0-9_-]{10,40})$/.exec(p))) return 'https://t.me/+' + m[1];
  if ((m = /^\/joinchat\/([A-Za-z0-9_-]{10,40})$/.exec(p))) return 'https://t.me/+' + m[1];
  return false;
}

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  ensureSchema(db);
  function get(creatorId) {
    var r = db.prepare('SELECT whatsapp, telegram FROM creator_messengers WHERE creator_id = ?').get(String(creatorId || ''));
    return { whatsapp: (r && r.whatsapp) || null, telegram: (r && r.telegram) || null };
  }
  // { whatsapp?, telegram? }: a key left out is kept; '' clears it.
  function save(creatorId, body) {
    body = body || {};
    var cur = get(creatorId);
    var next = { whatsapp: cur.whatsapp, telegram: cur.telegram };
    if ('whatsapp' in body) {
      var w = cleanWhatsApp(body.whatsapp);
      if (w === false) return { ok: false, field: 'whatsapp', error: 'Use your WhatsApp Channel link (whatsapp.com/channel/…) or a group invite (chat.whatsapp.com/…)' };
      next.whatsapp = w;
    }
    if ('telegram' in body) {
      var t = cleanTelegram(body.telegram);
      if (t === false) return { ok: false, field: 'telegram', error: 'Use your Telegram link (t.me/yourchannel, t.me/+invite) or @name' };
      next.telegram = t;
    }
    if (!next.whatsapp && !next.telegram) db.prepare('DELETE FROM creator_messengers WHERE creator_id = ?').run(String(creatorId));
    else db.prepare('INSERT INTO creator_messengers (creator_id, whatsapp, telegram, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(creator_id) DO UPDATE SET whatsapp = excluded.whatsapp, telegram = excluded.telegram, updated_at = excluded.updated_at')
      .run(String(creatorId), next.whatsapp, next.telegram, now());
    return { ok: true, links: next };
  }
  return { get: get, save: save };
}

module.exports = { create: create, cleanWhatsApp: cleanWhatsApp, cleanTelegram: cleanTelegram };
