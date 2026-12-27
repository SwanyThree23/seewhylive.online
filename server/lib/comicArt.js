'use strict';
/*
 * Premium: draw a Remix Studio comic storyboard's panels as pictures.
 *
 * - Pro and Studio plans only, with a daily cap (billing limits
 *   comicsPerDay). Always gated by the real plan, even when plan
 *   enforcement is off, because every picture costs money.
 * - Uses the server's image service (OpenAI Images with OPENAI_API_KEY,
 *   the same key as the voices): no new vendor.
 * - Each panel's "Picture prompt" (people described by role and look,
 *   never by real name) is drawn with no lettering; the captions and
 *   speech bubbles stay as text on top, so they're always readable.
 * - Pictures are private to the creator, served only to their account.
 */
var fs = require('fs');
var path = require('path');

var MAX_PANELS = 6;
// Picture styles the creator picks from (the app shows a small preview of each).
// Plain descriptions of a look, never a named artist, studio or series.
var STYLES = {
  bold:       'a clean, bold comic art style with clear outlines and flat colours',
  manga:      'a black-and-white ink style with screentone shading and expressive linework',
  watercolor: 'a soft watercolour storybook style with gentle washes of colour',
  retro:      'a retro pop-art comic style with halftone dots and bright primary colours',
  noir:       'a high-contrast black-and-white style with deep shadows and dramatic lighting'
};
var DEFAULT_STYLE = 'bold';
function styleOf(s) { return Object.prototype.hasOwnProperty.call(STYLES, s) ? s : DEFAULT_STYLE; }
function promptFor(style, scene) {
  return 'A single comic book panel in ' + STYLES[styleOf(style)] + '. ' +
    'Do not draw any text, letters, words, captions, speech bubbles, logos or watermarks. ' +
    'Do not depict any real or famous person; people are ordinary invented characters. Scene: ' + scene;
}
var STYLE = promptFor(DEFAULT_STYLE, '');

// The picture prompts of a storyboard (lib/showRemix.js KINDS.storyboard), in panel order.
function panelPrompts(text) {
  var out = [];
  String(text || '').split('\n').forEach(function(raw) {
    var l = raw.replace(/\*\*|__/g, '').replace(/^\s*[*_]+|[*_]+\s*$/g, '').trim(); // markdown bold, e.g. **Picture prompt:**
    var m = /^picture prompt\s*:\s*(.+)$/i.exec(l);
    if (m && out.length < MAX_PANELS) out.push(m[1].replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 600));
  });
  return out;
}

/*
 * deps: db, remix (lib/showRemix instance), draw(prompt) → Promise<Buffer PNG>
 * or null when no image service, perDay(userId) → comics a day (0 = not on
 * this plan), dir, now, logger.
 */
function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var logger = deps.logger || { warn: function() {}, info: function() {} };
  var dir = deps.dir;
  db.exec('CREATE TABLE IF NOT EXISTS comic_art (remix_id TEXT PRIMARY KEY, host_user_id TEXT NOT NULL, files TEXT NOT NULL, created_at INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS comic_art_uses (host_user_id TEXT NOT NULL, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_comic_art_uses ON comic_art_uses (host_user_id, at)');
  try { db.exec("ALTER TABLE comic_art ADD COLUMN style TEXT NOT NULL DEFAULT 'bold'"); } catch (e) { /* already there */ }
  var busy = new Set();

  function err(status, msg, extra) { var e = new Error(msg); e.status = status; if (extra) Object.assign(e, extra); return e; }
  function draw() { return typeof deps.draw === 'function' ? deps.draw : null; }
  function usedToday(userId) {
    return db.prepare('SELECT COUNT(*) AS n FROM comic_art_uses WHERE host_user_id = ? AND at > ?').get(String(userId), now() - 86400000).n;
  }
  // When the oldest drawing of the last day stops counting (ms), or null.
  function frees(userId) {
    var r = db.prepare('SELECT MIN(at) AS at FROM comic_art_uses WHERE host_user_id = ? AND at > ?').get(String(userId), now() - 86400000);
    return r && r.at ? r.at + 86400000 : null;
  }
  function styleSaved(remixId) {
    var r = db.prepare('SELECT style FROM comic_art WHERE remix_id = ?').get(String(remixId));
    return r ? styleOf(r.style) : null;
  }
  function filesOf(remixId) {
    var r = db.prepare('SELECT files FROM comic_art WHERE remix_id = ?').get(String(remixId));
    try { return r ? JSON.parse(r.files) : []; } catch (e) { return []; }
  }
  function storyboard(userId, remixId) {
    var r = deps.remix.ownRemix(userId, remixId);
    if (r.kind !== 'storyboard') throw err(400, 'Only comic storyboards can be drawn.');
    return r;
  }

  // What the card needs: can this creator draw, how many today, which panels have pictures.
  function status(userId, remixId) {
    storyboard(userId, remixId);
    var per = deps.perDay(userId) || 0;
    var used = usedToday(userId);
    return { ready: !!draw(), premium: per > 0, perDay: per, usedToday: used, freesAt: used ? frees(userId) : null,
      maxPanels: MAX_PANELS, styles: Object.keys(STYLES), style: styleSaved(remixId),
      drawing: busy.has(String(remixId)), panels: filesOf(remixId).map(function(f) { return !!f; }) };
  }

  // opts: { style, redraw }. A redraw (another style) counts as another comic for the day.
  async function drawAll(userId, remixId, opts) {
    opts = opts || {};
    var style = styleOf(opts.style);
    var r = storyboard(userId, remixId);
    var per = deps.perDay(userId) || 0;
    if (!per) throw err(402, 'Drawing the pictures is a Premium feature: Pro and Studio plans.', { upgrade: true });
    if (!draw()) throw err(503, 'Pictures are not switched on for this server yet (OPENAI_API_KEY).');
    var old = filesOf(r.id);
    if (old.some(Boolean) && !opts.redraw) return status(userId, r.id);
    if (busy.has(r.id)) throw err(409, 'Already drawing this comic. It takes about a minute.');
    if (usedToday(userId) >= per) throw err(429, 'You\u2019ve drawn ' + per + ' comic' + (per === 1 ? '' : 's') + ' today, your plan\u2019s limit. Try again tomorrow.');
    var prompts = panelPrompts(r.output);
    if (!prompts.length) throw err(400, 'This storyboard has no picture prompts to draw.');
    busy.add(r.id);
    var useAt = now();
    db.prepare('INSERT INTO comic_art_uses (host_user_id, at) VALUES (?, ?)').run(String(userId), useAt);
    try {
      fs.mkdirSync(dir, { recursive: true });
      // Three at a time: about a minute for six panels.
      var files = new Array(prompts.length).fill(null);
      var refused = 0;
      for (var i = 0; i < prompts.length; i += 3) {
        await Promise.all(prompts.slice(i, i + 3).map(function(p, j) {
          var n = i + j;
          return draw()(promptFor(style, p)).then(function(png) {
            var file = 'comic-' + r.id + '-' + style + '-' + useAt + '-' + (n + 1) + '.png';
            fs.writeFileSync(path.join(dir, file), png);
            files[n] = file;
          }, function(e) { refused++; logger.warn('[comic] panel ' + (n + 1) + ' of ' + r.id.slice(0, 8) + ' not drawn: ' + e.message); });
        }));
      }
      if (!files.some(Boolean)) {
        // Nothing drawn: this one doesn't count toward the day.
        db.prepare('DELETE FROM comic_art_uses WHERE host_user_id = ? AND at = ?').run(String(userId), useAt);
        throw err(502, 'The picture service turned down these panels. Try making the storyboard again.');
      }
      db.prepare('INSERT OR REPLACE INTO comic_art (remix_id, host_user_id, files, created_at, style) VALUES (?,?,?,?,?)').run(r.id, String(userId), JSON.stringify(files), now(), style);
      // A redraw replaces the earlier pictures.
      removeFiles([{ files: JSON.stringify(old.filter(function(f) { return f && files.indexOf(f) < 0; })) }]);
      logger.info('[comic] drew ' + (files.length - refused) + '/' + files.length + ' panels for ' + r.id.slice(0, 8));
      return status(userId, r.id);
    } finally { busy.delete(r.id); }
  }

  function panelPath(userId, remixId, n) {
    storyboard(userId, remixId);
    var f = filesOf(remixId)[parseInt(n, 10) - 1];
    if (!f) throw err(404, 'No picture for this panel.');
    return path.join(dir, f);
  }

  function removeFiles(rows) {
    rows.forEach(function(r) {
      var fl = []; try { fl = JSON.parse(r.files); } catch (e) { /* none */ }
      fl.forEach(function(f) { if (f) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* gone */ } } });
    });
  }
  function purgeUser(userId) {
    removeFiles(db.prepare('SELECT files FROM comic_art WHERE host_user_id = ?').all(String(userId)));
    db.prepare('DELETE FROM comic_art WHERE host_user_id = ?').run(String(userId));
    db.prepare('DELETE FROM comic_art_uses WHERE host_user_id = ?').run(String(userId));
  }

  return { status: status, drawAll: drawAll, panelPath: panelPath, purgeUser: purgeUser, usedToday: usedToday };
}

module.exports = { create: create, panelPrompts: panelPrompts, STYLE: STYLE, STYLES: STYLES, promptFor: promptFor, MAX_PANELS: MAX_PANELS };
