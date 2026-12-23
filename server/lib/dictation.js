'use strict';
// Voice typing: a short recording from the browser (up to a minute) turned
// into text with the speech-to-text API (Whisper), then tidied: filler words
// and stutters removed, a capital letter to start. The audio is sent straight
// from memory and never stored; the text is returned, never logged.
//
// deps: { transcribe(buf, mime, lang) → Promise<string>, now(), dailyLimit }

var MAX_BYTES = 4 * 1024 * 1024;            // ~1 minute of compressed speech
var TYPES = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a' };
var FILLERS = /(^|[\s,.;!?])(?:u+m+|u+h+m*|e+r+m*|a+h+|hmm+|mm+)(?=[\s,.;!?]|$)[,]?/gi;

// Remove filler words, "I I" style stutters and doubled spaces; keep meaning.
function tidy(text) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/,\s*(?:u+m+|u+h+m*|e+r+m*|a+h+|hmm+|you know)\s*,\s*/gi, ' '); // "is, uh, on" → "is on"
  for (var i = 0; i < 3; i++) t = t.replace(FILLERS, '$1');
  t = t.replace(/\b(\w+)(?:\s+\1\b)+/gi, '$1')     // "the the" → "the"
    .replace(/,\s*you know,\s*/gi, ' ')
    .replace(/\s+([,.;!?])/g, '$1').replace(/([,.;!?]){2,}/g, '$1').replace(/^[,.;\s]+/, '')
    .replace(/\s{2,}/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function baseType(ct) { return String(ct || '').split(';')[0].trim().toLowerCase(); }

function create(deps) {
  var now = deps.now || Date.now;
  var limit = deps.dailyLimit || 200;
  var used = new Map(); // userId → [timestamps] (in memory: a soft cap)

  function ready() { return !!deps.transcribe; }

  async function dictate(userId, buf, contentType, o) {
    if (!ready()) { var e0 = new Error('Voice typing isn\u2019t switched on for this site yet.'); e0.status = 503; throw e0; }
    var type = baseType(contentType);
    if (!TYPES[type]) { var e1 = new Error('Unsupported audio type.'); e1.status = 415; throw e1; }
    if (!buf || buf.length < 1000) { var e2 = new Error('That was too short. Hold the mic and talk.'); e2.status = 400; throw e2; }
    if (buf.length > MAX_BYTES) { var e3 = new Error('Keep it under a minute.'); e3.status = 413; throw e3; }
    var list = (used.get(userId) || []).filter(function(t) { return t > now() - 86400000; });
    if (list.length >= limit) { var e4 = new Error('That\u2019s a lot of voice typing today. Try again tomorrow.'); e4.status = 429; throw e4; }
    list.push(now()); used.set(userId, list);
    var lang = /^[a-z]{2}$/.test(String(o && o.lang || '')) ? o.lang : '';
    var raw = await deps.transcribe(buf, type, TYPES[type], lang);
    var text = o && o.raw ? String(raw || '').trim() : tidy(raw);
    return { text: text };
  }

  return { dictate: dictate, ready: ready };
}

// OpenAI speech-to-text from a buffer.
function openaiTranscribeBuffer(buf, mime, ext, lang) {
  var form = new FormData();
  form.append('model', process.env.TRANSCRIBE_MODEL || 'whisper-1');
  form.append('response_format', 'text');
  if (lang) form.append('language', lang);
  form.append('file', new Blob([buf], { type: mime }), 'speech.' + ext);
  return fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY }, body: form, signal: AbortSignal.timeout(45000),
  }).then(function(res) {
    if (!res.ok) { var e = new Error('Speech-to-text didn\u2019t answer. Try again.'); e.status = 502; throw e; }
    return res.text();
  });
}

module.exports = { create: create, tidy: tidy, openaiTranscribeBuffer: openaiTranscribeBuffer, MAX_BYTES: MAX_BYTES, TYPES: TYPES };
