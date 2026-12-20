'use strict';
// Per-room log of role changes for the crew's audit strip: who changed whose
// role, from what to what, and when. In memory, newest last, MAX per room;
// it goes when the room empties (index.js _dropRoomIfEmpty → clear).
//
//   record(roomId, { actorId, actorName, targetId, targetName, from, to }) → entry | null
//   list(roomId) → [entry]   (copies)
//   clear(roomId)

var ROLES = { host: 1, cohost: 1, producer: 1, guest: 1, stage: 1, backstage: 1, viewer: 1, audience: 1, removed: 1 };
var MAX = 50;

function name(s) { return String(s || '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 32); }

function create(opts) {
  opts = opts || {};
  var now = opts.now || function() { return Date.now(); };
  var max = opts.max || MAX;
  var logs = new Map();
  var seq = 0;

  function record(roomId, e) {
    if (!roomId || !e || !e.targetId) return null;
    var from = String(e.from || ''), to = String(e.to || '');
    if (!ROLES[from] || !ROLES[to] || from === to) return null;
    var entry = {
      id: ++seq,
      at: now(),
      actorId: String(e.actorId || '').slice(0, 64) || null,
      actorName: name(e.actorName) || 'Host',
      targetId: String(e.targetId).slice(0, 64),
      targetName: name(e.targetName) || 'Someone',
      from: from,
      to: to
    };
    var l = logs.get(roomId);
    if (!l) { l = []; logs.set(roomId, l); }
    l.push(entry);
    if (l.length > max) l.splice(0, l.length - max);
    return Object.assign({}, entry);
  }

  function list(roomId) { return (logs.get(roomId) || []).map(function(x) { return Object.assign({}, x); }); }
  function clear(roomId) { logs.delete(roomId); }

  return { record: record, list: list, clear: clear };
}

module.exports = { create: create, MAX: MAX };
