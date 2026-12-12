'use strict';
// AI stage backgrounds: a host describes a background, the image model draws
// it, and we keep the PNG on disk under an unguessable id so the whole room
// (and the program feed) can load it as /api/ai-backgrounds/<id>.png.
//
// create({ dir, generate(prompt) → Promise<Buffer>, now, perHour, perDay, keep })

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var ID_RE = /^ai-[a-f0-9]{16}$/;
var MOODS = {
  none: '',
  calm: 'calm, soft light, gentle colours',
  bold: 'bold, vivid colours, high contrast',
  cozy: 'warm, cozy, evening light',
  studio: 'clean professional studio look, subtle depth',
  neon: 'neon accents on dark tones'
};

function cleanPrompt(p) {
  return String(p == null ? '' : p).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

// The model gets the host's words inside guard rails that make it work as a
// stage backdrop: wide, no text or people, quiet in the middle.
function buildPrompt(userPrompt, mood) {
  var m = MOODS[mood] || '';
  return 'A wide 16:9 background image for a live video stream set: ' + cleanPrompt(userPrompt) + '.' +
    (m ? ' Style: ' + m + '.' : '') +
    ' No text, no letters, no logos, no watermarks, no people or faces.' +
    ' Slightly soft focus with calmer detail in the centre where video tiles sit.';
}

function create(opts) {
  var dir = opts.dir;
  var generate = opts.generate;
  var now = opts.now || Date.now;
  var perHour = opts.perHour || 6;
  var perDay = opts.perDay || 20;
  var keep = opts.keep || 500;
  var indexFile = path.join(dir, 'index.json');
  var index = null; // [{ id, user, prompt, created }]
  var inflight = {}; // userId → true

  function load() {
    if (index) return index;
    try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); if (!Array.isArray(index)) index = []; } catch (e) { index = []; }
    return index;
  }
  function persist() {
    fs.mkdirSync(dir, { recursive: true });
    var tmp = indexFile + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(index));
    fs.renameSync(tmp, indexFile);
  }
  function prune() {
    while (index.length > keep) {
      var old = index.shift();
      try { fs.unlinkSync(path.join(dir, old.id + '.png')); } catch (e) { /* gone */ }
    }
  }
  function usage(userId) {
    var t = now();
    var mine = load().filter(function (r) { return r.user === userId; });
    return {
      hour: mine.filter(function (r) { return t - r.created < 3600e3; }).length,
      day: mine.filter(function (r) { return t - r.created < 86400e3; }).length
    };
  }

  async function make(userId, prompt, mood) {
    var p = cleanPrompt(prompt);
    if (p.length < 3) return { ok: false, status: 400, error: 'Describe the background in a few words.' };
    if (inflight[userId]) return { ok: false, status: 429, error: 'One at a time: your last background is still being made.' };
    var u = usage(userId);
    if (u.hour >= perHour) return { ok: false, status: 429, error: 'You can make ' + perHour + ' backgrounds an hour. Try again a little later.' };
    if (u.day >= perDay) return { ok: false, status: 429, error: 'You can make ' + perDay + ' backgrounds a day. Try again tomorrow.' };
    inflight[userId] = true;
    try {
      var png;
      try { png = await generate(buildPrompt(p, mood)); } catch (e) {
        if (e && (e.code === 'moderation_blocked' || e.code === 'content_policy_violation' || /safety|policy|moderation/i.test(String(e.message)))) {
          return { ok: false, status: 400, error: "That description can't be used. Try describing it differently." };
        }
        if (e && e.code === 'no_key') return { ok: false, status: 503, error: 'AI backgrounds are not set up on this server yet.' };
        return { ok: false, status: 502, error: "Couldn't make that background right now. Try again in a moment." };
      }
      if (!Buffer.isBuffer(png) || png.length < 100 || png.slice(1, 4).toString() !== 'PNG') {
        return { ok: false, status: 502, error: "Couldn't make that background right now. Try again in a moment." };
      }
      var id = 'ai-' + crypto.randomBytes(8).toString('hex');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, id + '.png'), png);
      load().push({ id: id, user: userId, prompt: p, created: now() });
      prune();
      persist();
      return { ok: true, id: id, url: '/api/ai-backgrounds/' + id + '.png', prompt: p };
    } finally {
      delete inflight[userId];
    }
  }

  function list(userId) {
    return load().filter(function (r) { return r.user === userId; }).slice(-12).reverse()
      .map(function (r) { return { id: r.id, url: '/api/ai-backgrounds/' + r.id + '.png', prompt: r.prompt, created: r.created }; });
  }

  function fileFor(id) {
    if (!ID_RE.test(String(id))) return null;
    var f = path.join(dir, id + '.png');
    return fs.existsSync(f) ? f : null;
  }

  return { make: make, list: list, fileFor: fileFor, usage: usage, limits: { perHour: perHour, perDay: perDay } };
}

module.exports = { create: create, buildPrompt: buildPrompt, cleanPrompt: cleanPrompt, MOODS: MOODS, ID_RE: ID_RE };
