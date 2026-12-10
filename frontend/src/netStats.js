// Latency + join time reporter.
// joinMs: how long it took to get into the room (page load → join ack on the
// first join; emit → ack on a rejoin). rttMs: media RTT from WebRTC stats when
// we're publishing, otherwise a socket round trip. Sent to the server every
// 10 s; hosts get a per-user digest back ('net-stats').

var state = { joinMs: null, rttMs: null, mediaRttMs: null, mediaAt: 0 };
var listeners = [];
var MEDIA_FRESH_MS = 15000;

function notify() {
  listeners.forEach(function(fn) { try { fn(state); } catch (e) {} });
}

export function markJoined(ms) {
  if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return;
  state.joinMs = Math.round(ms);
  notify();
}

export function setMediaRtt(ms) {
  if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return;
  state.mediaRttMs = Math.round(ms);
  state.mediaAt = Date.now();
}

export function getNetState() { return state; }

export function onNetState(fn) {
  listeners.push(fn);
  return function() { listeners = listeners.filter(function(f) { return f !== fn; }); };
}

export function startNetReporter(socket) {
  if (!socket) return function() {};
  var stopped = false;
  var probe = function() {
    if (stopped || !socket.connected) return;
    var t = Date.now();
    socket.timeout(5000).emit('net-ping', t, function(err) {
      if (err || stopped) return;
      var sockRtt = Date.now() - t;
      var useMedia = state.mediaRttMs !== null && Date.now() - state.mediaAt < MEDIA_FRESH_MS;
      state.rttMs = useMedia ? state.mediaRttMs : sockRtt;
      socket.emit('net-report', { rttMs: state.rttMs, joinMs: state.joinMs });
      notify();
    });
  };
  var first = setTimeout(probe, 1500);
  var iv = setInterval(probe, 10000);
  return function() { stopped = true; clearTimeout(first); clearInterval(iv); };
}

// "42ms", "1.3s"
export function fmtMs(ms) {
  if (typeof ms !== 'number') return '—';
  return ms < 1000 ? ms + 'ms' : (ms / 1000).toFixed(1) + 's';
}

// "just now", "3m", "1h 5m"
export function fmtSince(tsMs, now) {
  if (!tsMs) return '';
  var s = Math.max(0, Math.floor(((now || Date.now()) - tsMs) / 1000));
  if (s < 60) return 'just now';
  var m = Math.floor(s / 60);
  if (m < 60) return m + 'm';
  return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
}

export function rttColor(ms) {
  if (typeof ms !== 'number') return 'var(--muted)';
  return ms <= 120 ? '#6DBF7E' : ms <= 250 ? '#F0A500' : '#FF1A3C';
}
