'use strict';
// Rooms survive restarts. Live rooms are held in memory; a deploy or restart
// used to forget them, so after the server came back the host had to go live
// again, guests lost their seat on a locked stage, co-hosts lost their powers,
// and a private room forgot who was admitted.
//
// On shutdown (SIGTERM / pm2 reload) capture() writes what a room needs to
// carry on into server/data/rooms-snapshot.json (mode 600). On start, load()
// reads it once and deletes it: a snapshot older than maxAgeMs (default 3 min)
// is ignored, so a server that was down for a while starts clean. restore()
// then rebuilds each room and holds a seat for everyone who was on stage, so
// when their browser reconnects (it does so by itself) they slot straight back
// in, and the room stays live meanwhile.
//
// Media (cameras, the program feed, platform restreams) can't survive a
// process restart: browsers republish by themselves, and the host's browser
// is asked to resend GO LIVE (event 'live-restored') to restart restreams.
//
// Never written: stream keys, destination URLs, tokens, chat, payments
// (those are in the database).

var fs = require('fs');
var path = require('path');

var VERSION = 1;
var DEFAULT_MAX_AGE_MS = 3 * 60 * 1000;
var MAX_ROOMS = 2000;
var MAX_LIST = 5000;

// JSON-safe copy; drops timers/functions and anything that won't serialise.
function plain(v) {
  if (v === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(v, function(k, x) {
      if (k === 'timer' || k === 'autoEndT' || typeof x === 'function') return undefined;
      if (x instanceof Set) return Array.from(x).slice(0, MAX_LIST);
      if (x instanceof Map) return undefined; // nested maps hold live sockets/votes: not carried over
      return x;
    }));
  } catch (e) { return undefined; }
}

function ids(set) { return set && typeof set.forEach === 'function' ? Array.from(set).map(String).slice(0, MAX_LIST) : []; }

// rooms: Map<roomId, room>. extras: { maps: { name: Map|Set }, invites, followersGate }.
function capture(rooms, extras, now) {
  extras = extras || {};
  var maps = extras.maps || {};
  var out = { v: VERSION, savedAt: now || Date.now(), rooms: [] };
  rooms.forEach(function(room, roomId) {
    if (out.rooms.length >= MAX_ROOMS || !room) return;
    var stage = [];
    var seen = {};
    if (room.guests) room.guests.forEach(function(g) {
      if (!g || !g.guestId || seen[g.guestId]) return;
      seen[g.guestId] = 1;
      stage.push({ userId: String(g.guestId), username: String(g.username || '').slice(0, 60), role: String(g.role || 'guest') });
    });
    // People already holding a reconnect seat keep it too.
    if (room.reconnecting) room.reconnecting.forEach(function(e, uid) {
      if (seen[uid]) return;
      seen[uid] = 1;
      stage.push({ userId: String(uid), username: String((e && e.username) || '').slice(0, 60), role: String((e && e.role) || 'guest') });
    });
    if (!room.isLive && !stage.length) return; // nothing worth carrying over
    var r = {
      id: String(roomId),
      hostUserId: room.hostUserId || null,
      isLive: !!room.isLive,
      liveStartedAt: room.liveStartedAt || null,
      streamTitle: room.streamTitle || '',
      stageLocked: !!room.stageLocked,
      panel: room.panel ? plain(room.panel) : null,
      cohostIds: ids(room.cohostIds),
      stageApproved: ids(room.stageApproved),
      stageRemoved: ids(room.stageRemoved),
      hostMuted: ids(room.hostMuted),
      stage: stage,
      settings: {},
    };
    Object.keys(maps).forEach(function(name) {
      var m = maps[name];
      if (!m) return;
      if (m instanceof Set) { if (m.has(roomId)) r.settings[name] = true; return; }
      if (m.has(roomId)) { var v = plain(m.get(roomId)); if (v !== undefined) r.settings[name] = v; }
    });
    if (extras.invites && extras.invites.dump) { var inv = extras.invites.dump(roomId); if (inv) r.invite = inv; }
    if (extras.followersGate && extras.followersGate.isOn(roomId)) r.followersOnly = extras.followersGate.hostOf(roomId) || true;
    out.rooms.push(r);
  });
  return out;
}

function write(file, snap) {
  var tmp = file + '.tmp-' + process.pid;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(snap), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// One-shot: reads and deletes. → snapshot, or null (missing, stale, unreadable).
function load(file, maxAgeMs, now) {
  var text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
  try { fs.unlinkSync(file); } catch (e) { /* already gone */ }
  var snap;
  try { snap = JSON.parse(text); } catch (e) { return null; }
  if (!snap || snap.v !== VERSION || !Array.isArray(snap.rooms)) return null;
  var age = (now || Date.now()) - Number(snap.savedAt || 0);
  if (!(age >= 0 && age <= (maxAgeMs > 0 ? maxAgeMs : DEFAULT_MAX_AGE_MS))) return null;
  return snap;
}

// deps: { getRoom(id), hold(roomId, room, userId, info), maps, invites, followersGate, onRoom(roomId, room, r) }
// → number of rooms restored.
function restore(snap, deps) {
  if (!snap || !Array.isArray(snap.rooms)) return 0;
  var maps = deps.maps || {};
  var n = 0;
  snap.rooms.slice(0, MAX_ROOMS).forEach(function(r) {
    if (!r || typeof r.id !== 'string' || !r.id) return;
    var room = deps.getRoom(r.id);
    room.hostUserId = r.hostUserId || room.hostUserId || null;
    room.isLive = !!r.isLive;
    if (r.isLive) { room.showEnded = false; room.liveStartedAt = r.liveStartedAt || Math.floor(Date.now() / 1000) /* seconds, like go-live */; room.streamTitle = String(r.streamTitle || '').slice(0, 80); }
    room.stageLocked = !!r.stageLocked;
    if (r.panel && typeof r.panel === 'object') room.panel = { on: !!r.panel.on, seats: r.panel.seats, askSeconds: r.panel.askSeconds, asker: null, prevLocked: !!r.panel.prevLocked }; // the question timer doesn't survive: the seat is free again
    if (r.cohostIds && r.cohostIds.length) room.cohostIds = new Set(r.cohostIds);
    if (r.stageApproved && r.stageApproved.length) room.stageApproved = new Set(r.stageApproved);
    if (r.stageRemoved && r.stageRemoved.length) room.stageRemoved = new Set(r.stageRemoved);
    if (r.hostMuted && r.hostMuted.length) room.hostMuted = new Set(r.hostMuted);
    var st = r.settings || {};
    Object.keys(st).forEach(function(name) {
      var m = maps[name];
      if (!m) return;
      if (m instanceof Set) { if (st[name]) m.add(r.id); } else m.set(r.id, st[name]);
    });
    if (r.invite && deps.invites && deps.invites.load) deps.invites.load(r.id, r.invite);
    (r.stage || []).forEach(function(p) {
      if (p && p.userId) deps.hold(r.id, room, String(p.userId), { username: p.username, role: p.role });
    });
    if (deps.onRoom) deps.onRoom(r.id, room, r);
    n++;
  });
  return n;
}

// Stream ids MediaMTX is still receiving from an outside encoder (OBS):
// ready paths named live/<id>, not the SFU bridge's own publish.
function stillPublishing(paths) {
  var out = [];
  (paths || []).forEach(function(p) {
    var m = /^live\/([A-Za-z0-9_-]{1,80})$/.exec(String((p && p.name) || ''));
    if (m && p.ready && p.source !== 'rtpSource' && out.length < 500) out.push(m[1]);
  });
  return out;
}

module.exports = { stillPublishing: stillPublishing, capture: capture, write: write, load: load, restore: restore, DEFAULT_MAX_AGE_MS: DEFAULT_MAX_AGE_MS };
