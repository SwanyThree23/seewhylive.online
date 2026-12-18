// SeeWhy LIVE embeddable player (/embed/<roomId>). Plain JS, no React: it is
// framed on other sites, so it stays small and loads hls.js only when needed.
//
// URL options (all optional):
//   t=<token>        signed watch link from the host (needed for private,
//                    paid and subscribers-only rooms)
//   autoplay=0       do not start on load (default: start, muted)
//   muted=0          try to start with sound (browsers may refuse; the
//                    player then starts muted and shows "Tap to unmute")
//   controls=0       hide the browser's video controls
//   latency=low      WebRTC (WHEP, ~0.5 s) with HLS as the fallback;
//                    default is HLS (~6-10 s, scales best)
//
// postMessage API (see docs/EMBED.md):
//   out: { source: 'seewhy-embed', event, roomId, data }
//        event = ready | live | offline | play | pause | volume | error | state
//   in:  { target: 'seewhy-embed', command, value?, id? }
//        command = play | pause | mute | unmute | setVolume | getState

import { parseOptions, sameOriginOk, deviceKind, viaSite, newViewerId, countdownText, lobbyText, splitText } from './options.js';

var opts = parseOptions(window.location);
var roomId = opts.roomId;
var token = opts.token;

var video = document.getElementById('v');
var ov = document.getElementById('ov');
var ovT = document.getElementById('ovT');
var ovS = document.getElementById('ovS');
var ovB = document.getElementById('ovB');
var unmuteBtn = document.getElementById('unmute');
var badge = document.getElementById('badge');
var coverEl = document.getElementById('cover');
var ovC = document.getElementById('ovC');
var waitInfo = null;
var waitTimer = null;

video.controls = opts.controls;
video.muted = opts.muted;

var state = 'loading';       // loading | needs-token | offline | connecting | live | error
var mode = null;             // 'whep' | 'hls'
var boundOrigin = null;      // the site a token is bound to (from /api/embed/info)
var info = null;
var hls = null;
var pc = null;
var whepResource = null;
var retryTimer = null;
var failures = 0;
var announced = false;

// ── postMessage ──────────────────────────────────────────────────────────
function post(event, data) {
  if (window.parent === window) return;
  try {
    window.parent.postMessage({ source: 'seewhy-embed', event: event, roomId: roomId, data: data || {} }, boundOrigin || '*');
  } catch (e) {}
}
function snapshot() {
  return {
    state: state, mode: mode, paused: video.paused, muted: video.muted,
    volume: Math.round(video.volume * 100) / 100,
    title: info && info.title ? info.title : null
  };
}
window.addEventListener('message', function(e) {
  if (e.source !== window.parent) return;
  if (!sameOriginOk(boundOrigin, e.origin)) return;
  var m = e.data;
  if (!m || m.target !== 'seewhy-embed' || typeof m.command !== 'string') return;
  switch (m.command) {
    case 'play': playNow(); break;
    case 'pause': video.pause(); break;
    case 'mute': video.muted = true; break;
    case 'unmute': video.muted = false; unmuteBtn.hidden = true; playNow(); break;
    case 'setVolume':
      var v = Number(m.value);
      if (isFinite(v)) { video.volume = Math.max(0, Math.min(1, v)); if (v > 0 && video.muted) { video.muted = false; unmuteBtn.hidden = true; } }
      break;
    case 'getState': post('state', Object.assign(snapshot(), { id: m.id })); break;
  }
});

// ── UI states ────────────────────────────────────────────────────────────
function setState(s, title, sub, button) {
  var prev = state;
  state = s;
  ov.setAttribute('data-state', s);
  ov.hidden = s === 'live';
  if (s !== 'offline') hideWaiting();
  badge.hidden = s !== 'live';
  ovT.textContent = title || '';
  ovS.textContent = sub || '';
  ovB.hidden = !button;
  if (button) ovB.textContent = button;
  if (s !== prev) {
    if (s === 'live') post('live', { mode: mode });
    else if (s === 'offline') post('offline', {});
  }
}
ovB.addEventListener('click', function() {
  if (state === 'paused-start') { setState('connecting', 'Connecting…'); connect(); return; }
  failures = 0;
  check();
});
unmuteBtn.addEventListener('click', function() {
  video.muted = false;
  unmuteBtn.hidden = true;
  playNow();
});

video.addEventListener('playing', function() { if (state !== 'live') setState('live'); post('play', {}); });
video.addEventListener('pause', function() { post('pause', {}); });
video.addEventListener('volumechange', function() {
  if (announced) post('volume', { volume: Math.round(video.volume * 100) / 100, muted: video.muted });
  if (!video.muted) unmuteBtn.hidden = true;
});

function playNow() {
  var p = video.play();
  if (p && p.catch) {
    p.catch(function() {
      // Autoplay with sound refused: start muted and offer the button.
      if (!video.muted) { video.muted = true; unmuteBtn.hidden = false; video.play().catch(function() {}); }
    });
  }
}

// ── Waiting screen (not live yet): cover art, title, countdown ──────────
function tickWait() {
  var t = waitInfo ? countdownText(waitInfo.startsAt, Date.now()) : '';
  ovC.textContent = t;
  ovC.hidden = !t;
}
function showWaiting(w) {
  waitInfo = w || null;
  var src = w && w.cover ? w.cover + (token ? '&t=' + encodeURIComponent(token) : '') : '';
  if (src) {
    if (coverEl.getAttribute('data-src') !== src) {
      coverEl.style.backgroundImage = 'url("' + src + '")';
      coverEl.setAttribute('data-src', src);
    }
    coverEl.hidden = false;
  } else {
    coverEl.hidden = true;
  }
  ov.classList.toggle('waiting', !!(w && (w.cover || w.startsAt || w.title)));
  clearInterval(waitTimer);
  tickWait();
  if (w && w.startsAt) waitTimer = setInterval(tickWait, 1000);
}
var lobbyEl = document.getElementById('lobby');
var TINTS = ['#FF2D78', '#d4af37', '#7FB2FF', '#B98CFF', '#4FD1C5', '#F6AD55'];
function showLobby(l) {
  var text = l ? lobbyText(l.count) : '';
  lobbyEl.hidden = !text;
  if (!text) return;
  var dots = lobbyEl.querySelector('.dots');
  dots.textContent = '';
  (l.viewers || []).slice(0, 8).forEach(function(v) {
    var d = document.createElement('span');
    var c = TINTS[Math.abs(Number(v.n) || 0) % TINTS.length];
    d.className = 'dot';
    d.style.background = c + '40';
    d.style.color = c;
    d.textContent = String(Number(v.n) || '');
    dots.appendChild(d);
  });
  lobbyEl.querySelector('.lt').textContent = text;
}
function hideWaiting() {
  lobbyEl.hidden = true;
  clearInterval(waitTimer);
  waitInfo = null;
  coverEl.hidden = true;
  ovC.hidden = true;
  ov.classList.remove('waiting');
}

// ── Teardown / retry ─────────────────────────────────────────────────────
function teardown() {
  if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
  if (pc) { try { pc.close(); } catch (e) {} pc = null; }
  if (whepResource) {
    var url = whepResource; whepResource = null;
    try { fetch(url, { method: 'DELETE', keepalive: true, headers: token ? { Authorization: 'Bearer ' + token } : {} }).catch(function() {}); } catch (e) {}
  }
  if (video.srcObject) video.srcObject = null;
  video.removeAttribute('src');
  mode = null;
}
function scheduleCheck(ms) {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(check, ms);
}
function lost(reason) {
  teardown();
  failures++;
  if (failures > 1) post('error', { message: reason || 'playback failed' });
  setState('connecting', 'Reconnecting…', '');
  scheduleCheck(Math.min(15000, 1500 * failures));
}
window.addEventListener('pagehide', teardown);

// ── Room info ────────────────────────────────────────────────────────────
function check() {
  clearTimeout(retryTimer);
  var headers = token ? { 'X-Embed-Token': token } : {};
  fetch('/api/embed/info/' + encodeURIComponent(roomId), { headers: headers, cache: 'no-store' })
    .then(function(r) { return r.json().then(function(j) { return { status: r.status, body: j }; }); })
    .then(function(res) {
      var j = res.body || {};
      if (res.status === 403) {
        teardown();
        setState('needs-token', j.reason === 'token' ? 'Link expired' : 'Private stream', j.message || 'Ask the host for a watch link.');
        post('error', { message: j.message || 'not allowed', reason: j.reason || 'gated' });
        return;
      }
      if (res.status !== 200 || !j.ok) throw new Error('info ' + res.status);
      info = j;
      if (j.origin) boundOrigin = j.origin;
      if (!announced) { announced = true; post('ready', snapshot()); }
      if (!j.live) {
        teardown();
        var w = j.waiting || null;
        setState('offline', (w && w.title) || 'Not live yet', 'The stream starts here when the host goes live.');
        showWaiting(w);
        showLobby(j.lobby);
        scheduleCheck(15000);
        return;
      }
      if (mode) return; // already playing
      if (!opts.autoplay && failures === 0 && state === 'loading') {
        setState('paused-start', info.title || 'Live now', '', 'Watch');
        return;
      }
      setState('connecting', 'Connecting…');
      connect();
    })
    .catch(function() {
      setState('error', 'Can’t reach SeeWhy LIVE', 'Retrying…', 'Retry now');
      scheduleCheck(Math.min(15000, 3000 * (++failures)));
    });
}

function connect() {
  var wantWhep = opts.latency === 'low' && info.whepReady && typeof RTCPeerConnection === 'function';
  if (wantWhep) {
    startWhep().catch(function() { teardown(); startHls(); });
  } else {
    startHls();
  }
}

// ── WHEP (WebRTC) ────────────────────────────────────────────────────────
function startWhep() {
  mode = 'whep';
  pc = new RTCPeerConnection({ bundlePolicy: 'max-bundle' });
  var my = pc;
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });
  var ms = new MediaStream();
  pc.ontrack = function(e) {
    ms.addTrack(e.track);
    if (video.srcObject !== ms) video.srcObject = ms;
    playNow();
  };
  pc.onconnectionstatechange = function() {
    if (pc !== my) return;
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') lost('webrtc ' + pc.connectionState);
    else if (pc.connectionState === 'connected') failures = 0;
  };
  return pc.createOffer()
    .then(function(o) { return my.setLocalDescription(o); })
    .then(function() { return iceGathered(my, 2000); })
    .then(function() {
      var h = { 'Content-Type': 'application/sdp' };
      if (token) h.Authorization = 'Bearer ' + token;
      return fetch(info.whep, { method: 'POST', headers: h, body: my.localDescription.sdp });
    })
    .then(function(r) {
      if (r.status !== 201) throw new Error('whep ' + r.status);
      var loc = r.headers.get('Location');
      if (loc) whepResource = new URL(loc, window.location.href).href;
      return r.text();
    })
    .then(function(sdp) {
      if (pc !== my) throw new Error('superseded');
      return my.setRemoteDescription({ type: 'answer', sdp: sdp });
    })
    .then(function() {
      // No media within 8 s → fall back to HLS.
      return new Promise(function(resolve, reject) {
        var t = setTimeout(function() { reject(new Error('whep timeout')); }, 8000);
        video.addEventListener('playing', function once() { clearTimeout(t); video.removeEventListener('playing', once); resolve(); });
      });
    });
}
function iceGathered(p, maxMs) {
  if (p.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(function(resolve) {
    var t = setTimeout(resolve, maxMs);
    p.addEventListener('icegatheringstatechange', function() {
      if (p.iceGatheringState === 'complete') { clearTimeout(t); resolve(); }
    });
  });
}

// ── HLS ──────────────────────────────────────────────────────────────────
function startHls() {
  mode = 'hls';
  var src = info.hls;
  return import('hls.js').then(function(mod) {
    var Hls = mod.default;
    if (mode !== 'hls') return;
    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        liveSyncDurationCount: 3,
        xhrSetup: function(xhr) { if (token) xhr.setRequestHeader('X-Embed-Token', token); }
      });
      var my = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, function() { playNow(); });
      hls.on(Hls.Events.ERROR, function(ev, data) {
        if (hls !== my || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) { my.recoverMediaError(); return; }
        lost('hls ' + (data.details || data.type));
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Native HLS (older iOS) cannot send headers; the token rides on the
      // playlist URL. Gated rooms play best with latency=low (WHEP) there.
      video.src = src + (token ? '?t=' + encodeURIComponent(token) : '');
      video.addEventListener('error', function onErr() { video.removeEventListener('error', onErr); lost('native hls'); });
      playNow();
    } else {
      setState('error', 'Can’t play here', 'This browser supports neither HLS nor WebRTC playback.');
    }
  });
}

// ── "Watching via the link" heartbeat (host's share row) ────────────────
var viewerId = (function() {
  try {
    var k = 'swl_embed_viewer';
    var v = sessionStorage.getItem(k);
    if (!v) { v = newViewerId(window.crypto); sessionStorage.setItem(k, v); }
    return v;
  } catch (e) { return newViewerId(window.crypto); }
})();
var seenBody = {
  viewer: viewerId,
  device: deviceKind(navigator.userAgent, navigator.maxTouchPoints || 0),
  via: viaSite(document.referrer, window.location.origin, window.parent !== window)
};
var seenTimer = null;
var saidHello = false;
function sayStillHere() {
  if (!roomId || opts.preview || state === 'needs-token' || document.hidden) return;
  var h = { 'Content-Type': 'application/json' };
  if (token) h['X-Embed-Token'] = token;
  var first = !saidHello;
  saidHello = true;
  fetch('/api/embed/seen/' + encodeURIComponent(roomId), { method: 'POST', headers: h, body: JSON.stringify(seenBody), keepalive: true })
    .then(function() { if (first && state === 'offline') scheduleCheck(300); }) // show ourselves in the lobby
    .catch(function() {});
}
function sayLeft() {
  if (!roomId || opts.preview || !navigator.sendBeacon) return;
  // sendBeacon cannot set headers: the token rides on the query string.
  var q = token ? '?t=' + encodeURIComponent(token) : '';
  try { navigator.sendBeacon('/api/embed/seen/' + encodeURIComponent(roomId) + q, new Blob([JSON.stringify({ viewer: viewerId, leave: true })], { type: 'application/json' })); } catch (e) {}
}
if (roomId) {
  setTimeout(sayStillHere, 1500);
  seenTimer = setInterval(sayStillHere, 20000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) sayStillHere(); });
  window.addEventListener('pagehide', function() { clearInterval(seenTimer); sayLeft(); });
}

// ── Read-only chat panel + "watching now" dots ─────────────────────────
var chatbar = document.getElementById('chatbar');
var chatEl = document.getElementById('chat');
var chatBtn = document.getElementById('chatBtn');
var chatList = document.getElementById('chatList');
var chatSplit = document.getElementById('chatSplit');
var chatOpen = opts.chat === 'open';
var chatSince = 0;
var chatTimer = null;
var chatSeen = {};
function setChatOpen(on) {
  chatOpen = on;
  chatEl.hidden = !on;
  chatBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
  chatBtn.hidden = on;
  if (on) chatList.scrollTop = chatList.scrollHeight;
  pollChat();
}
function addMessages(list) {
  var atBottom = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 40;
  var empty = chatList.querySelector('.e');
  (list || []).forEach(function(m) {
    if (!m || chatSeen[m.id]) return;
    chatSeen[m.id] = 1;
    if (empty) { empty.remove(); empty = null; }
    var d = document.createElement('div');
    d.className = 'm';
    var b = document.createElement('b');
    b.textContent = m.username;               // text only: never HTML from chat
    d.appendChild(b);
    d.appendChild(document.createTextNode(m.message));
    chatList.appendChild(d);
    if (m.ts > chatSince) chatSince = m.ts;
  });
  while (chatList.children.length > 80) chatList.removeChild(chatList.firstChild);
  if (!chatList.children.length) {
    var e = document.createElement('div'); e.className = 'e'; e.textContent = 'No messages yet.'; chatList.appendChild(e);
  }
  if (atBottom) chatList.scrollTop = chatList.scrollHeight;
}
function showWatchers(watching, watchers) {
  var dots = chatbar.querySelector('.dots');
  dots.textContent = '';
  (watchers || []).slice(0, 5).forEach(function(v) {
    var d = document.createElement('span');
    var c = TINTS[Math.abs(Number(v.n) || 0) % TINTS.length];
    d.className = 'dot';
    d.style.background = c + '40';
    d.style.color = c;
    d.textContent = String(Number(v.n) || '');
    dots.appendChild(d);
  });
  var shown = Math.min(5, (watchers || []).length);
  chatbar.querySelector('.more').textContent = watching > shown && shown ? '+' + (watching - shown) : '';
  dots.title = watching + ' watching now';
}
function pollChat() {
  clearTimeout(chatTimer);
  if (opts.chat === 'off' || !roomId || state === 'needs-token' || document.hidden) { chatTimer = setTimeout(pollChat, 15000); return; }
  var h = token ? { 'X-Embed-Token': token } : {};
  fetch('/api/embed/chat/' + encodeURIComponent(roomId) + (chatOpen && chatSince ? '?since=' + chatSince : ''), { headers: h, cache: 'no-store' })
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(j) {
      if (!j || !j.ok) { chatbar.hidden = true; return; }
      chatbar.hidden = false;
      chatSplit.textContent = splitText(j.stage, j.watching);
      showWatchers(j.watching, j.watchers);
      if (chatOpen) addMessages(j.messages);
    })
    .catch(function() {})
    .then(function() { chatTimer = setTimeout(pollChat, chatOpen ? 6000 : 20000); });
}
if (opts.chat !== 'off' && roomId) {
  chatBtn.addEventListener('click', function() { setChatOpen(true); });
  document.getElementById('chatClose').addEventListener('click', function() { setChatOpen(false); });
  document.getElementById('chatJoin').href = window.location.origin + '/?room=' + encodeURIComponent(roomId);
  if (chatOpen) setChatOpen(true); else setTimeout(pollChat, 1200);
}

document.getElementById('brand').href = window.location.origin + '/';
if (!roomId) {
  setState('error', 'Bad link', 'This embed link has no room id.');
} else {
  check();
}
