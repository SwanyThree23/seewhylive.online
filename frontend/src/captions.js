// Live captions: spoken languages, the transcript, and .txt / .vtt files.
// Speech recognition runs in the host's browser (Web Speech API), in the
// language the host picks; the server keeps the room's history so late
// joiners can download the whole thing.

export var LANGS = [
  ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'Español (España)'], ['es-MX', 'Español (México)'],
  ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['fr-FR', 'Français'], ['de-DE', 'Deutsch'],
  ['it-IT', 'Italiano'], ['nl-NL', 'Nederlands'], ['pl-PL', 'Polski'], ['sv-SE', 'Svenska'],
  ['tr-TR', 'Türkçe'], ['ru-RU', 'Русский'], ['uk-UA', 'Українська'], ['ar-SA', 'العربية'],
  ['he-IL', 'עברית'], ['hi-IN', 'हिन्दी'], ['bn-IN', 'বাংলা'], ['ur-PK', 'اردو'],
  ['id-ID', 'Bahasa Indonesia'], ['ms-MY', 'Bahasa Melayu'], ['fil-PH', 'Filipino'], ['vi-VN', 'Tiếng Việt'],
  ['th-TH', 'ไทย'], ['zh-CN', '中文 (普通话)'], ['zh-TW', '中文 (台灣)'], ['yue-Hant-HK', '粵語'],
  ['ja-JP', '日本語'], ['ko-KR', '한국어'], ['sw-KE', 'Kiswahili'], ['yo-NG', 'Yorùbá'],
  ['am-ET', 'አማርኛ'], ['zu-ZA', 'isiZulu']
];

var CODES = LANGS.map(function (l) { return l[0]; });
export function isLang(code) { return CODES.indexOf(code) >= 0; }
export function langLabel(code) {
  var hit = LANGS.filter(function (l) { return l[0] === code; })[0];
  return hit ? hit[1] : (code || 'Unknown');
}
// Right-to-left scripts, so the transcript lines read the right way.
export function isRtl(code) { return /^(ar|he|ur|fa)(-|$)/.test(String(code || '')); }

// Best starting language: the browser's, if we list it, else US English.
export function defaultLang(navLangs) {
  var list = navLangs || [];
  for (var i = 0; i < list.length; i++) {
    if (isLang(list[i])) return list[i];
    var base = String(list[i]).split('-')[0];
    var near = CODES.filter(function (c) { return c.split('-')[0] === base; })[0];
    if (near) return near;
  }
  return 'en-US';
}

// Merge incoming lines into the transcript: keeps time order, drops
// duplicates (history can overlap with what arrived live), caps the length.
export function mergeLines(have, incoming, max) {
  var cap = max || 3000;
  var seen = {};
  var out = [];
  (have || []).concat(incoming || []).forEach(function (l) {
    if (!l || !l.text) return;
    var k = Math.round(Number(l.ts) / 1000) + '|' + l.text;
    if (seen[k]) return;
    seen[k] = 1;
    out.push({ ts: Number(l.ts) || 0, text: String(l.text), lang: l.lang || 'en-US' });
  });
  out.sort(function (a, b) { return a.ts - b.ts; });
  return out.length > cap ? out.slice(out.length - cap) : out;
}

// A caption arrives when the speaker finishes the phrase, so a cue ends at
// its timestamp and starts as long before as the words take to say.
export function speakSeconds(text) {
  var words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  var chars = String(text || '').replace(/\s+/g, '').length;
  var units = Math.max(words, chars / 6); // scripts without spaces
  return Math.max(1.2, Math.min(8, units * 0.38));
}

// Show start in ms. Rooms report liveStartedAt in seconds; caption lines are in ms.
export function baseMs(base) { var b = Number(base) || 0; return b >= 1.2e9 && b < 1e11 ? b * 1000 : b; } // Unix seconds (2008..5138); real ms values are far larger

export function cues(lines, base) {
  var b = baseMs(base) || (lines && lines.length ? lines[0].ts - speakSeconds(lines[0].text) * 1000 : 0);
  var prevEnd = 0;
  return (lines || []).map(function (l) {
    var end = Math.max(0, (l.ts - b) / 1000);
    var start = Math.max(prevEnd, end - speakSeconds(l.text));
    if (end - start < 0.5) end = start + 0.5;
    prevEnd = end;
    return { start: start, end: end, text: l.text };
  });
}

function pad(n, w) { return String(n).padStart(w || 2, '0'); }
export function vttTime(sec) {
  var ms = Math.round(Math.max(0, sec) * 1000);
  var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return pad(h) + ':' + pad(m) + ':' + pad(s) + '.' + pad(ms % 1000, 3);
}
export function clockTime(sec) {
  var s = Math.max(0, Math.floor(sec));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(s % 60);
}

// WebVTT text never contains "-->" and cue lines can't be blank.
function vttSafe(t) { return String(t).replace(/-->/g, '→').replace(/\r?\n+/g, ' ').trim(); }

export function toVtt(lines, base, meta) {
  var out = ['WEBVTT'];
  var m = meta || {};
  if (m.title) out.push('', 'NOTE ' + vttSafe(m.title));
  out.push('', 'NOTE Times are from the start of the stream' + (m.lang ? '. Language: ' + langLabel(m.lang) : ''));
  cues(lines, base).forEach(function (c, i) {
    out.push('', String(i + 1), vttTime(c.start) + ' --> ' + vttTime(c.end), vttSafe(c.text));
  });
  return out.join('\n') + '\n';
}

export function toTxt(lines, base, meta) {
  var m = meta || {};
  var out = [];
  if (m.title) out.push(m.title);
  if (m.when) out.push(m.when);
  if (out.length) out.push('');
  cues(lines, base).forEach(function (c) { out.push('[' + clockTime(c.start) + '] ' + c.text); });
  return out.join('\n') + '\n';
}

export function fileName(title, ext, date) {
  var slug = String(title || 'captions').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'captions';
  var d = date instanceof Date ? date : new Date();
  return slug + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.' + ext;
}

var STORE = 'sw_caption_lang';
export function loadLang() {
  try { var v = localStorage.getItem(STORE); if (isLang(v)) return v; } catch (e) { /* none */ }
  return defaultLang(typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : []);
}
export function saveLang(code) { try { if (isLang(code)) localStorage.setItem(STORE, code); } catch (e) { /* private */ } }

// Languages viewers can have captions translated into (server: DeepL).
export var TR_LANGS = [
  ['EN-US', 'English'], ['ES', 'Español'], ['PT-BR', 'Português'], ['FR', 'Français'], ['DE', 'Deutsch'],
  ['IT', 'Italiano'], ['NL', 'Nederlands'], ['PL', 'Polski'], ['RU', 'Русский'], ['UK', 'Українська'],
  ['TR', 'Türkçe'], ['JA', '日本語'], ['KO', '한국어'], ['ZH', '中文'], ['ID', 'Bahasa Indonesia'], ['SV', 'Svenska']
];
export function trLabel(code) { var h = TR_LANGS.filter(function (l) { return l[0] === code; })[0]; return h ? h[1] : ''; }
export function isTrLang(code) { return TR_LANGS.some(function (l) { return l[0] === code; }); }

// Attach a translation to the transcript line it belongs to.
export function attachTranslation(lines, msg) {
  if (!msg || !msg.tr) return lines;
  var hit = false;
  var out = (lines || []).map(function (l) {
    if (!hit && l.text === msg.text && Math.abs(l.ts - msg.ts) < 5000) { hit = true; return Object.assign({}, l, { tr: msg.tr, trLang: msg.lang }); }
    return l;
  });
  return hit ? out : lines;
}

// Lines as they should be downloaded: original, or translated where we have it.
export function linesIn(lines, translated) {
  return translated ? (lines || []).map(function (l) { return Object.assign({}, l, { text: l.tr || l.text }); }) : lines;
}

var TR_STORE = 'sw_caption_tr';
export function loadTr() { try { var v = localStorage.getItem(TR_STORE); return isTrLang(v) ? v : ''; } catch (e) { return ''; } }
export function saveTr(code) { try { if (code && isTrLang(code)) localStorage.setItem(TR_STORE, code); else localStorage.removeItem(TR_STORE); } catch (e) { /* private */ } }
