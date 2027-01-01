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
var FIXES_PER_COMIC = 3;  // one-panel fixes per comic version
var FIX_NOTE_MAX = 200;
var MAX_VERSIONS = 3;     // earlier versions kept to go back to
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
// Style card: fine-tune dials on top of the main style, plus an optional
// subtle "guest" style. Every value is from these fixed lists.
var DIALS = {
  lines:   { none: 'no outlines', thin: 'thin, clean outlines', thick: 'thick, bold outlines' },
  colours: { full: 'a full, rich colour palette', limited: 'a limited palette of three or four colours', mono: 'only black, white and one accent colour' },
  light:   { soft: 'soft, even light', dramatic: 'dramatic side light with strong shadows', glow: 'glowing neon light with a soft bloom' },
  texture: { smooth: 'smooth, clean surfaces', paper: 'a papery, printed texture', grain: 'a fine film-grain texture' }
};
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
// A clean style card from anything sent: only known dials and values.
function cardOf(raw, mainStyle) {
  var out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(DIALS).forEach(function(d) { var v = String(raw[d] || ''); if (has(DIALS[d], v)) out[d] = v; });
  var g = String(raw.guest || '');
  if (has(STYLES, g) && g !== styleOf(mainStyle)) out.guest = g;
  return out;
}
function promptFor(style, scene, card) {
  var c = cardOf(card, style);
  var dials = Object.keys(DIALS).filter(function(d) { return c[d]; }).map(function(d) { return DIALS[d][c[d]]; });
  return 'A single comic book panel in ' + STYLES[styleOf(style)] +
    (dials.length ? ', with ' + dials.join(', ') : '') +
    (c.guest ? ', and a subtle touch of ' + STYLES[c.guest] : '') + '. ' +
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
  try { db.exec('ALTER TABLE comic_art ADD COLUMN partial INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* already there */ }
  try { db.exec('ALTER TABLE comic_art ADD COLUMN fixes INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* already there */ }
  db.exec('CREATE TABLE IF NOT EXISTS comic_art_versions (remix_id TEXT NOT NULL, v INTEGER NOT NULL, files TEXT NOT NULL, style TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (remix_id, v))');
  try { db.exec("ALTER TABLE comic_art ADD COLUMN card TEXT NOT NULL DEFAULT '{}'"); } catch (e) { /* already there */ }
  try { db.exec("ALTER TABLE comic_art_versions ADD COLUMN card TEXT NOT NULL DEFAULT '{}'"); } catch (e) { /* already there */ }
  function parseCard(t, st) { try { return cardOf(JSON.parse(t || '{}'), st); } catch (e) { return {}; } }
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

  function record(remixId) {
    var r = db.prepare('SELECT * FROM comic_art WHERE remix_id = ?').get(String(remixId));
    if (!r) return null;
    var files = []; try { files = JSON.parse(r.files); } catch (e) { files = []; }
    return { files: files, style: styleOf(r.style), card: parseCard(r.card, r.style), partial: !!r.partial, fixes: r.fixes || 0, created_at: r.created_at };
  }
  function save(remixId, userId, rec) {
    db.prepare('INSERT OR REPLACE INTO comic_art (remix_id, host_user_id, files, created_at, style, partial, fixes, card) VALUES (?,?,?,?,?,?,?,?)')
      .run(String(remixId), String(userId), JSON.stringify(rec.files), rec.created_at || now(), rec.style, rec.partial ? 1 : 0, rec.fixes || 0, JSON.stringify(cardOf(rec.card, rec.style)));
  }
  // Earlier versions, newest first: { v, files, style, at }.
  function versionsOf(remixId) {
    return db.prepare('SELECT v, files, style, card, created_at FROM comic_art_versions WHERE remix_id = ? ORDER BY v DESC').all(String(remixId)).map(function(r) {
      var f = []; try { f = JSON.parse(r.files); } catch (e) { f = []; }
      return { v: r.v, files: f, style: styleOf(r.style), card: parseCard(r.card, r.style), at: r.created_at };
    });
  }
  // Deletes picture files of this comic that no version uses any more.
  function sweep(remixId, candidates) {
    var used = {};
    var cur = record(remixId);
    if (cur) cur.files.forEach(function(f) { if (f) used[f] = 1; });
    versionsOf(remixId).forEach(function(v) { v.files.forEach(function(f) { if (f) used[f] = 1; }); });
    candidates.forEach(function(f) { if (f && !used[f]) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* gone */ } } });
  }
  // Keeps the current pictures as an earlier version (at most MAX_VERSIONS).
  function archive(remixId, cur) {
    if (!cur || !cur.files.some(Boolean)) return;
    var top = db.prepare('SELECT MAX(v) AS v FROM comic_art_versions WHERE remix_id = ?').get(String(remixId));
    db.prepare('INSERT INTO comic_art_versions (remix_id, v, files, style, created_at, card) VALUES (?,?,?,?,?,?)')
      .run(String(remixId), ((top && top.v) || 0) + 1, JSON.stringify(cur.files), cur.style, cur.created_at || now(), JSON.stringify(cur.card || {}));
    var old = versionsOf(remixId).slice(MAX_VERSIONS);
    old.forEach(function(o) { db.prepare('DELETE FROM comic_art_versions WHERE remix_id = ? AND v = ?').run(String(remixId), o.v); });
    old.forEach(function(o) { sweep(remixId, o.files); });
  }

  // What the card needs: can this creator draw, how many today, which panels have pictures.
  function status(userId, remixId) {
    storyboard(userId, remixId);
    var per = deps.perDay(userId) || 0;
    var used = usedToday(userId);
    var rec = record(remixId);
    return { ready: !!draw(), premium: per > 0, perDay: per, usedToday: used, freesAt: used ? frees(userId) : null,
      maxPanels: MAX_PANELS, styles: Object.keys(STYLES), style: rec ? rec.style : null, card: rec ? rec.card : null,
      dials: Object.keys(DIALS).reduce(function(o, d) { o[d] = Object.keys(DIALS[d]); return o; }, {}),
      partial: rec ? rec.partial : false, fixesLeft: rec ? Math.max(0, FIXES_PER_COMIC - rec.fixes) : FIXES_PER_COMIC,
      versions: versionsOf(remixId).map(function(v) { return { v: v.v, style: v.style, card: v.card, at: v.at, panels: v.files.filter(Boolean).length }; }),
      rev: rec ? rec.created_at : 0,
      drawing: busy.has(String(remixId)), panels: rec ? rec.files.map(function(f) { return !!f; }) : [] };
  }

  function guard(userId, r) {
    var per = deps.perDay(userId) || 0;
    if (!per) throw err(402, 'Drawing the pictures is a Premium feature: Pro and Studio plans.', { upgrade: true });
    if (!draw()) throw err(503, 'Pictures are not switched on for this server yet (OPENAI_API_KEY).');
    if (busy.has(r.id)) throw err(409, 'Already drawing this comic. It takes about a minute.');
    return per;
  }
  // Draws the given panel numbers (0-based) into files; returns how many were refused.
  // A storyboard made in a story bible series: every panel repeats the cast's looks.
  function seriesLooks(r) {
    if (!deps.bible || !r || !r.opts) return '';
    try { var o = JSON.parse(r.opts); return o && o.bibleId ? deps.bible.looks(o.bibleId) : ''; } catch (e) { return ''; }
  }
  async function drawPanels(r, prompts, which, style, files, stamp, extra, card) {
    fs.mkdirSync(dir, { recursive: true });
    var refused = 0;
    for (var i = 0; i < which.length; i += 3) {
      await Promise.all(which.slice(i, i + 3).map(function(n) {
        return draw()(promptFor(style, prompts[n] + (extra || '') + seriesLooks(r), card)).then(function(png) {
          var file = 'comic-' + r.id + '-' + style + '-' + stamp + '-' + (n + 1) + '.png';
          fs.writeFileSync(path.join(dir, file), png);
          files[n] = file;
        }, function(e) { refused++; logger.warn('[comic] panel ' + (n + 1) + ' of ' + r.id.slice(0, 8) + ' not drawn: ' + e.message); });
      }));
    }
    return refused;
  }

  // opts: { style, redraw, preview }.
  // - preview: draw panel 1 only, to check the look before the rest. It uses
  //   one comic from the day; drawing the rest of that comic afterwards is free.
  // - redraw: start again (another style). Uses one comic; the current
  //   pictures are kept as an earlier version.
  async function drawAll(userId, remixId, opts) {
    opts = opts || {};
    var r = storyboard(userId, remixId);
    var per = guard(userId, r);
    var prompts = panelPrompts(r.output);
    if (!prompts.length) throw err(400, 'This storyboard has no picture prompts to draw.');
    var cur = record(r.id);
    var has = cur && cur.files.some(Boolean);
    // The rest of a previewed comic, in its style: free.
    if (has && cur.partial && !opts.redraw && !opts.preview) {
      busy.add(r.id);
      try {
        var files0 = prompts.map(function(_, n) { return cur.files[n] || null; });
        var todo = []; files0.forEach(function(f, n) { if (!f) todo.push(n); });
        await drawPanels(r, prompts, todo, cur.style, files0, now(), '', cur.card);
        save(r.id, userId, { files: files0, style: cur.style, card: cur.card, partial: false, fixes: cur.fixes, created_at: cur.created_at });
        return status(userId, r.id);
      } finally { busy.delete(r.id); }
    }
    if (has && !opts.redraw) return status(userId, r.id);
    if (usedToday(userId) >= per) throw err(429, 'You\u2019ve drawn ' + per + ' comic' + (per === 1 ? '' : 's') + ' today, your plan\u2019s limit. Try again tomorrow.');
    var style = styleOf(opts.style);
    var card = cardOf(opts.card, style);
    busy.add(r.id);
    var useAt = now();
    db.prepare('INSERT INTO comic_art_uses (host_user_id, at) VALUES (?, ?)').run(String(userId), useAt);
    try {
      var files = new Array(prompts.length).fill(null);
      var which = opts.preview ? [0] : prompts.map(function(_, n) { return n; });
      var refused = await drawPanels(r, prompts, which, style, files, useAt, '', card);
      if (!files.some(Boolean)) {
        // Nothing drawn: this one doesn't count toward the day.
        db.prepare('DELETE FROM comic_art_uses WHERE host_user_id = ? AND at = ?').run(String(userId), useAt);
        throw err(502, 'The picture service turned down these panels. Try making the storyboard again.');
      }
      archive(r.id, cur);
      save(r.id, userId, { files: files, style: style, card: card, partial: !!opts.preview && prompts.length > 1, fixes: 0, created_at: now() });
      logger.info('[comic] drew ' + (which.length - refused) + '/' + which.length + ' panels for ' + r.id.slice(0, 8));
      return status(userId, r.id);
    } finally { busy.delete(r.id); }
  }

  // Redraws one panel with the creator's note ("make the jacket deep red"),
  // keeping its scene, style and the other panels. A few per comic, free.
  async function fixPanel(userId, remixId, n, note) {
    var r = storyboard(userId, remixId);
    guard(userId, r);
    var cur = record(r.id);
    var i = parseInt(n, 10) - 1;
    var prompts = panelPrompts(r.output);
    if (!cur || !(i >= 0 && i < prompts.length) || !cur.files[i]) throw err(404, 'Draw this panel first.');
    var nt = String(note || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, FIX_NOTE_MAX);
    if (nt.length < 3) throw err(400, 'Say what to change, for example: make the jacket deep red.');
    if (cur.fixes >= FIXES_PER_COMIC) throw err(429, 'You\u2019ve used the ' + FIXES_PER_COMIC + ' fixes for this comic. Redraw it to start again.');
    busy.add(r.id);
    try {
      var files = cur.files.slice();
      var stamp = now();
      await drawPanels(r, prompts, [i], cur.style, files, stamp + '-fix',
        ' Change only this: ' + nt + '. Keep the same characters, setting, colours and composition otherwise.', cur.card);
      if (files[i] === cur.files[i]) throw err(502, 'The picture service turned down this change. Try saying it another way.');
      archive(r.id, cur);
      save(r.id, userId, { files: files, style: cur.style, card: cur.card, partial: cur.partial, fixes: cur.fixes + 1, created_at: stamp });
      return status(userId, r.id);
    } finally { busy.delete(r.id); }
  }

  // Goes back to an earlier version; the current one becomes a version too.
  function restore(userId, remixId, v) {
    var r = storyboard(userId, remixId);
    if (busy.has(r.id)) throw err(409, 'Wait until the drawing finishes.');
    var ver = versionsOf(r.id).filter(function(x) { return x.v === parseInt(v, 10); })[0];
    if (!ver) throw err(404, 'That version is gone.');
    var cur = record(r.id);
    db.prepare('DELETE FROM comic_art_versions WHERE remix_id = ? AND v = ?').run(r.id, ver.v);
    archive(r.id, cur);
    // Going back never gives fixes back, and never reopens a free "draw the rest"
    // (both would let someone draw over and over without using a comic).
    save(r.id, userId, { files: ver.files, style: ver.style, card: ver.card, partial: false, fixes: cur ? cur.fixes : FIXES_PER_COMIC, created_at: ver.at });
    return status(userId, r.id);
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
    var ids = db.prepare('SELECT remix_id FROM comic_art WHERE host_user_id = ?').all(String(userId)).map(function(r) { return r.remix_id; });
    removeFiles(db.prepare('SELECT files FROM comic_art WHERE host_user_id = ?').all(String(userId)));
    ids.forEach(function(id) { removeFiles(db.prepare('SELECT files FROM comic_art_versions WHERE remix_id = ?').all(id)); db.prepare('DELETE FROM comic_art_versions WHERE remix_id = ?').run(id); });
    db.prepare('DELETE FROM comic_art WHERE host_user_id = ?').run(String(userId));
    db.prepare('DELETE FROM comic_art_uses WHERE host_user_id = ?').run(String(userId));
  }

  return { status: status, drawAll: drawAll, fixPanel: fixPanel, restore: restore, panelPath: panelPath, purgeUser: purgeUser, usedToday: usedToday };
}

module.exports = { create: create, panelPrompts: panelPrompts, STYLE: STYLE, STYLES: STYLES, promptFor: promptFor, cardOf: cardOf, DIALS: DIALS, MAX_PANELS: MAX_PANELS, FIXES_PER_COMIC: FIXES_PER_COMIC, MAX_VERSIONS: MAX_VERSIONS };
