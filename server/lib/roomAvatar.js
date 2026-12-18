'use strict';
// The avatar people see next to someone in a live room: the emoji they chose
// in Settings (user_profiles.avatar_emoji). The server looks it up from the
// account, so nobody can show up with someone else's face. Emoji only: no
// letters, digits, markup or links.

var MAX_LEN = 16; // a flag or a family emoji is several code points

function clean(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s || s.length > MAX_LEN) return null;
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)) return null;
  if (/[\p{L}\p{N}<>&"'`\\/\s]/u.test(s.replace(/\uFE0F|\u200D/g, ''))) return null;
  return s;
}

// db: better-sqlite3. Returns the cleaned emoji or null (signed-out, no profile).
function lookup(db, userId) {
  if (!db || !userId || String(userId).startsWith('anon')) return null;
  try {
    var row = db.prepare('SELECT avatar_emoji FROM user_profiles WHERE user_id = ?').get(String(userId));
    return row ? clean(row.avatar_emoji) : null;
  } catch (e) { return null; }
}

module.exports = { clean: clean, lookup: lookup };
