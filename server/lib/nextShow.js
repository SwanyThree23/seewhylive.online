'use strict';
// The next scheduled show for a room's host, so viewers who arrive before the
// host goes live see a countdown instead of an empty room.

var LATE_GRACE_S = 2 * 60 * 60; // keep showing a show up to 2 h after its start time

function forRoom(db, roomId, nowMs) {
  if (!roomId) return null;
  var now = Math.floor((nowMs || Date.now()) / 1000);
  try {
    var room = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(String(roomId));
    if (!room || !room.host_id) return null;
    var row = db.prepare('SELECT id, title, scheduled_at FROM schedules WHERE creator_id = ? AND scheduled_at > ? ORDER BY scheduled_at ASC LIMIT 1')
      .get(room.host_id, now - LATE_GRACE_S);
    if (!row) return null;
    return { id: row.id, title: String(row.title || '').slice(0, 120), startsAt: row.scheduled_at * 1000 };
  } catch (e) { return null; }
}

module.exports = { forRoom: forRoom, LATE_GRACE_S: LATE_GRACE_S };
