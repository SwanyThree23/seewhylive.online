'use strict';
// 📎 Room links: the crew pins a few links (slides, a sign-up form, a file
// on Drive, merch) for everyone in the room. Opened in a new tab, never
// embedded; each shows its real domain so nobody is fooled about where it goes.

var MAX_LINKS = 5;
var TITLE_MAX = 60;
var URL_MAX = 500;
var rooms = new Map();   // roomId -> [{ id, title, url, host, addedAt }]

// http(s) only, no user:password@, no control characters. Returns { url, host } or { error }.
function clean(raw) {
  var s = String(raw || '').trim();
  if (!s) return { error: 'Paste a link' };
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (s.length > URL_MAX) return { error: 'That link is too long' };
  if (/[\u0000-\u001f\u007f\s]/.test(s)) return { error: 'That doesn\u2019t look like a link' };
  var u;
  try { u = new URL(s); } catch (e) { return { error: 'That doesn\u2019t look like a link' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { error: 'Only web links (https://…)' };
  if (u.username || u.password) return { error: 'Links with a name or password in them aren\u2019t allowed' };
  if (!u.hostname || u.hostname.indexOf('.') < 0) return { error: 'That doesn\u2019t look like a link' };
  var host = u.hostname.toLowerCase().replace(/^www\./, '');
  return { url: u.toString(), host: host };
}

function cleanTitle(t, host) {
  var s = String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
  return s || host;
}

function list(roomId) { return (rooms.get(roomId) || []).slice(); }

function add(roomId, title, rawUrl, now) {
  var c = clean(rawUrl);
  if (c.error) return { ok: false, error: c.error };
  var cur = rooms.get(roomId) || [];
  if (cur.some(function(l) { return l.url === c.url; })) return { ok: false, error: 'That link is already pinned' };
  if (cur.length >= MAX_LINKS) return { ok: false, error: 'Up to ' + MAX_LINKS + ' links: remove one first' };
  var item = { id: Math.random().toString(36).slice(2, 10), title: cleanTitle(title, c.host), url: c.url, host: c.host, addedAt: now || Date.now() };
  rooms.set(roomId, cur.concat([item]));
  return { ok: true, links: list(roomId) };
}

function remove(roomId, id) {
  var cur = rooms.get(roomId) || [];
  var next = cur.filter(function(l) { return l.id !== String(id); });
  if (next.length === cur.length) return { ok: false, error: 'Not found' };
  if (next.length) rooms.set(roomId, next); else rooms.delete(roomId);
  return { ok: true, links: list(roomId) };
}

function forget(roomId) { rooms.delete(roomId); }

module.exports = { clean: clean, list: list, add: add, remove: remove, forget: forget, MAX_LINKS: MAX_LINKS, TITLE_MAX: TITLE_MAX };
