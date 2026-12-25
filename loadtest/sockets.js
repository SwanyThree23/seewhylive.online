#!/usr/bin/env node
'use strict';
// Socket load test: many rooms, each with a host who goes live, signed-in
// viewers who join, and some of them chatting. Measures what users feel:
//   - time to connect and to join a room (the join-room answer),
//   - chat delivery time (sent -> every viewer in the room has it),
//   - /api/health response time while loaded,
//   - drops and refusals,
//   - and, on the same machine, the server's CPU and memory.
//
// Media (cameras, WebRTC) is measured separately by loadtest/media.js.
//
//   LT_URL=https://staging.example LT_JWT_SECRET=<staging JWT_SECRET> \
//     node loadtest/sockets.js --rooms 10 --viewers 100 --chat 2 --secs 60
//
// Refuses to run against the production site: staging or local only.

var crypto = require('crypto');
var jwt = require('jsonwebtoken');
var { io } = require('socket.io-client');

function arg(name, dflt) {
  var i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] !== undefined ? Number(process.argv[i + 1]) : dflt;
}
var URL_ = String(process.env.LT_URL || 'http://127.0.0.1:4321').replace(/\/+$/, '');
var SECRET = process.env.LT_JWT_SECRET;
var TENANT = process.env.LT_TENANT || '00000000-0000-0000-0000-000000000001';
var ROOMS = arg('rooms', 5);
var VIEWERS = arg('viewers', 50);         // per room
var CHAT = arg('chat', 1);                // chat messages per second, per room
var SECS = arg('secs', 30);               // steady-state time after everyone joined
var RAMP = arg('ramp', 50);               // new connections per second
var SERVER_PID = Number(process.env.LT_SERVER_PID || 0);

if (!SECRET) { console.error('Set LT_JWT_SECRET to the target server\'s JWT_SECRET (staging or local only).'); process.exit(2); }
if (/(^|\.)seewhylive\.online$/i.test(new URL(URL_).hostname) && process.env.LT_I_MEAN_PRODUCTION !== 'yes') {
  console.error('Refusing to load-test the production site. Use a staging copy.'); process.exit(2);
}

var wait = function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };
var tok = function(id, name) { return jwt.sign({ userId: id, role: 'standard', username: name, tenantId: TENANT }, SECRET, { expiresIn: '2h' }); };
function pct(a, p) { if (!a.length) return null; var s = a.slice().sort(function(x, y) { return x - y; }); return Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]); }
function sum(a) { return { n: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99), max: a.length ? Math.round(a.reduce(function(m, x) { return x > m ? x : m; }, -Infinity)) : null }; }

var M = { connect: [], join: [], chat: [], health: [], errors: {}, drops: 0, refused: {}, chatSent: 0, chatGot: 0 };
var err = function(k) { M.errors[k] = (M.errors[k] || 0) + 1; };
var sockets = [];

// /proc sampling of the server process + its mediasoup workers (same machine only)
var fs = require('fs');
function cpuTicks(pid) { try { var f = fs.readFileSync('/proc/' + pid + '/stat', 'utf8').split(') ')[1].split(' '); return Number(f[11]) + Number(f[12]); } catch (e) { return null; } }
function rssMb(pid) { try { return Math.round(Number(fs.readFileSync('/proc/' + pid + '/statm', 'utf8').split(' ')[1]) * 4096 / 1048576); } catch (e) { return null; } }
var cpuSamples = [], rssSamples = [];
function startSampler() {
  if (!SERVER_PID) return function() {};
  var last = cpuTicks(SERVER_PID), lastT = Date.now();
  var t = setInterval(function() {
    var now = cpuTicks(SERVER_PID), nowT = Date.now();
    if (now != null && last != null) cpuSamples.push((now - last) / 100 / ((nowT - lastT) / 1000) * 100);
    rssSamples.push(rssMb(SERVER_PID)); last = now; lastT = nowT;
  }, 1000);
  return function() { clearInterval(t); };
}

function connect(id, name) {
  return new Promise(function(resolve) {
    var t0 = Date.now();
    var s = io(URL_, { auth: { token: tok(id, name) }, transports: ['websocket'], reconnection: false, timeout: 20000, forceNew: true });
    s.uid = id; s.tok = tok(id, name); s.name = name;
    s.on('connect', function() { M.connect.push(Date.now() - t0); resolve(s); });
    s.on('connect_error', function(e) { err('connect: ' + String(e.message).slice(0, 60)); resolve(null); });
    s.on('disconnect', function(r) { if (!s.closing) { M.drops++; err('disconnect: ' + r); } });
    s.on('chat-refused', function(d) { M.refused[d && d.reason] = (M.refused[d && d.reason] || 0) + 1; });
    sockets.push(s);
  });
}
function join(s, roomId, role) {
  return new Promise(function(resolve) {
    var t0 = Date.now(), done = false;
    var to = setTimeout(function() { if (!done) { done = true; err('join timeout'); resolve(false); } }, 20000);
    s.emit('join-room', { roomId: roomId, role: role, token: s.tok, username: s.name, birthDate: '1990-01-01' }, function(a) {
      if (done) return; done = true; clearTimeout(to);
      if (a && a.error) { err('join: ' + String(a.error).slice(0, 60)); return resolve(false); }
      M.join.push(Date.now() - t0); resolve(true);
    });
  });
}

(async function() {
  console.log('Target ' + URL_ + ': ' + ROOMS + ' rooms x ' + VIEWERS + ' viewers (' + ROOMS * (VIEWERS + 1) + ' sockets), ' + CHAT + ' chat/s per room, ramp ' + RAMP + '/s, ' + SECS + ' s steady');
  var stop = startSampler();
  var rooms = [];
  for (var r = 0; r < ROOMS; r++) {
    var roomId = crypto.randomUUID();
    var host = await connect(crypto.randomUUID(), 'LT Host ' + r);
    if (!host) continue;
    if (!(await join(host, roomId, 'host'))) continue;
    await new Promise(function(res) { host.emit('go-live', { roomId: roomId, streamTitle: 'Load test ' + r, destinations: [] }, function() { res(); }); setTimeout(res, 5000); });
    rooms.push({ id: roomId, host: host, viewers: [] });
  }
  // Viewers, interleaved across rooms, at RAMP per second
  var pending = [];
  for (var v = 0; v < VIEWERS; v++) {
    for (var k = 0; k < rooms.length; k++) {
      (function(room, i) {
        pending.push(connect(crypto.randomUUID(), 'LT Viewer ' + i).then(function(s) {
          if (!s) return;
          s.on('chat-message', function(m) {
            // The send time is in base 36 with letters: the chat guard hides long digit runs as phone numbers.
            var x = /^lt-([a-z0-9]+)-/.exec(m && m.message || '');
            if (x) { M.chat.push(Date.now() - parseInt(x[1], 36)); M.chatGot++; }
          });
          return join(s, room.id, 'viewer').then(function(ok) { if (ok) room.viewers.push(s); });
        }));
      })(rooms[k], v);
      await wait(1000 / RAMP);
    }
  }
  await Promise.all(pending);
  var joined = rooms.reduce(function(n, x) { return n + x.viewers.length; }, 0);
  console.log('Joined: ' + rooms.length + ' hosts live, ' + joined + ' viewers');

  // Steady state: chat from rotating viewers (each sender at most every 2 s: the server allows one per 0.5 s)
  var expectedPerMsg = {};
  var chatTimers = rooms.map(function(room) {
    var i = 0;
    return CHAT > 0 && room.viewers.length ? setInterval(function() {
      var s = room.viewers[i++ % room.viewers.length];
      s.emit('chat-message', { message: 'lt-' + Date.now().toString(36) + '- hello from the load test' });
      M.chatSent++; expectedPerMsg[room.id] = room.viewers.length;
    }, 1000 / CHAT) : null;
  });
  var healthT = setInterval(function() {
    var t0 = Date.now();
    fetch(URL_ + '/api/health').then(function(r) { return r.text().then(function() { if (r.ok) M.health.push(Date.now() - t0); else err('health ' + r.status); }); }).catch(function() { err('health failed'); });
  }, 1000);
  await wait(SECS * 1000);
  chatTimers.forEach(function(t) { if (t) clearInterval(t); });
  clearInterval(healthT);
  await wait(2000);
  stop();

  var expected = rooms.reduce(function(n, x) { return n + x.viewers.length; }, 0) / Math.max(1, rooms.length) * M.chatSent;
  var out = {
    target: URL_, rooms: rooms.length, viewersJoined: joined, socketsOpen: sockets.filter(function(s) { return s.connected; }).length,
    connectMs: sum(M.connect), joinMs: sum(M.join), chatDeliveryMs: sum(M.chat),
    chat: { sent: M.chatSent, deliveries: M.chatGot, expectedDeliveries: Math.round(expected), deliveredPct: expected ? Math.round(M.chatGot / expected * 1000) / 10 : null, refused: M.refused },
    healthMs: sum(M.health), drops: M.drops, errors: M.errors,
    loadClientCpuPct: Math.round((process.cpuUsage().user + process.cpuUsage().system) / 1e4 / process.uptime()),
    server: SERVER_PID ? { cpuPctAvg: cpuSamples.length ? Math.round(cpuSamples.reduce(function(a, b) { return a + b; }, 0) / cpuSamples.length) : null, cpuPctMax: cpuSamples.length ? Math.round(Math.max.apply(null, cpuSamples)) : null, rssMbMax: Math.max.apply(null, rssSamples.filter(Boolean)) } : 'set LT_SERVER_PID to sample CPU/memory (same machine only)',
  };
  console.log(JSON.stringify(out, null, 1));
  sockets.forEach(function(s) { s.closing = true; s.close(); });
  setTimeout(function() { process.exit(0); }, 500);
})().catch(function(e) { console.error(e); process.exit(1); });
