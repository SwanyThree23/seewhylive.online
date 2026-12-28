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
    if (!r) return { tables: [], announce: null, round: null };
    if (typeof alive === 'function') {
      r.order.forEach(function (id) {
        var t = r.tables.get(id);
        t.seats.forEach(function (_s, sid) { if (!alive(sid)) t.seats.delete(sid); });
      });
    }
    return { tables: r.order.map(function (id) { return view(r.tables.get(id)); }), announce: r.announce, round: r.round || null };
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

  // ⏱ Shuffle: everyone seated moves so groups mix. People who sat together
  // are dealt round-robin across the tables (so they land at different
  // ones), each table filled no more than its seats. Returns the moves:
  // [{ sid, from, to }] (only people whose table changed).
  function shuffle(roomId, alive, rand) {
    rand = rand || Math.random;
    var r = roomOf(roomId, false);
    if (!r || r.order.length < 2) return { ok: false, error: 'Open at least 2 tables to mix people' };
    var mix = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    var people = [];
    r.order.forEach(function (id) {
      var t = r.tables.get(id), group = [];
      t.seats.forEach(function (seat, sid) { if (typeof alive !== 'function' || alive(sid)) group.push({ sid: sid, seat: seat, from: id }); });
      people = people.concat(mix(group));
    });
    if (people.length < 2) return { ok: false, error: 'Fewer than 2 people are seated' };
    var tables = r.order.map(function (id) { return r.tables.get(id); });
    // Who has already shared a table (this round's groups count too), by person.
    if (!r.met) r.met = new Set();
    var key = function (p) { return p.seat.userId || p.sid; };
    var pair = function (a, b) { var x = key(a), y = key(b); return x < y ? x + '|' + y : y + '|' + x; };
    for (var a = 0; a < people.length; a++) for (var b2 = a + 1; b2 < people.length; b2++) if (people[a].from === people[b2].from) r.met.add(pair(people[a], people[b2]));
    // Deal people round-robin (groups spread out); try several orders and keep
    // the one where the fewest people sit with someone they've already met.
    var deal = function (order) {
      var fill = tables.map(function () { return 0; }), out = new Array(people.length);
      var k = Math.floor(rand() * tables.length);
      order.forEach(function (pi) {
        for (var tries = 0; tries < tables.length; tries++, k++) {
          var i = k % tables.length;
          if (fill[i] < tables[i].cap) { fill[i]++; out[pi] = tables[i].id; k++; return; }
        }
        out[pi] = people[pi].from; // cannot happen: everyone already fit
      });
      return out;
    };
    var score = function (d) {
      var n = 0;
      for (var x = 0; x < people.length; x++) for (var y = x + 1; y < people.length; y++) if (d[x] === d[y] && r.met.has(pair(people[x], people[y]))) n++;
      return n;
    };
    var base = people.map(function (_p, i) { return i; });
    var dest = deal(base), best = score(dest);
    for (var tryN = 0; tryN < 40 && best > 0; tryN++) {
      var cand = deal(mix(base.slice()));
      var sc = score(cand);
      if (sc < best) { best = sc; dest = cand; }
    }
    tables.forEach(function (t) { t.seats = new Map(); });
    var moves = [];
    people.forEach(function (p, i) {
      r.tables.get(dest[i]).seats.set(p.sid, Object.assign({}, p.seat, { since: now() }));
      if (dest[i] !== p.from) moves.push({ sid: p.sid, from: p.from, to: dest[i] });
    });
    for (var u = 0; u < people.length; u++) for (var w = u + 1; w < people.length; w++) if (dest[u] === dest[w]) r.met.add(pair(people[u], people[w]));
    return { ok: true, moves: moves, seated: people.length, repeats: best };
  }

  // ⏱ Rounds: a countdown everyone sees; at the end the room may shuffle and
  // start the next round. The caller runs the clock; this keeps the state.
  function setRound(roomId, opts) {
    var r = roomOf(roomId, true);
    var mins = Math.round(Number(opts && opts.minutes));
    if (!Number.isFinite(mins) || mins < 1 || mins > 60) return { ok: false, error: 'Pick 1 to 60 minutes' };
    var total = Math.round(Number(opts && opts.rounds));
    if (!Number.isFinite(total) || total < 1) total = 1;
    total = Math.min(total, 20);
    r.round = { minutes: mins, endsAt: now() + mins * 60000, n: (opts && opts.n) || 1, of: total, shuffle: !!(opts && opts.shuffle) };
    return { ok: true, round: r.round };
  }
  function clearRound(roomId) { var r = roomOf(roomId, false); if (r) r.round = null; }
  function roundOf(roomId) { var r = roomOf(roomId, false); return (r && r.round) || null; }

  function clear(roomId) { rooms.delete(roomId); }

  return { shuffle: shuffle, setRound: setRound, clearRound: clearRound, roundOf: roundOf, list: list, addTable: addTable, removeTable: removeTable, sit: sit, stand: stand, drop: drop, tableOf: tableOf, say: say, history: history, announce: announce, clear: clear };
}

module.exports = { create: create, MAX_TABLES: MAX_TABLES, MIN_SEATS: MIN_SEATS, MAX_SEATS: MAX_SEATS, DEFAULT_SEATS: DEFAULT_SEATS };
