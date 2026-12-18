'use strict';
/*
 * Lounge tables: small breakout groups inside a room, for the hangout around a
 * show (watch-party tables, meetups, co-working). The crew sets up tables;
 * anyone in the room takes a seat at one table at a time and chats with that
 * table only. The crew can send one line to every table at once.
 *
 * In memory, per process, like the rest of a room's live state. Seats are held
 * by connection (socket id) and shown by name; a seat goes when its
 * connection leaves the room or disconnects.
 */
var crypto = require('crypto');

var MAX_TABLES = 12;
var MIN_SEATS = 2;
var MAX_SEATS = 12;
var DEFAULT_SEATS = 6;
var HISTORY = 50;
var NAME_MAX = 32;
var TEXT_MAX = 300;

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function create(opts) {
  opts = opts || {};
  var now = opts.now || Date.now;
  var rooms = new Map(); // roomId → { tables: Map(id → table), order: [id], announce: {text, by, ts}|null }

  function roomOf(roomId, make) {
    var r = rooms.get(roomId);
    if (!r && make) { r = { tables: new Map(), order: [], announce: null }; rooms.set(roomId, r); }
    return r || null;
  }

  function seatOf(r, sid) {
    for (var i = 0; i < r.order.length; i++) {
      var t = r.tables.get(r.order[i]);
      if (t.seats.has(sid)) return t;
    }
    return null;
  }

  function view(t) {
    var people = [];
    t.seats.forEach(function (s) { people.push({ name: s.name, userId: s.userId, since: s.since }); });
    people.sort(function (a, b) { return a.since - b.since; });
    return { id: t.id, name: t.name, seats: t.cap, taken: people.length, people: people };
  }

  // Tables in order, after dropping seats whose connection is gone.
  function list(roomId, alive) {
    var r = roomOf(roomId, false);
    if (!r) return { tables: [], announce: null };
    if (typeof alive === 'function') {
      r.order.forEach(function (id) {
        var t = r.tables.get(id);
        t.seats.forEach(function (_s, sid) { if (!alive(sid)) t.seats.delete(sid); });
      });
    }
    return { tables: r.order.map(function (id) { return view(r.tables.get(id)); }), announce: r.announce };
  }

  function addTable(roomId, name, seats) {
    var r = roomOf(roomId, true);
    if (r.order.length >= MAX_TABLES) return { ok: false, error: 'Up to ' + MAX_TABLES + ' tables' };
    var cap = Math.round(Number(seats));
    if (!Number.isFinite(cap)) cap = DEFAULT_SEATS;
    cap = Math.max(MIN_SEATS, Math.min(MAX_SEATS, cap));
    var t = { id: crypto.randomBytes(4).toString('hex'), name: clean(name, NAME_MAX) || ('Table ' + (r.order.length + 1)), cap: cap, seats: new Map(), log: [] };
    r.tables.set(t.id, t);
    r.order.push(t.id);
    return { ok: true, table: view(t) };
  }

  // Removing a table stands everyone at it up; returns their socket ids.
  function removeTable(roomId, tableId) {
    var r = roomOf(roomId, false);
    var t = r && r.tables.get(String(tableId || ''));
    if (!t) return { ok: false, error: 'No such table' };
    var gone = Array.from(t.seats.keys());
    r.tables.delete(t.id);
    r.order = r.order.filter(function (id) { return id !== t.id; });
    return { ok: true, sockets: gone, tableId: t.id };
  }

  // Take a seat (leaving any other table in this room). who: { sid, userId, name }.
  function sit(roomId, tableId, who, alive) {
    var r = roomOf(roomId, false);
    var t = r && r.tables.get(String(tableId || ''));
    if (!t) return { ok: false, error: 'No such table' };
    if (t.seats.has(who.sid)) return { ok: true, table: view(t), from: null };
    if (typeof alive === 'function') t.seats.forEach(function (_s, sid) { if (!alive(sid)) t.seats.delete(sid); });
    if (t.seats.size >= t.cap) return { ok: false, error: 'That table is full' };
    var prev = seatOf(r, who.sid);
    if (prev) prev.seats.delete(who.sid);
    t.seats.set(who.sid, { userId: String(who.userId || ''), name: clean(who.name, 40) || 'Guest', since: now() });
    return { ok: true, table: view(t), from: prev ? prev.id : null };
  }

  function stand(roomId, sid) {
    var r = roomOf(roomId, false);
    var t = r && seatOf(r, sid);
    if (!t) return null;
    t.seats.delete(sid);
    return t.id;
  }

  // A connection gone from every room it sat in.
  function drop(sid) {
    var out = [];
    rooms.forEach(function (r, roomId) {
      var t = seatOf(r, sid);
      if (t) { t.seats.delete(sid); out.push({ roomId: roomId, tableId: t.id }); }
    });
    return out;
  }

  function tableOf(roomId, sid) {
    var r = roomOf(roomId, false);
    var t = r && seatOf(r, sid);
    return t ? t.id : null;
  }

  // A line at the speaker's table. who: { sid, userId, name }.
  function say(roomId, who, text) {
    var r = roomOf(roomId, false);
    var t = r && seatOf(r, who.sid);
    if (!t) return { ok: false, error: 'Take a seat first' };
    var body = clean(text, TEXT_MAX);
    if (!body) return { ok: false, error: 'Empty message' };
    var m = { id: crypto.randomBytes(5).toString('hex'), name: clean(who.name, 40) || 'Guest', userId: String(who.userId || ''), text: body, ts: now() };
    t.log.push(m);
    if (t.log.length > HISTORY) t.log.splice(0, t.log.length - HISTORY);
    return { ok: true, tableId: t.id, message: m };
  }

  // The recent lines at a table, for someone sitting at it.
  function history(roomId, sid) {
    var r = roomOf(roomId, false);
    var t = r && seatOf(r, sid);
    return t ? t.log.slice() : [];
  }

  function announce(roomId, by, text) {
    var body = clean(text, 160);
    var r = roomOf(roomId, true);
    r.announce = body ? { text: body, by: clean(by, 40) || 'Host', ts: now() } : null;
    return r.announce;
  }

  function clear(roomId) { rooms.delete(roomId); }

  return { list: list, addTable: addTable, removeTable: removeTable, sit: sit, stand: stand, drop: drop, tableOf: tableOf, say: say, history: history, announce: announce, clear: clear };
}

module.exports = { create: create, MAX_TABLES: MAX_TABLES, MIN_SEATS: MIN_SEATS, MAX_SEATS: MAX_SEATS, DEFAULT_SEATS: DEFAULT_SEATS };
