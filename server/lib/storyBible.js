'use strict';
// Story bible for Mini drama and Comic storyboard (Remix Studio): a series with
// a fixed cast and fixed places, so every episode's people look the same,
// sound the same and stay in the same rooms.
//
// - Cast: name, look (what they look like, used for every picture), personality,
//   and a voice for drama audio (one of VOICES; the narrator keeps its own).
// - Places: name and look.
// - Making a Mini drama or a Comic storyboard "in a series" adds the bible to
//   the AI prompt (use these names, looks and places only) and numbers the
//   episode. Drama audio reads each character in their saved voice. Comic
//   pictures repeat each character's look in every panel.
// - Private to the creator. No AI is used except "Suggest from a show".
//
// create({ db, remix? (lib/showRemix instance, for suggest), now?, uuid? })

var crypto = require('crypto');

// The voices drama audio already uses (lib/showRemix.js DRAMA_VOICES); the narrator is separate.
var VOICES = ['nova', 'onyx', 'shimmer', 'echo', 'alloy'];
var VOICE_LABELS = { nova: 'Bright', onyx: 'Deep', shimmer: 'Soft', echo: 'Calm', alloy: 'Even' };
var MAX_BIBLES = 10, MAX_CAST = 8, MAX_PLACES = 8;

function err(status, message) { var e = new Error(message); e.status = status; return e; }
function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function nameOf(s) { return clean(s, 24).replace(/[^\p{L}\p{N} .'-]/gu, '').trim(); }

function create(deps) {
  var db = deps.db;
  var now = deps.now || function () { return Date.now(); };
  var uuid = deps.uuid || function () { return crypto.randomUUID(); };
  db.exec('CREATE TABLE IF NOT EXISTS story_bibles (id TEXT PRIMARY KEY, host_user_id TEXT NOT NULL, title TEXT NOT NULL, premise TEXT NOT NULL DEFAULT \'\', tone TEXT NOT NULL DEFAULT \'\',' +
    ' cast_json TEXT NOT NULL DEFAULT \'[]\', places_json TEXT NOT NULL DEFAULT \'[]\', episodes INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_story_bibles_host ON story_bibles(host_user_id, updated_at);');

  // "Suggest from a show" counts toward the same daily AI limit as Remix Studio.
  db.exec('CREATE TABLE IF NOT EXISTS story_bible_ai_uses (user_id TEXT NOT NULL, at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS idx_sb_uses ON story_bible_ai_uses(user_id, at);');
  if (deps.remix && deps.remix.addUse) deps.remix.addUse(function (u, since) { return db.prepare('SELECT COUNT(*) AS n FROM story_bible_ai_uses WHERE user_id = ? AND at > ?').get(u, since).n; });

  function castOf(list) {
    var seen = {}, used = {};
    var out = (Array.isArray(list) ? list : []).slice(0, MAX_CAST).map(function (c) {
      var name = nameOf(c && c.name);
      if (!name || seen[name.toUpperCase()]) return null;
      seen[name.toUpperCase()] = 1;
      var v = VOICES.indexOf(c.voice) !== -1 ? c.voice : '';
      return { name: name, look: clean(c.look, 300), personality: clean(c.personality, 200), voice: v };
    }).filter(Boolean);
    // Every character gets a voice; two characters never share one while voices are free.
    out.forEach(function (c) { if (c.voice && !used[c.voice]) used[c.voice] = 1; else c.voice = ''; });
    out.forEach(function (c) { if (!c.voice) { c.voice = VOICES.filter(function (v) { return !used[v]; })[0] || VOICES[0]; used[c.voice] = 1; } });
    return out;
  }
  function placesOf(list) {
    var seen = {};
    return (Array.isArray(list) ? list : []).slice(0, MAX_PLACES).map(function (p) {
      var name = clean(p && p.name, 40);
      if (!name || seen[name.toLowerCase()]) return null;
      seen[name.toLowerCase()] = 1;
      return { name: name, look: clean(p.look, 300) };
    }).filter(Boolean);
  }
  function view(r) {
    return { id: r.id, title: r.title, premise: r.premise, tone: r.tone, cast: JSON.parse(r.cast_json), places: JSON.parse(r.places_json),
      episodes: r.episodes, createdAt: r.created_at, updatedAt: r.updated_at };
  }
  function own(userId, id) {
    var r = db.prepare('SELECT * FROM story_bibles WHERE id = ? AND host_user_id = ?').get(String(id), String(userId));
    if (!r) throw err(404, 'Series not found.');
    return r;
  }
  function list(userId) {
    return db.prepare('SELECT * FROM story_bibles WHERE host_user_id = ? ORDER BY updated_at DESC').all(String(userId)).map(function (r) {
      var v = view(r); return { id: v.id, title: v.title, premise: v.premise, cast: v.cast.length, places: v.places.length, episodes: v.episodes, updatedAt: v.updatedAt };
    });
  }
  function get(userId, id) { return view(own(userId, id)); }
  function save(userId, o, id) {
    o = o || {};
    var title = clean(o.title, 80);
    if (!title) throw err(400, 'Name the series.');
    var cast = castOf(o.cast);
    if (!cast.length) throw err(400, 'Add at least one character.');
    var places = placesOf(o.places);
    var t = now();
    if (id) {
      var r = own(userId, id);
      db.prepare('UPDATE story_bibles SET title = ?, premise = ?, tone = ?, cast_json = ?, places_json = ?, updated_at = ? WHERE id = ?')
        .run(title, clean(o.premise, 400), clean(o.tone, 120), JSON.stringify(cast), JSON.stringify(places), t, r.id);
      return get(userId, r.id);
    }
    if (db.prepare('SELECT COUNT(*) AS n FROM story_bibles WHERE host_user_id = ?').get(String(userId)).n >= MAX_BIBLES) throw err(400, 'You can keep ' + MAX_BIBLES + ' series. Delete one first.');
    var nid = uuid();
    db.prepare('INSERT INTO story_bibles (id, host_user_id, title, premise, tone, cast_json, places_json, episodes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)')
      .run(nid, String(userId), title, clean(o.premise, 400), clean(o.tone, 120), JSON.stringify(cast), JSON.stringify(places), t, t);
    return get(userId, nid);
  }
  function remove(userId, id) { var r = own(userId, id); db.prepare('DELETE FROM story_bibles WHERE id = ?').run(r.id); }
  function purgeUser(userId) { db.prepare('DELETE FROM story_bibles WHERE host_user_id = ?').run(String(userId)); db.prepare('DELETE FROM story_bible_ai_uses WHERE user_id = ?').run(String(userId)); }

  // For lib/showRemix.js: the prompt block, and the next episode number.
  function forMake(userId, id, kind) {
    var b = get(userId, id);
    var cast = b.cast.map(function (c) { return '- ' + c.name.toUpperCase() + ': looks: ' + (c.look || 'not set') + (c.personality ? '; personality: ' + c.personality : ''); }).join('\n');
    var places = b.places.map(function (p) { return '- ' + p.name + ': ' + (p.look || 'not set'); }).join('\n');
    var block = '\n\nSTORY BIBLE (this is episode ' + (b.episodes + 1) + ' of the series "' + b.title + '"; keep everything consistent with it):\n' +
      (b.premise ? 'Premise: ' + b.premise + '\n' : '') + (b.tone ? 'Tone: ' + b.tone + '\n' : '') +
      'Characters (use these exact names; you may leave some out; add no other named characters):\n' + cast + '\n' +
      (places ? 'Places (set every scene in one of these, by name):\n' + places + '\n' : '') +
      (kind === 'storyboard' ? 'In every "Picture prompt", describe each character present with their exact look above, and the place with its look, so the pictures stay the same from panel to panel.\n'
        : 'Use the show for what happens in this episode; use the bible for who is in it and where.\n');
    return { block: block, episode: b.episodes + 1, title: b.title };
  }
  function countEpisode(id) { db.prepare('UPDATE story_bibles SET episodes = episodes + 1 WHERE id = ?').run(String(id)); }
  // Drama audio: CHARACTER NAME -> saved voice.
  function voices(id) {
    var r = db.prepare('SELECT cast_json FROM story_bibles WHERE id = ?').get(String(id));
    var m = {};
    if (r) JSON.parse(r.cast_json).forEach(function (c) { m[c.name.toUpperCase()] = c.voice; });
    return m;
  }
  // Comic pictures: the looks, added to every panel's picture prompt.
  function looks(id) {
    var r = db.prepare('SELECT cast_json, places_json FROM story_bibles WHERE id = ?').get(String(id));
    if (!r) return '';
    var c = JSON.parse(r.cast_json).filter(function (x) { return x.look; }).map(function (x) { return 'the ' + x.name + ' character: ' + x.look; });
    return c.length ? ' Keep these characters looking exactly the same as in the other panels: ' + c.join('; ') + '.' : '';
  }

  // "Suggest from a show": the AI proposes a cast and places from a transcript (the creator edits, then saves).
  async function suggest(userId, showId) {
    if (!deps.remix) throw err(503, 'Not available.');
    var row = deps.remix.ownShow(userId, showId);
    if (deps.remix.overLimit && deps.remix.overLimit(userId)) throw err(429, 'Daily limit reached. Try again tomorrow.');
    var text = deps.remix.forAIText ? deps.remix.forAIText(row) : '';
    var out = await deps.remix.ask(deps.remix.SYSTEM + ' Reply with JSON only.',
      'Propose a story bible for a fictional mini drama series inspired by this live show (fictionalised characters; never real names of people in the show; no claims about real people). ' +
      'JSON shape: {"title":"","premise":"","tone":"","cast":[{"name":"","look":"","personality":""}],"places":[{"name":"","look":""}]}. ' +
      '2 to 4 characters, 1 to 3 places. "look" is a short visual description (age range, hair, clothes, one detail) an illustrator can repeat.\n\n' +
      (row.title ? 'Show title: ' + row.title + '\n' : '') + 'Transcript:\n<transcript>\n' + text + '\n</transcript>', 900, userId);
    db.prepare('INSERT INTO story_bible_ai_uses (user_id, at) VALUES (?, ?)').run(String(userId), now());
    var j = null;
    try { j = JSON.parse(String(out).replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch (e) { j = null; }
    if (!j) throw err(502, 'The AI sent something we could not read. Try again.');
    return { title: clean(j.title, 80), premise: clean(j.premise, 400), tone: clean(j.tone, 120), cast: castOf(j.cast), places: placesOf(j.places) };
  }

  return { list: list, get: get, save: save, remove: remove, purgeUser: purgeUser, forMake: forMake, countEpisode: countEpisode, voices: voices, looks: looks, suggest: suggest,
    VOICES: VOICES, VOICE_LABELS: VOICE_LABELS };
}

module.exports = { create: create, VOICES: VOICES, VOICE_LABELS: VOICE_LABELS };
