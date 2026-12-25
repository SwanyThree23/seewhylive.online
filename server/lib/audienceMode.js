'use strict';
// Large audiences. Every viewer used to get a direct WebRTC connection to the
// media server, and a room's media runs on one CPU core, so a big crowd could
// overload it. Past AUDIENCE_RTC_MAX direct viewers in a room, new viewers
// watch the room's HLS feed instead (the same program feed restreams use; a
// few seconds behind), from a CDN when HLS_CDN_BASE is set.
//
// Safe by default:
// - only when the room's HLS playlist is actually being written (fresh), so
//   nobody is sent to a feed that isn't there;
// - private, paid, subscriber-only and followers-only rooms never use the CDN
//   (a CDN would serve them to anyone); they use the server's own /hls/,
//   which checks the viewer's sign-in (nginx auth_request);
// - people on camera, co-hosts and hosts always stay on WebRTC;
// - the browser falls back to WebRTC if HLS doesn't start (audience-fallback).

var DEFAULT_MAX = 250;
var FRESH_MS = 15000;

function limit(env) {
  var v = parseInt(env && env.AUDIENCE_RTC_MAX, 10);
  if (v === 0) return 0; // off
  return v > 0 ? v : DEFAULT_MAX;
}

function cdnBase(env) {
  var b = String((env && env.HLS_CDN_BASE) || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/.test(b) ? b : '';
}

function playlistPath(roomId) { return '/hls/live/' + encodeURIComponent(roomId) + '/index.m3u8'; }

// opts: { role, rtcViewers, max, hlsAgeMs, gated, cdn, roomId }
// → null (WebRTC as before) or { mode: 'hls', url, cdn: bool, auth: bool }
function decide(opts) {
  if (!opts || opts.role !== 'viewer') return null;
  if (!(opts.max > 0) || opts.rtcViewers < opts.max) return null;
  if (!(opts.hlsAgeMs >= 0 && opts.hlsAgeMs < FRESH_MS)) return null;
  var p = playlistPath(opts.roomId);
  if (!opts.gated && opts.cdn) return { mode: 'hls', url: opts.cdn + p, cdn: true, auth: false };
  return { mode: 'hls', url: p, cdn: false, auth: !!opts.gated };
}

module.exports = { decide: decide, limit: limit, cdnBase: cdnBase, playlistPath: playlistPath, DEFAULT_MAX: DEFAULT_MAX, FRESH_MS: FRESH_MS };
