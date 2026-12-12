'use strict';
// Live caption translation. Viewers ask for a language; each caption line is
// translated once per language someone in the room wants (not once per
// viewer) and sent only to those viewers. Per-room caps keep the
// translation bill bounded.
//
// create({ translate(text, LANG) → Promise<{translated}>, available() → bool,
//          now, maxLangs, hourlyChars })

// DeepL targets the translation module accepts (EN/PT need a region there).
var LANGS = ['EN-US', 'ES', 'PT-BR', 'FR', 'DE', 'IT', 'NL', 'PL', 'RU', 'UK', 'TR', 'JA', 'KO', 'ZH', 'ID', 'SV'];

function cleanTarget(l) {
  var s = String(l || '').toUpperCase().slice(0, 6);
  return LANGS.indexOf(s) >= 0 ? s : null;
}

// 'es-MX' → 'ES'; the speaker's own language needs no translation.
function sameLang(spoken, target) {
  return String(spoken || '').split('-')[0].toUpperCase() === String(target).split('-')[0];
}

function create(opts) {
  var translate = opts.translate;
  var available = opts.available || function () { return true; };
  var now = opts.now || Date.now;
  var maxLangs = opts.maxLangs || 5;
  var hourlyChars = opts.hourlyChars || 60000;
  var budget = new Map(); // roomId → { start, used }

  function spend(roomId, n) {
    var t = now();
    var b = budget.get(roomId);
    if (!b || t - b.start >= 3600e3) { b = { start: t, used: 0 }; budget.set(roomId, b); }
    if (b.used + n > hourlyChars) return false;
    b.used += n;
    return true;
  }

  // wants: { LANG: [socketId, ...] }. Resolves to [{ lang, ids, tr }].
  function forLine(roomId, line, wants) {
    if (!available() || !line || !line.text) return Promise.resolve([]);
    var langs = Object.keys(wants || {})
      .filter(function (l) { return cleanTarget(l) && !sameLang(line.lang, l) && wants[l] && wants[l].length; })
      .sort(function (a, b) { return wants[b].length - wants[a].length; }) // most-wanted first
      .slice(0, maxLangs);
    var jobs = [];
    langs.forEach(function (l) {
      if (!spend(roomId, line.text.length)) return;
      jobs.push(Promise.resolve(translate(line.text, l)).then(function (r) {
        var tr = r && typeof r.translated === 'string' ? r.translated.slice(0, 400) : '';
        return tr && tr !== line.text ? { lang: l, ids: wants[l], tr: tr } : null;
      }, function () { return null; }));
    });
    return Promise.all(jobs).then(function (list) { return list.filter(Boolean); });
  }

  function drop(roomId) { budget.delete(roomId); }

  return { forLine: forLine, drop: drop };
}

module.exports = { create: create, LANGS: LANGS, cleanTarget: cleanTarget, sameLang: sameLang };
