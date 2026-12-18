'use strict';
// Chat replies: the client sends only the id of the message it answers. The
// quote (who said it and a short excerpt) is always read back from this room's
// own chat history, so nobody can put words in someone else's mouth.

var ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var MAX_EXCERPT = 90;

function cleanId(v) {
  var s = typeof v === 'string' ? v.trim() : '';
  return ID_RE.test(s) ? s : '';
}

function excerpt(text) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= MAX_EXCERPT) return t;
  return t.slice(0, MAX_EXCERPT - 1).replace(/\s+\S*$/, '') + '…';
}

function shape(row) {
  if (!row) return null;
  return { id: row.id, username: String(row.username || 'Guest').slice(0, 40), text: excerpt(row.message) };
}

// The message being answered, or null when it is not in this room.
function resolve(db, roomId, replyToId) {
  var id = cleanId(replyToId);
  if (!id || !roomId) return null;
  try {
    return shape(db.prepare('SELECT id, username, message FROM chat_history WHERE id = ? AND room_id = ?').get(id, roomId));
  } catch (e) { return null; }
}

// Attach quotes to a page of history rows that carry reply_to.
function attach(db, roomId, rows) {
  var ids = [];
  rows.forEach(function (r) { if (r.reply_to && ids.indexOf(r.reply_to) < 0) ids.push(r.reply_to); });
  var byId = {};
  if (ids.length) {
    try {
      var q = db.prepare('SELECT id, username, message FROM chat_history WHERE room_id = ? AND id IN (' + ids.map(function () { return '?'; }).join(',') + ')');
      q.all.apply(q, [roomId].concat(ids)).forEach(function (r) { byId[r.id] = shape(r); });
    } catch (e) { /* history without quotes is fine */ }
  }
  return rows.map(function (r) {
    var out = Object.assign({}, r);
    delete out.reply_to;
    if (r.reply_to && byId[r.reply_to]) out.replyTo = byId[r.reply_to];
    return out;
  });
}

module.exports = { cleanId: cleanId, excerpt: excerpt, resolve: resolve, attach: attach, MAX_EXCERPT: MAX_EXCERPT };
