'use strict';
// 🖼 Room link with picture. A room's share link (/api/r/<room>) answers
// link-preview bots (WhatsApp, iMessage, X, Telegram, Facebook…) with a card:
// the room's title, its host and a picture, then sends people straight on to
// the room. The picture is the host's own "link picture" if they've picked
// one (made for sharing, so it's public), otherwise the site's default card.
// Private rooms get the plain site card: no title, no host, no picture of theirs.

var crypto = require('crypto');
var photoMime = require('./telegramBot').photoMime;

var MAX_BYTES = 2 * 1024 * 1024;

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function plain(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }

function create(deps) {
  var db = deps.db, now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS room_link_pics (user_id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL, etag TEXT NOT NULL, updated_at INTEGER NOT NULL)');

  function setPicture(userId, buf) {
    var mime = photoMime(buf);
    if (!mime) return { ok: false, error: 'Pick a JPEG or PNG photo' };
    if (buf.length > MAX_BYTES) return { ok: false, error: 'That photo is over 2 MB' };
    var etag = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
    db.prepare('INSERT INTO room_link_pics (user_id, mime, bytes, etag, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, etag = excluded.etag, updated_at = excluded.updated_at')
      .run(String(userId), mime, buf, etag, now());
    return { ok: true, etag: etag };
  }
  function picture(userId) {
    if (!userId) return null;
    var r = db.prepare('SELECT mime, bytes, etag FROM room_link_pics WHERE user_id = ?').get(String(userId));
    return r ? { mime: r.mime, bytes: r.bytes, etag: r.etag } : null;
  }
  function clearPicture(userId) { return db.prepare('DELETE FROM room_link_pics WHERE user_id = ?').run(String(userId)).changes > 0; }

  // info: { roomId, private, live, title, hostName, pictureUrl, roomUrl, siteName, defaultImage, cardUrl }
  function text(info) {
    if (info.private) return { title: info.siteName, desc: 'You\u2019re invited to a live room.' };
    var who = plain(info.hostName, 40);
    var title = plain(info.title, 100);
    var head = info.live ? '🔴 ' + (who ? who + ' is live' : 'Live now') + (title ? ': ' + title : '') : (title || (who ? who + '\u2019s live room' : 'A live room')) + ' on ' + info.siteName;
    var desc = info.live ? 'Tap to watch and chat live on ' + info.siteName + '.' : 'Tap to open the room' + (who ? ' and see when ' + who + ' goes live' : '') + '.';
    return { title: head, desc: desc };
  }
  function page(info) {
    var t = text(info);
    var img = (!info.private && info.pictureUrl) || info.defaultImage;
    var to = info.roomUrl;
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + esc(t.title) + '</title>' +
      '<meta name="robots" content="noindex">' +
      '<meta property="og:type" content="website">' +
      '<meta property="og:site_name" content="' + esc(info.siteName) + '">' +
      '<meta property="og:title" content="' + esc(t.title) + '">' +
      '<meta property="og:description" content="' + esc(t.desc) + '">' +
      '<meta property="og:url" content="' + esc(info.cardUrl) + '">' +
      '<meta property="og:image" content="' + esc(img) + '">' +
      '<meta property="og:image:alt" content="' + esc(t.title) + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      '<meta name="twitter:title" content="' + esc(t.title) + '">' +
      '<meta name="twitter:description" content="' + esc(t.desc) + '">' +
      '<meta name="twitter:image" content="' + esc(img) + '">' +
      '<meta http-equiv="refresh" content="0;url=' + esc(to) + '">' +
      '<link rel="canonical" href="' + esc(to) + '">' +
      '</head><body style="background:#0b0b0f;color:#eee;font-family:system-ui,sans-serif;text-align:center;padding:40px">' +
      '<p>Opening the room\u2026 <a style="color:#f5c542" href="' + esc(to) + '">Tap here</a> if nothing happens.</p>' +
      '<script>location.replace(' + JSON.stringify(to).replace(/</g, '\\u003c') + ');</script>' +
      '</body></html>';
  }

  return { setPicture: setPicture, picture: picture, clearPicture: clearPicture, page: page, text: text, purgeUser: clearPicture, MAX_BYTES: MAX_BYTES };
}

module.exports = { create: create, esc: esc };
