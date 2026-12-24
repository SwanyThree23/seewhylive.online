// Direct mode: browsers send camera and mic straight to each other when the
// media server can't take the room (server/lib/p2pRelay.js decides that and
// relays the set-up messages; it only allows pairs its room rules allow).
//
// One connection per (camera, watcher) pair, always offered by the person on
// camera, so the two sides never offer at once. Producer ids look like
// 'p2p:<socket id of the camera>:<video|audio>'.

var ID_RE = /^p2p:([A-Za-z0-9_-]{1,40}):(video|audio)$/;

export function isP2PId(id) { return ID_RE.test(String(id || '')); }

export function createMesh(opts) {
  // opts: { socket, iceServers, hasRelay, onTrackGone(producerId) }
  // The server says per pair whether it must go through the TURN relay
  // (a viewer's pair) or may connect directly (people on camera together).
  var socket = opts.socket;
  function config(relay) {
    return { iceServers: opts.iceServers || [], iceTransportPolicy: relay && opts.hasRelay ? 'relay' : 'all' };
  }
  var relayFor = {}; // camera socket id -> relay flag from the want reply
  var local = { video: null, audio: null };
  var paused = { video: false, audio: false };
  var outPcs = {};   // watcher socket id -> RTCPeerConnection (we send)
  var inPcs = {};    // camera socket id  -> { pc, tracks: {kind: track}, waiters: {kind: [fns]} }
  var wanted = {};   // camera socket id  -> Promise of the want reply
  var stopped = false;

  function send(to, data) { socket.emit('p2p:signal', { to: to, data: data }); }
  function myId(kind) { return 'p2p:' + socket.id + ':' + kind; }

  // ── Sending (we're on camera) ─────────────────────────────────────────
  function sendTrack(pc, kind) {
    var t = paused[kind] ? null : local[kind];
    var sender = pc.getSenders().filter(function(s) { return s._swKind === kind; })[0];
    if (sender) { sender.replaceTrack(t).catch(function() {}); return; }
    if (!local[kind]) return;
    var stream = new MediaStream([local[kind]]);
    sender = pc.addTrack(local[kind], stream);
    sender._swKind = kind;
    if (paused[kind]) sender.replaceTrack(null).catch(function() {});
  }
  function openOut(watcher, relay) {
    if (outPcs[watcher]) { try { outPcs[watcher].close(); } catch (e) {} }
    var pc = new RTCPeerConnection(config(relay));
    outPcs[watcher] = pc;
    pc.onicecandidate = function(e) { if (e.candidate) send(watcher, { r: 'pub', cand: e.candidate.toJSON() }); };
    pc.onnegotiationneeded = function() {
      pc.createOffer().then(function(o) { return pc.setLocalDescription(o); })
        .then(function() { send(watcher, { r: 'pub', sdp: pc.localDescription.toJSON() }); })
        .catch(function() {});
    };
    pc.onconnectionstatechange = function() {
      if (pc.connectionState === 'failed') { try { pc.restartIce(); } catch (e) {} }
    };
    sendTrack(pc, 'video'); sendTrack(pc, 'audio');
  }

  function publish(stream) {
    var kinds = [];
    ['video', 'audio'].forEach(function(kind) {
      var t = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
      if (!t) return;
      local[kind] = t; kinds.push(kind);
    });
    Object.keys(outPcs).forEach(function(w) { kinds.forEach(function(k) { sendTrack(outPcs[w], k); }); });
    return new Promise(function(resolve, reject) {
      socket.emit('p2p:publish', { kinds: kinds }, function(r) {
        if (r && r.ok) resolve(kinds); else reject(new Error((r && r.error) || 'publish failed'));
      });
    });
  }
  function replaceTrack(kind, track) {
    local[kind] = track || null;
    Object.keys(outPcs).forEach(function(w) { sendTrack(outPcs[w], kind); });
  }
  function setPaused(kind, on) {
    paused[kind] = !!on;
    Object.keys(outPcs).forEach(function(w) { sendTrack(outPcs[w], kind); });
  }
  function unpublish(kind) {
    local[kind] = null;
    Object.keys(outPcs).forEach(function(w) { sendTrack(outPcs[w], kind); });
    socket.emit('p2p:unpublish', { kinds: [kind] });
  }

  // ── Receiving (we watch a camera) ────────────────────────────────────
  function gone(cam) {
    var e = inPcs[cam];
    delete inPcs[cam]; delete wanted[cam];
    if (!e) return;
    try { e.pc.close(); } catch (x) {}
    ['video', 'audio'].forEach(function(k) {
      (e.waiters[k] || []).forEach(function(w) { w.reject(new Error('gone')); });
      if (opts.onTrackGone) opts.onTrackGone('p2p:' + cam + ':' + k);
    });
  }
  function inEntry(cam) {
    if (inPcs[cam]) return inPcs[cam];
    // Unknown yet (the offer beat the reply): relay if we can, the private choice.
    var pc = new RTCPeerConnection(config(relayFor[cam] !== undefined ? relayFor[cam] : true));
    var e = { pc: pc, tracks: {}, waiters: {}, pendingCands: [] };
    inPcs[cam] = e;
    pc.onicecandidate = function(ev) { if (ev.candidate) send(cam, { r: 'sub', cand: ev.candidate.toJSON() }); };
    pc.ontrack = function(ev) {
      var k = ev.track.kind;
      e.tracks[k] = ev.track;
      (e.waiters[k] || []).forEach(function(w) { w.resolve(new MediaStream([ev.track])); });
      e.waiters[k] = [];
      ev.track.addEventListener('ended', function() { if (opts.onTrackGone) opts.onTrackGone('p2p:' + cam + ':' + k); });
    };
    pc.onconnectionstatechange = function() {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone(cam);
    };
    return e;
  }

  function subscribe(id) {
    var m = ID_RE.exec(String(id || ''));
    if (!m) return Promise.reject(new Error('bad id'));
    var cam = m[1], kind = m[2];
    if (stopped) return Promise.reject(new Error('stopped'));
    var e = inPcs[cam];
    if (e && e.tracks[kind] && e.tracks[kind].readyState !== 'ended') return Promise.resolve(new MediaStream([e.tracks[kind]]));
    if (!wanted[cam]) {
      wanted[cam] = new Promise(function(resolve, reject) {
        socket.emit('p2p:want', { producerId: id }, function(r) {
          if (r && r.ok && r.relay && !opts.hasRelay) reject(new Error('relay-needed'));
          else if (r && r.ok) { relayFor[cam] = !!r.relay; resolve(); } else reject(new Error((r && r.error) || 'refused'));
        });
      });
      wanted[cam].catch(function() { delete wanted[cam]; });
    }
    return wanted[cam].then(function() {
      var en = inEntry(cam);
      if (en.tracks[kind] && en.tracks[kind].readyState !== 'ended') return new MediaStream([en.tracks[kind]]);
      return new Promise(function(resolve, reject) {
        (en.waiters[kind] = en.waiters[kind] || []).push({ resolve: resolve, reject: reject });
        setTimeout(function() { reject(new Error('timeout')); }, 20000);
      });
    });
  }

  // ── Set-up messages ───────────────────────────────────────────────────
  var onSignal = function(msg) {
    if (!msg || !msg.from || !msg.data || stopped) return;
    var d = msg.data, from = msg.from;
    if (d.r === 'pub') {
      // From a camera we watch (only after our want was accepted)
      if (!wanted[from]) return;
      if (relayFor[from] && !opts.hasRelay) return;
      var e = inEntry(from);
      if (d.sdp) {
        e.pc.setRemoteDescription(d.sdp)
          .then(function() { e.pendingCands.splice(0).forEach(function(c) { e.pc.addIceCandidate(c).catch(function() {}); }); return e.pc.createAnswer(); })
          .then(function(a) { return e.pc.setLocalDescription(a); })
          .then(function() { send(from, { r: 'sub', sdp: e.pc.localDescription.toJSON() }); })
          .catch(function() {});
      } else if (d.cand) {
        if (e.pc.remoteDescription) e.pc.addIceCandidate(d.cand).catch(function() {});
        else e.pendingCands.push(d.cand);
      }
    } else if (d.r === 'sub') {
      // From someone watching us
      var pc = outPcs[from];
      if (!pc) return;
      if (d.sdp) pc.setRemoteDescription(d.sdp).catch(function() {});
      else if (d.cand) pc.addIceCandidate(d.cand).catch(function() {});
    }
  };
  var onWant = function(msg) {
    if (!msg || !msg.from || stopped) return;
    var relay = msg.relay !== false;
    // Must go through the relay and we have none: don't connect directly.
    if (relay && !opts.hasRelay) return;
    openOut(msg.from, relay);
  };
  var onPeerLeft = function(msg) {
    if (!msg || !msg.peer) return;
    if (outPcs[msg.peer]) { try { outPcs[msg.peer].close(); } catch (e) {} delete outPcs[msg.peer]; }
    gone(msg.peer);
  };
  var onStop = function() {
    Object.keys(outPcs).forEach(function(w) { try { outPcs[w].close(); } catch (e) {} });
    outPcs = {}; local = { video: null, audio: null };
  };
  var onReset = function() {
    onStop();
    Object.keys(inPcs).forEach(gone);
  };
  socket.on('p2p:signal', onSignal);
  socket.on('p2p:want', onWant);
  socket.on('p2p:peer-left', onPeerLeft);
  socket.on('p2p:stop', onStop);
  socket.on('p2p:reset', onReset);

  function stop() {
    stopped = true;
    onReset();
    socket.off('p2p:signal', onSignal);
    socket.off('p2p:want', onWant);
    socket.off('p2p:peer-left', onPeerLeft);
    socket.off('p2p:stop', onStop);
    socket.off('p2p:reset', onReset);
  }

  return {
    publish: publish, replaceTrack: replaceTrack, setPaused: setPaused, unpublish: unpublish,
    subscribe: subscribe, stop: stop, myId: myId,
    counts: function() { return { sending: Object.keys(outPcs).length, watching: Object.keys(inPcs).length }; }
  };
}
