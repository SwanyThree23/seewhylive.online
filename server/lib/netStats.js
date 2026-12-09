'use strict';

// Per-participant network stats for hosts: latency (RTT) and join time.
// Clients report their own numbers; the server clamps them, keeps one entry per
// socket, and sends hosts a per-user digest (best RTT across a user's devices).

var MAX_RTT_MS = 10000;
var MAX_JOIN_MS = 120000;
var REPORT_MIN_GAP_MS = 4000;
var STALE_MS = 30000;
var MAX_USERS = 300;

function clampInt(v, max) {
  if (typeof v !== 'number' || !isFinite(v) || v < 0) return null;
  return Math.min(max, Math.round(v));
}

// Returns null if the report should be ignored (throttled or empty).
function acceptReport(prev, data, now) {
  if (prev && now - prev.at < REPORT_MIN_GAP_MS) return null;
  if (!data || typeof data !== 'object') return null;
  var rttMs = clampInt(data.rttMs, MAX_RTT_MS);
  var joinMs = clampInt(data.joinMs, MAX_JOIN_MS);
  if (rttMs === null && joinMs === null) return null;
  return {
    rttMs: rttMs !== null ? rttMs : (prev ? prev.rttMs : null),
    joinMs: joinMs !== null ? joinMs : (prev ? prev.joinMs : null),
    at: now
  };
}

// entries: Map socketId → { userId, rttMs, joinMs, joinedAt, at }
// Returns { [userId]: { rttMs, joinMs, joinedAt } }.
function digest(entries, now) {
  var out = {};
  var count = 0;
  entries.forEach(function(e) {
    if (!e || !e.userId || now - e.at > STALE_MS) return;
    var cur = out[e.userId];
    if (!cur) {
      if (count >= MAX_USERS) return;
      count++;
      out[e.userId] = { rttMs: e.rttMs, joinMs: e.joinMs, joinedAt: e.joinedAt || null };
      return;
    }
    if (e.rttMs !== null && (cur.rttMs === null || e.rttMs < cur.rttMs)) cur.rttMs = e.rttMs;
    if (e.joinedAt && (!cur.joinedAt || e.joinedAt < cur.joinedAt)) cur.joinedAt = e.joinedAt;
    if (cur.joinMs === null) cur.joinMs = e.joinMs;
  });
  return out;
}

module.exports = {
  REPORT_MIN_GAP_MS: REPORT_MIN_GAP_MS,
  STALE_MS: STALE_MS,
  acceptReport: acceptReport,
  digest: digest
};
