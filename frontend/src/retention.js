// Viewer retention for one broadcast, from GET /api/broadcast-stats/:id.
// samples: one per live minute { minute, viewers, joins, leaves, chat, reactions }.

// The minutes the most people left. Sampling stops when the stream ends, so
// the end-of-show exit is never counted here. Each: { minute, leaves, viewersBefore, pct, chat }.
export function dropMoments(samples, n) {
  samples = samples || [];
  var out = [];
  for (var i = 1; i < samples.length; i++) {
    var s = samples[i];
    var leaves = s.leaves || 0;
    if (leaves <= 0) continue;
    var before = samples[i - 1].viewers || 0;
    var base = Math.max(before, leaves);
    out.push({ minute: s.minute, leaves: leaves, viewersBefore: before, pct: base ? Math.round(100 * leaves / base) : 0, chat: s.chat || 0 });
  }
  out.sort(function(a, b) { return b.leaves - a.leaves || b.pct - a.pct || a.minute - b.minute; });
  return out.slice(0, n || 3);
}

// "1:05:00" style offset into the stream.
export function streamClock(minute) {
  var m = Math.max(0, Math.round(minute || 0));
  var h = Math.floor(m / 60), mm = m % 60;
  return h ? h + ':' + (mm < 10 ? '0' : '') + mm + ':00' : mm + ':00';
}

// Points for an SVG line of viewers over time, in a w × h box.
export function viewerPoints(samples, w, h) {
  samples = samples || [];
  if (!samples.length) return [];
  var max = samples.reduce(function(m, s) { return Math.max(m, s.viewers || 0); }, 0) || 1;
  var last = samples.length > 1 ? samples.length - 1 : 1;
  return samples.map(function(s, i) {
    return { x: Math.round((w * i / last) * 10) / 10, y: Math.round((h - h * (s.viewers || 0) / max) * 10) / 10, s: s };
  });
}

// The still-watching marks a broadcast was long enough to reach.
export function reachableMarks(d) {
  var dur = (d && d.durationSec) || 0;
  return ((d && d.stillWatching) || []).filter(function(x) { return x.minutes * 60 <= dur; });
}

// One-line summary: the share of visits that lasted past 5 minutes (or the
// longest mark a shorter stream reached).
export function headline(d) {
  var marks = reachableMarks(d);
  if (!marks.length) return '';
  var five = marks.filter(function(x) { return x.minutes === 5; })[0];
  var m = five || marks[marks.length - 1];
  return m.pct + '% of viewers stayed past ' + m.minutes + (m.minutes === 1 ? ' minute' : ' minutes');
}
