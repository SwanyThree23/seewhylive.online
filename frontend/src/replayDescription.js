// Replay description builder: a ready-to-paste post description with
// chapter timestamps, made from the replay's own data (activity peaks, clip
// markers, your bookmarks). Peak titles come from /api/replay/chapters when
// it answered; otherwise plain labels. The builder itself runs in the browser.
//
// The chapter list follows the format video sites read as chapters: the
// first stamp is 0:00, there are at least 3, each at least 10 s apart.
// With fewer than 3 it's labelled "Highlights" instead.

var MIN_GAP = 10;
var MAX_CHAPTERS = 20;

export function stamp(secs) {
  secs = Math.max(0, Math.floor(secs || 0));
  var h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
}

function oneLine(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// peaks: [{ offset, kind: 'chat'|'gifts', title? }], moments: [{ offset, label }],
// bookmarks: [secs]. Returns [{ at, label }] sorted, deduped, within length.
export function chapterList(opts) {
  var len = Math.max(0, Math.floor(opts.duration || 0));
  var cands = [];
  (opts.moments || []).forEach(function (m) { cands.push({ at: m.offset, label: oneLine(m.label, 60) || 'Clip moment', rank: 0 }); });
  (opts.peaks || []).forEach(function (p) { cands.push({ at: p.offset, label: oneLine(p.title, 60) || (p.kind === 'gifts' ? 'Gift rush' : 'Chat goes off'), rank: 1 }); });
  (opts.bookmarks || []).forEach(function (t) { cands.push({ at: t, label: 'Bookmark', rank: 2 }); });
  cands = cands.filter(function (c) { var a = Math.floor(Number(c.at)); return isFinite(a) && a >= MIN_GAP && (!len || a <= len - 5); })
    .map(function (c) { return { at: Math.floor(c.at), label: c.label, rank: c.rank }; })
    .sort(function (a, b) { return a.rank - b.rank || a.at - b.at; });
  var picked = [{ at: 0, label: 'Start' }];
  cands.forEach(function (c) {
    if (picked.length >= MAX_CHAPTERS) return;
    if (picked.some(function (p) { return Math.abs(p.at - c.at) < MIN_GAP; })) return;
    picked.push({ at: c.at, label: c.label });
  });
  return picked.sort(function (a, b) { return a.at - b.at; });
}

export function buildDescription(opts) {
  var title = oneLine(opts.title, 120) || 'Live replay';
  var host = oneLine(opts.host, 60);
  var lines = [];
  lines.push(title);
  lines.push('');
  var lead = host ? 'The full replay of ' + host + '’s live show' : 'The full replay of the live show';
  lines.push(lead + (opts.duration ? ' (' + stamp(opts.duration) + ')' : '') + ' on SeeWhy LIVE.');
  if (opts.url) { lines.push('Watch: ' + opts.url); }
  var ch = chapterList(opts);
  if (ch.length > 1) {
    lines.push('');
    lines.push(ch.length >= 3 ? 'Chapters' : 'Highlights');
    ch.forEach(function (c) { lines.push(stamp(c.at) + ' ' + c.label); });
  }
  if (opts.followUrl) { lines.push(''); lines.push('Catch the next one live: ' + opts.followUrl); }
  return lines.join('\n');
}
