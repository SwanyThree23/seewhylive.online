// Audio Stage voice over the SFU.
//
// A speaker sends their mic (appData.source 'audio-stage'); everyone on the
// stage tab plays every other speaker. The server lists each speaker's
// producerId in audio-stage-state / audio-stage-update, so sync() is all the
// tab has to call when that list changes.
import { withIce } from './webrtc.js';

var SOURCE = 'audio-stage';

// The producer ids this client should be hearing: every speaker but itself.
export function wantedProducers(speakers, myStageId) {
  var out = [];
  (speakers || []).forEach(function(s) {
    if (s && s.producerId && s.stageId !== myStageId && out.indexOf(s.producerId) === -1) out.push(s.producerId);
  });
  return out;
}

function ask(socket, ev, data, ms) {
  return new Promise(function(resolve, reject) {
    var t = setTimeout(function() { reject(new Error(ev + ' timed out')); }, ms || 10000);
    socket.emit(ev, data || {}, function(d) {
      clearTimeout(t);
      if (d && d.error) reject(new Error(d.error)); else resolve(d);
    });
  });
}

export function createStageAudio(socket, opts) {
  opts = opts || {};
  var device = null, ice = null, loading = null;
  var sendT = null, recvT = null, sendP = null, recvP = null;
  var producer = null;
  var consumers = {};   // producerId -> { consumer, el }
  var pending = {};
  var closed = false;
  var volume = 1;

  function load() {
    if (loading) return loading;
    loading = (async function() {
      var ms = opts.mediasoupClient || await import(/* @vite-ignore */ 'mediasoup-client');
      device = new ms.Device();
      var caps = await ask(socket, 'get-rtp-capabilities', {});
      await device.load({ routerRtpCapabilities: caps.routerRtpCapabilities });
      try {
        var c = await ask(socket, 'turn-credentials', {}, 3000);
        if (c && c.ok && Array.isArray(c.iceServers) && c.iceServers.length) ice = c.iceServers;
      } catch (e) { /* direct path only */ }
    })();
    loading.catch(function() { loading = null; });
    return loading;
  }

  function wire(t) {
    t.on('connect', function(p, ok, fail) {
      ask(socket, 'transport-connect', { transportId: t.id, dtlsParameters: p.dtlsParameters }).then(function() { ok(); }, fail);
    });
  }

  function recvTransport() {
    if (recvP) return recvP;
    recvP = (async function() {
      await load();
      var params = await ask(socket, 'create-transport', { direction: 'recv' });
      recvT = device.createRecvTransport(withIce(params, ice));
      wire(recvT);
      return recvT;
    })();
    recvP.catch(function() { recvP = null; });
    return recvP;
  }

  function sendTransport() {
    if (sendP) return sendP;
    sendP = (async function() {
      await load();
      var params = await ask(socket, 'create-transport', { direction: 'send' });
      sendT = device.createSendTransport(withIce(params, ice));
      wire(sendT);
      sendT.on('produce', function(p, ok, fail) {
        ask(socket, 'produce', { transportId: sendT.id, kind: p.kind, rtpParameters: p.rtpParameters, appData: { source: SOURCE } })
          .then(function(d) { ok({ id: d.producerId }); }, fail);
      });
      return sendT;
    })();
    sendP.catch(function() { sendP = null; });
    return sendP;
  }

  async function publish(track) {
    if (closed || !track) return null;
    await unpublish();
    var t = await sendTransport();
    producer = await t.produce({ track: track, stopTracks: false, codecOptions: { opusDtx: true, opusFec: true } });
    return producer.id;
  }

  async function unpublish() {
    var p = producer;
    producer = null;
    if (!p) return;
    try { p.close(); } catch (e) {}
    socket.emit('producer-closed', { producerId: p.id });
  }

  function drop(pid) {
    var c = consumers[pid];
    delete consumers[pid];
    if (!c) return;
    try { c.consumer.close(); } catch (e) {}
    if (c.el) { c.el.srcObject = null; if (c.el.parentNode) c.el.parentNode.removeChild(c.el); }
  }

  async function listen(pid) {
    if (consumers[pid] || pending[pid] || closed) return;
    pending[pid] = true;
    try {
      var t = await recvTransport();
      var params = await ask(socket, 'consume', { transportId: t.id, producerId: pid, rtpCapabilities: device.rtpCapabilities });
      var consumer = await t.consume(params);
      if (closed) { consumer.close(); return; }
      var el = opts.makeAudio ? opts.makeAudio() : document.createElement('audio');
      el.autoplay = true;
      el.volume = volume;
      el.srcObject = new MediaStream([consumer.track]);
      if (!opts.makeAudio && document.body) { el.style.display = 'none'; document.body.appendChild(el); }
      var played = el.play && el.play();
      if (played && played.catch) played.catch(function() { if (opts.onBlocked) opts.onBlocked(); });
      consumers[pid] = { consumer: consumer, el: el };
      consumer.on('producerclose', function() { drop(pid); });
      consumer.on('transportclose', function() { drop(pid); });
    } catch (e) {
      if (opts.onError) opts.onError(e);
    } finally {
      delete pending[pid];
    }
  }

  // Hear exactly the speakers listed (minus yourself).
  function sync(speakers, myStageId) {
    if (closed) return;
    var want = wantedProducers(speakers, myStageId);
    Object.keys(consumers).forEach(function(pid) { if (want.indexOf(pid) === -1) drop(pid); });
    want.forEach(function(pid) { listen(pid); });
  }

  // After a browser blocked autoplay: call from a click.
  function resumePlayback() {
    Object.keys(consumers).forEach(function(pid) {
      var el = consumers[pid].el;
      if (el && el.play) { var r = el.play(); if (r && r.catch) r.catch(function() {}); }
    });
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    Object.keys(consumers).forEach(function(pid) { if (consumers[pid].el) consumers[pid].el.volume = volume; });
  }

  async function close() {
    closed = true;
    await unpublish();
    Object.keys(consumers).forEach(drop);
    [sendT, recvT].forEach(function(t) {
      if (!t) return;
      socket.emit('close-transport', { transportId: t.id });
      try { t.close(); } catch (e) {}
    });
    sendT = recvT = sendP = recvP = null;
  }

  return {
    publish: publish, unpublish: unpublish, sync: sync, close: close,
    resumePlayback: resumePlayback, setVolume: setVolume,
    hearing: function() { return Object.keys(consumers); },
    producerId: function() { return producer ? producer.id : null; },
  };
}
