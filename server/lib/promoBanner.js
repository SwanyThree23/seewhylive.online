'use strict';
// Promo banner: one admin-set announcement with an optional countdown.
// Phases: 'open' (before endsAt, counting down), 'closed' (after endsAt,
// until drawAt — "Entries closed · draw <date>"), then hidden.

var MAX_TEXT = 80;
var MAX_CLOSED = 80;
var MAX_HORIZON_SECS = 90 * 24 * 3600;

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function cleanLink(v) {
  var s = String(v || '').trim();
  if (!s) return '';
  if (/^\/[A-Za-z0-9/_\-?=&.%#]*$/.test(s) && s.indexOf('//') !== 0) return s.slice(0, 300); // same-site path
  try {
    var u = new URL(s);
    if (u.protocol === 'https:') return u.toString().slice(0, 300);
  } catch (e) {}
  return null;
}

// Validate an admin payload. Returns { banner } or { error }.
function validate(body, nowSecs) {
  body = body || {};
  var text = cleanText(body.text, MAX_TEXT);
  if (!text) return { error: 'text required' };
  var link = cleanLink(body.link);
  if (link === null) return { error: 'link must be a site path or an https:// URL' };
  var endsAt = parseInt(body.endsAt, 10);
  if (!isFinite(endsAt) || endsAt <= nowSecs || endsAt > nowSecs + MAX_HORIZON_SECS) {
    return { error: 'endsAt must be a unix time in the next 90 days' };
  }
  var drawAt = body.drawAt == null || body.drawAt === '' ? endsAt : parseInt(body.drawAt, 10);
  if (!isFinite(drawAt) || drawAt < endsAt || drawAt > endsAt + MAX_HORIZON_SECS) {
    return { error: 'drawAt must be at or after endsAt' };
  }
  return { banner: {
    text: text, link: link, endsAt: endsAt, drawAt: drawAt,
    closedText: cleanText(body.closedText, MAX_CLOSED) || 'Entries closed'
  } };
}

// What the public sees right now (null = nothing to show).
function publicView(row, nowSecs) {
  if (!row || !row.active) return null;
  if (nowSecs < row.ends_at) {
    return { phase: 'open', text: row.text, link: row.link || '', endsAt: row.ends_at };
  }
  if (nowSecs < row.draw_at) {
    return { phase: 'closed', text: row.closed_text || 'Entries closed', link: row.link || '', drawAt: row.draw_at };
  }
  return null;
}

module.exports = { validate: validate, publicView: publicView, cleanLink: cleanLink };
