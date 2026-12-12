// Formatting for the creator earnings dashboard (GET /api/creator/dashboard).

export function money(cents) {
  var c = Math.round(Number(cents) || 0);
  var s = (Math.abs(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (c < 0 ? '-$' : '$') + s;
}

export var TYPE_LABELS = { tip: 'Tips', gift: 'Gifts', subscription: 'Subscriptions', paywall: 'Pay-per-view' };

export function durationText(ms) {
  var m = Math.round((Number(ms) || 0) / 60000);
  if (m < 1) return '';
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
}

// A row's title: "Dec 11 · 1 h 20 min", or "Not tied to a stream".
export function streamLabel(s, locale) {
  if (!s || !s.streamId) return 'Not tied to a stream';
  var at = s.startedAt || s.firstAt;
  var date = at ? new Date(at).toLocaleDateString(locale, { month: 'short', day: 'numeric' }) : 'Stream';
  var dur = s.startedAt && s.endedAt ? durationText(s.endedAt - s.startedAt) : '';
  return date + (dur ? ' · ' + dur : '');
}

// "3 tips · 2 gifts" from a row's per-type creator cents and count.
export function typeSummary(byType) {
  return Object.keys(TYPE_LABELS)
    .filter(function (k) { return byType && byType[k] > 0; })
    .map(function (k) { return TYPE_LABELS[k] + ' ' + money(byType[k]); })
    .join(' · ');
}

export var PAYOUT_STATUS = { paid: 'Paid', pending: 'On the way', in_transit: 'On the way', canceled: 'Canceled', failed: 'Failed' };

// Bars for the daily chart: heights 0..1 against the busiest day.
export function dailyBars(daily) {
  var max = Math.max.apply(null, (daily || []).map(function (d) { return d.creatorCents; }).concat([0]));
  return (daily || []).map(function (d) { return { day: d.day, cents: d.creatorCents, h: max ? d.creatorCents / max : 0 }; });
}

// ── Month switcher ──
// "2026-11" -> "November 2026"
export function monthLabel(key, locale) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// The neighbours of a month in the server's months list (newest first).
export function monthStep(months, key) {
  var i = (months || []).indexOf(key);
  return { older: i >= 0 && i < months.length - 1 ? months[i + 1] : null, newer: i > 0 ? months[i - 1] : null };
}

// "+$12.00 vs October" / "-$3.50 vs October" / "Same as October".
export function deltaText(cur, previous, locale) {
  if (!previous) return '';
  var name = monthLabel(previous.month, locale).split(' ')[0];
  var diff = (Number(cur) || 0) - (Number(previous.creatorCents) || 0);
  if (!diff) return 'Same as ' + name;
  return (diff > 0 ? '+' : '-') + money(Math.abs(diff)) + ' vs ' + name;
}

// Query string for GET /api/creator/dashboard.
export function dashboardQuery(period, tzMin) {
  if (period && period.month) return 'month=' + encodeURIComponent(period.month) + '&tz=' + (Number(tzMin) || 0);
  return 'days=' + ((period && period.days) || 30) + '&tz=' + (Number(tzMin) || 0);
}

// ── Per-stream sparkline: values -> SVG line + area paths in a w×h box ──
export function sparkPaths(values, w, h) {
  var v = (values || []).map(function (x) { return Number(x) || 0; });
  if (v.length < 2) return null;
  var max = Math.max.apply(null, v);
  var pad = 2;
  var pts = v.map(function (x, i) {
    var px = (i / (v.length - 1)) * w;
    var py = max ? h - pad - (x / max) * (h - pad * 2) : h - pad;
    return [Math.round(px * 10) / 10, Math.round(py * 10) / 10];
  });
  var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
  var area = line + ' L' + w + ' ' + h + ' L0 ' + h + ' Z';
  var peak = v.indexOf(max);
  return { line: line, area: area, peak: max ? { x: pts[peak][0], y: pts[peak][1], cents: max, index: peak } : null };
}
