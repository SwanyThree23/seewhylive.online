'use strict';
// Live room preview cards (Discover): public, PII-light summaries of a room.
// Only display names and roles leave the server — never user ids or socket ids.

var MAX_STAGE_FACES   = 6;
var MAX_VISITOR_IDS   = 10000; // cap per room so a huge room can't grow memory unbounded
var SPEAKING_FRESH_MS = 10000; // a "speaking" flag older than this is treated as stale

var STAGE_ROLE_ORDER = { host: 0, cohost: 1, 'co-host': 1, moderator: 2, guest: 3 };

// Remember that userId visited this room (for "M total").
function noteVisitor(room, userId) {
  if (!room || !userId) return;
  if (!room.visitorIds) room.visitorIds = new Set();
  if (room.visitorIds.size >= MAX_VISITOR_IDS) {
    if (!room.visitorIds.has(userId)) room.visitorOverflow = (room.visitorOverflow || 0) + 1;
    return;
  }
  room.visitorIds.add(userId);
}

function noteSpeaking(room, guestId, speaking, now) {
  if (!room || !guestId) return;
  if (!room.speakingAt) room.speakingAt = new Map();
  if (speaking) room.speakingAt.set(guestId, now || Date.now());
  else room.speakingAt.delete(guestId);
}

function isSpeaking(room, guestId, now) {
  if (!room || !room.speakingAt) return false;
  var ts = room.speakingAt.get(guestId);
  return !!ts && (now - ts) < SPEAKING_FRESH_MS;
}

// stageList: output of buildGuestList(room) — [{guestId, username, role}]
function summarizeStage(room, stageList, now) {
  var list = (stageList || []).filter(function(g) { return g && g.role !== 'viewer'; });
  var faces = list.map(function(g) {
    return {
      name:     String(g.username || 'Guest').slice(0, 40),
      role:     g.role || 'guest',
      speaking: isSpeaking(room, g.guestId, now)
    };
  });
  faces.sort(function(a, b) {
    if (a.speaking !== b.speaking) return a.speaking ? -1 : 1;
    var ra = STAGE_ROLE_ORDER[a.role] != null ? STAGE_ROLE_ORDER[a.role] : 9;
    var rb = STAGE_ROLE_ORDER[b.role] != null ? STAGE_ROLE_ORDER[b.role] : 9;
    return ra - rb;
  });
  return { stageCount: list.length, stage: faces.slice(0, MAX_STAGE_FACES) };
}

function totalVisitors(room, hereNow) {
  var seen = (room && room.visitorIds ? room.visitorIds.size : 0) + (room && room.visitorOverflow || 0);
  return Math.max(seen, hereNow || 0);
}

module.exports = {
  MAX_STAGE_FACES:   MAX_STAGE_FACES,
  MAX_VISITOR_IDS:   MAX_VISITOR_IDS,
  SPEAKING_FRESH_MS: SPEAKING_FRESH_MS,
  noteVisitor:       noteVisitor,
  noteSpeaking:      noteSpeaking,
  isSpeaking:        isSpeaking,
  summarizeStage:    summarizeStage,
  totalVisitors:     totalVisitors
};
