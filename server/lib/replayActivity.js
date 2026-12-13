'use strict';
// Replay activity timeline: turns chat/gift timestamps from a recorded window
// into N buckets of counts plus a few "peak" moments to use as chapters.
// Counts only — never message text, usernames or gift amounts.

var MAX_WINDOW_SECS = 24 * 3600;
var DEFAULT_BUCKETS = 60;
var MAX_PEAKS = 6;

function parseWindow(q) {
  var from = parseInt(q && q.from, 10);
  var to   = parseInt(q && q.to, 10);
  if (!isFinite(from) || !isFinite(to) || from <= 0 || to <= from) return null;
  if (to - from > MAX_WINDOW_SECS) to = from + MAX_WINDOW_SECS;
  var n = parseInt(q && q.buckets, 10);
  if (!isFinite(n)) n = DEFAULT_BUCKETS;
  n = Math.max(10, Math.min(120, n));
  return { from: from, to: to, buckets: n };
}

function bucketize(chatTs, giftTs, from, to, n) {
  var span = to - from;
  var size = span / n;
  var buckets = [];
  for (var i = 0; i < n; i++) buckets.push({ chat: 0, gifts: 0 });
  function put(list, key) {
    (list || []).forEach(function(ts) {
      if (ts < from || ts > to) return;
      var idx = Math.min(n - 1, Math.floor((ts - from) / size));
      buckets[idx][key]++;
    });
  }
  put(chatTs, 'chat');
  put(giftTs, 'gifts');

  // Peaks: busiest buckets (gifts weigh more), at least 3 buckets apart.
  var scored = buckets.map(function(b, idx) { return { idx: idx, score: b.chat + b.gifts * 3, b: b }; })
    .filter(function(s) { return s.score > 0; })
    .sort(function(a, b) { return b.score - a.score || a.idx - b.idx; });
  var peaks = [];
  scored.forEach(function(s) {
    if (peaks.length >= MAX_PEAKS) return;
    if (peaks.some(function(p) { return Math.abs(p.idx - s.idx) < 3; })) return;
    peaks.push(s);
  });
  peaks.sort(function(a, b) { return a.idx - b.idx; });

  return {
    bucketSecs: size,
    buckets: buckets,
    peaks: peaks.map(function(p) {
      return {
        offset: Math.round(p.idx * size),
        kind: p.b.gifts * 3 >= p.b.chat ? 'gifts' : 'chat',
        chat: p.b.chat,
        gifts: p.b.gifts
      };
    })
  };
}

var SOCKET_ID_RE = /^[A-Za-z0-9_-]{20}$/; // socket.id fallback in clip-marker — not a name
var MAX_MOMENTS = 50;

// Clip markers inside a replay window -> moments with an offset into the video.
function moments(rows, from) {
  return (rows || []).slice(0, MAX_MOMENTS).map(function(r) {
    var by = r.marked_by && !SOCKET_ID_RE.test(String(r.marked_by)) ? String(r.marked_by).slice(0, 40) : null;
    var label = String(r.label || '').replace(/^\u2702\ufe0f?\s*Clipped by .*$/u, '').slice(0, 60);
    return { id: r.id, offset: Math.max(0, r.ts - from), label: label || null, by: by };
  });
}

// How many people came to the broadcasts in a replay's window: the biggest
// broadcast's unique viewers and peak. Counts only; null when none match.
function attendance(rows) {
  var list = (rows || []).filter(function(r) { return r && (r.unique_viewers > 0 || r.peak_viewers > 0); });
  if (!list.length) return null;
  var wereThere = 0, peak = 0;
  list.forEach(function(r) {
    wereThere = Math.max(wereThere, r.unique_viewers || 0);
    peak = Math.max(peak, r.peak_viewers || 0);
  });
  return { wereThere: Math.max(wereThere, peak), peak: peak };
}

module.exports = {
  attendance: attendance,
  MAX_WINDOW_SECS: MAX_WINDOW_SECS, MAX_MOMENTS: MAX_MOMENTS,
  parseWindow: parseWindow, bucketize: bucketize, moments: moments
};
