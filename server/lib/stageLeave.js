'use strict';
// "Leave room" while on camera: this device stops sending and becomes a
// viewer. Pure helpers so the per-device rules can be tested.

// Close this socket's own camera/mic producers. Returns the ids the room
// should drop (program mixes and audio-stage producers are handled elsewhere).
function closeOwnProducers(socket, h) {
  var ids = socket.data.ownedProducerIds || [];
  var out = [];
  ids.forEach(function(pid) {
    var info = h.info(pid) || {};
    h.close(pid);
    if (info.appData && info.appData.source === 'program') return;
    if (h.isStage(info)) return;
    out.push(pid);
  });
  socket.data.ownedProducerIds = null;
  return out;
}

// Move this socket from the stage to the audience. Returns true when the
// same person is still on stage from another device.
function moveToViewers(room, socket) {
  var seat = room.guests.get(socket.id);
  room.guests.delete(socket.id);
  room.viewers.add(socket.id);
  socket.data.role = 'viewer';
  if (!seat) return false;
  var still = false;
  room.guests.forEach(function(g) { if (g.guestId === seat.guestId) still = true; });
  return still;
}

module.exports = { closeOwnProducers: closeOwnProducers, moveToViewers: moveToViewers };
