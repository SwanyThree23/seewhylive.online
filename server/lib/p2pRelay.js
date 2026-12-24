'use strict';
// Direct mode: when the media server can't take a room, people's browsers
// send camera and mic straight to each other (WebRTC peer connections) and
// this server only relays the connection set-up messages.
//
// State on the room object:
//   room.mediaMode  'p2p' once the room is in direct mode
//   room.p2pPubs    Map socketId -> { userId, kinds: Set('video'|'audio') }
//   room.p2pPairs   Set of 'pubSid|subSid' the server allowed to connect
//
// Producer ids look like 'p2p:<publisher socket id>:<kind>', so the rest of
// the app (tiles, roster, new-producer / producer-closed) works unchanged.
//
// Privacy: a direct connection shows each side the other's network address.
// Viewers only get direct feeds through a TURN relay (which hides both
// addresses), unless P2P_ALLOW_DIRECT=1; people on camera together always may.

var KINDS = { video: true, audio: true };
var ID_RE = /^p2p:([A-Za-z0-9_-]{1,40}):(video|audio)$/;
var MAX_SIGNAL_BYTES = 16 * 1024;

function maxPeers(env) {
  var n = parseInt(env && env.P2P_MAX_PEERS, 10);
  return n > 0 && n <= 50 ? n : 8;
}

function forced(env) { return !!(env && env.FORCE_P2P === '1'); }
function isP2P(room) { return !!(room && room.mediaMode === 'p2p'); }
function enable(room) {
  if (!room) return;
  room.mediaMode = 'p2p';
  if (!room.p2pPubs) room.p2pPubs = new Map();
  if (!room.p2pPairs) room.p2pPairs = new Set();
}

function producerId(sid, kind) { return 'p2p:' + sid + ':' + kind; }
function parseId(id) {
  var m = ID_RE.exec(String(id || ''));
  return m ? { sid: m[1], kind: m[2] } : null;
}

// Record what a socket sends. Returns the producer list it added.
function publish(room, sid, userId, kinds) {
  enable(room);
  var cur = room.p2pPubs.get(sid) || { userId: userId, kinds: new Set() };
  var added = [];
  (Array.isArray(kinds) ? kinds : []).forEach(function(k) {
    if (!KINDS[k] || cur.kinds.has(k)) return;
    cur.kinds.add(k);
    added.push({ producerId: producerId(sid, k), guestId: userId, kind: k, appData: { source: 'p2p' } });
  });
  room.p2pPubs.set(sid, cur);
  return added;
}

// Stop some (or all) kinds. Returns the producer ids removed.
function unpublish(room, sid, kinds) {
  if (!room || !room.p2pPubs || !room.p2pPubs.has(sid)) return [];
  var cur = room.p2pPubs.get(sid);
  var drop = Array.isArray(kinds) && kinds.length ? kinds : Array.from(cur.kinds);
  var removed = [];
  drop.forEach(function(k) { if (cur.kinds.delete(k)) removed.push(producerId(sid, k)); });
  if (!cur.kinds.size) room.p2pPubs.delete(sid);
  return removed;
}

// Everything a socket was part of, when it leaves.
function forgetSocket(room, sid) {
  var removed = unpublish(room, sid);
  var peers = [];
  if (room && room.p2pPairs) {
    room.p2pPairs.forEach(function(p) {
      var a = p.split('|');
      if (a[0] === sid) peers.push(a[1]);
      else if (a[1] === sid) peers.push(a[0]);
      if (a[0] === sid || a[1] === sid) room.p2pPairs.delete(p);
    });
  }
  return { removed: removed, peers: peers };
}

function producers(room) {
  var out = [];
  if (!room || !room.p2pPubs) return out;
  room.p2pPubs.forEach(function(p, sid) {
    p.kinds.forEach(function(k) { out.push({ producerId: producerId(sid, k), guestId: p.userId, kind: k, appData: { source: 'p2p' } }); });
  });
  return out;
}

function subscriberCount(room, pubSid) {
  var n = 0;
  if (room && room.p2pPairs) room.p2pPairs.forEach(function(p) { if (p.indexOf(pubSid + '|') === 0) n++; });
  return n;
}

// A subscriber asks to receive a publisher. opts: { canReceive(sid, userId),
// onStage(sid), relay (TURN configured), env }. Returns { ok, pubSid } or { error }.
function want(room, subSid, id, opts) {
  if (!isP2P(room)) return { error: 'not-direct' };
  var p = parseId(id);
  if (!p) return { error: 'bad-id' };
  if (p.sid === subSid) return { error: 'self' };
  var pub = room.p2pPubs && room.p2pPubs.get(p.sid);
  if (!pub || !pub.kinds.has(p.kind)) return { error: 'gone' };
  if (!opts.canReceive(subSid, pub.userId)) return { error: 'forbidden' };
  var both = opts.onStage(subSid) && opts.onStage(p.sid);
  if (!both && !opts.relay && !(opts.env && opts.env.P2P_ALLOW_DIRECT === '1')) return { error: 'relay-needed' };
  var key = p.sid + '|' + subSid;
  if (!room.p2pPairs.has(key) && subscriberCount(room, p.sid) >= maxPeers(opts.env)) return { error: 'full' };
  room.p2pPairs.add(key);
  // relay: both ends must go through TURN (hides addresses from a viewer).
  // People on camera together connect directly, so a broken TURN can't stop them.
  return { ok: true, pubSid: p.sid, relay: !both && !!opts.relay };
}

// May `from` send a set-up message to `to`? Only within an allowed pair.
function maySignal(room, from, to, data) {
  if (!isP2P(room) || !room.p2pPairs) return false;
  if (!room.p2pPairs.has(from + '|' + to) && !room.p2pPairs.has(to + '|' + from)) return false;
  var size;
  try { size = JSON.stringify(data).length; } catch (e) { return false; }
  return size > 0 && size <= MAX_SIGNAL_BYTES;
}

// Viewers lose the stage (the show ended): drop their pairs.
// Returns [{ pubSid, subSid }] that were cut.
function dropSubscribers(room, subSids) {
  var cut = [];
  if (!room || !room.p2pPairs) return cut;
  var set = new Set(subSids);
  room.p2pPairs.forEach(function(p) {
    var a = p.split('|');
    if (set.has(a[1])) { room.p2pPairs.delete(p); cut.push({ pubSid: a[0], subSid: a[1] }); }
  });
  return cut;
}

module.exports = {
  forced: forced, isP2P: isP2P, enable: enable, producerId: producerId, parseId: parseId,
  publish: publish, unpublish: unpublish, forgetSocket: forgetSocket, producers: producers,
  want: want, maySignal: maySignal, dropSubscribers: dropSubscribers, maxPeers: maxPeers,
  MAX_SIGNAL_BYTES: MAX_SIGNAL_BYTES
};
