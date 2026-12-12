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
