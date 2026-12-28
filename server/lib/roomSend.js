'use strict';
// ➡️ Send everyone to another room: the host (or their 🤖 Autopilot) sends the
// audience on to another live show, e.g. a friend's, when theirs ends.
// Viewers get a 10-second card with "Go now" and "Stay here"; nobody is moved
// without seeing it. Only public, live rooms with a host can be a target.

var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var COOLDOWN_MS = 60000;
var SECONDS = 10;

// A room link ("https://…/?room=abc", "…/r/abc", "…/watch/abc") or a bare code → "abc", else null.
function parseTarget(input) {
  var s = String(input == null ? '' : input).trim().slice(0, 300);
  if (!s) return null;
  if (ROOM_ID_RE.test(s)) return s;
  var u; try { u = new URL(s); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  var q = u.searchParams.get('room');
  if (q && ROOM_ID_RE.test(q)) return q;
  var m = u.pathname.match(/^\/(?:r|room|watch|live)\/([A-Za-z0-9_-]{1,64})\/?$/);
  return m ? m[1] : null;
}

function create(deps) {
  var now = deps.now || Date.now;
  var last = new Map(); // fromRoom → when it last sent
  // → { ok, to, title, hostName, seconds } or { ok: false, error }
  function check(fromRoom, input) {
    var to = parseTarget(input);
    if (!to) return { ok: false, error: 'Paste a room link or code' };
    if (to === fromRoom) return { ok: false, error: 'That\u2019s this room' };
    var t = deps.liveRooms().filter(function(r) { return r.roomId === to; })[0];
    if (!t || !t.isLive || !t.hasHost) return { ok: false, error: 'That room isn\u2019t live right now' };
    return { ok: true, to: to, title: String(t.title || '').slice(0, 120), hostName: String(t.hostName || '').slice(0, 40) };
  }
  function send(fromRoom, input, by) {
    var c = check(fromRoom, input);
    if (!c.ok) return c;
    if (last.has(fromRoom) && now() - last.get(fromRoom) < COOLDOWN_MS) return { ok: false, error: 'You just sent everyone. Try again in a minute.' };
    last.set(fromRoom, now());
    var msg = { to: c.to, title: c.title, hostName: c.hostName, by: String(by || '').slice(0, 40), seconds: SECONDS };
    deps.emit(fromRoom, msg);
    return Object.assign({ ok: true }, msg);
  }
  function forget(roomId) { last.delete(roomId); }
  return { check: check, send: send, forget: forget };
}

module.exports = { create: create, parseTarget: parseTarget, COOLDOWN_MS: COOLDOWN_MS, SECONDS: SECONDS };
