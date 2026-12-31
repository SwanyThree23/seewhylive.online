'use strict';
// Calendar files (.ics, RFC 5545) for scheduled shows, so a creator can put
// their week in their phone's calendar and a viewer can save one show.
// Only titles, descriptions, times and a link go in: no names or emails.

var SITE = (process.env.PUBLIC_SITE_URL || 'https://seewhylive.online').replace(/\/+$/, '');
var HOUR = 3600;

function esc(s) {
  return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function stamp(sec) {
  return new Date(sec * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

// Lines longer than 75 octets are folded with CRLF + space.
function fold(line) {
  var out = [], buf = Buffer.from(line, 'utf8');
  if (buf.length <= 75) return line;
  var i = 0, first = true;
  while (i < buf.length) {
    var lim = first ? 75 : 74, end = Math.min(i + lim, buf.length);
    while (end < buf.length && (buf[end] & 0xC0) === 0x80) end--; // don't split a character
    out.push((first ? '' : ' ') + buf.slice(i, end).toString('utf8'));
    i = end; first = false;
  }
  return out.join('\r\n');
}

function event(ev, now) {
  var start = Math.floor(Number(ev.scheduled_at));
  var lines = [
    'BEGIN:VEVENT',
    'UID:' + esc(ev.id) + '@seewhylive',
    'DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(start + HOUR),
    'SUMMARY:' + esc(String(ev.title || 'Live show').slice(0, 100)),
  ];
  var desc = String(ev.desc || '').slice(0, 400);
  lines.push('DESCRIPTION:' + esc((desc ? desc + '\n\n' : '') + 'Watch live: ' + SITE + '/'));
  lines.push('URL:' + SITE + '/');
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('Going live soon: ' + String(ev.title || 'Live show').slice(0, 100)), 'TRIGGER:-PT15M', 'END:VALARM');
  lines.push('END:VEVENT');
  return lines;
}

function build(events, opts) {
  var now = Math.floor(((opts && opts.now) || Date.now()) / 1000);
  var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SeeWhy LIVE//Shows//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc((opts && opts.name) || 'SeeWhy LIVE shows')];
  (events || []).forEach(function (ev) {
    if (ev && Number(ev.scheduled_at) > 0) lines = lines.concat(event(ev, now));
  });
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// The creator's own shows from now through the next `days` days.
function week(rows, days, nowMs) {
  var now = Math.floor((nowMs || Date.now()) / 1000), until = now + (days || 7) * 86400;
  return (rows || []).filter(function (r) { var t = Number(r.scheduled_at); return t >= now - HOUR && t <= until; });
}

module.exports = { build: build, week: week, esc: esc, fold: fold, SITE: SITE };
