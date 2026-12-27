import { micProduceOptions } from './audioPro.js';
import { createMesh, isP2PId } from './p2pMesh.js';
// Lazy-loaded so bundlers without mediasoup-client installed (e.g. the Base44
// preview build) don't fail static analysis. At runtime (VPS) the dynamic
// import resolves against the real package.
var _mediasoupClient = null;
async function _getMediasoupClient() {
  if (!_mediasoupClient) {
    _mediasoupClient = await import(/* @vite-ignore */ 'mediasoup-client');
  }
  return _mediasoupClient;
}

// Adds TURN servers to mediasoup transport options when there are any.
export function withIce(params, iceServers) {
  if (!iceServers || !iceServers.length) return params;
  return Object.assign({}, params, { iceServers: iceServers });
}

class SeeWhyRTC {
  constructor() {
    this.mode = 'sfu';   // 'p2p' in direct mode (p2pMesh.js)
    this.mesh = null;
    this.device = null;
    this.socket = null;
    this.roomId = null;
    this.userId = null;
    this.role = null;
    this.sendTransport = null;
    this.recvTransport = null;
    this.producers = {};
    this.programProducers = {};   // Phase 3: host stage composite → RTMP bridge
    this.consumers = {};
    this.listeners = {};
    this.statsInterval = null;
    this._connecting = false;
    this._lastConnectParams = null;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._netChangeHandler = null;
    this._subscribePending = {}; // producerId → in-flight Promise to prevent duplicate consumers
    this._visibilityHandler = null;
  }

  async connect(socket, roomId, userId, role) {
    // The server put this room in direct mode (join ack mediaMode: 'p2p').
    if (socket && socket.swMediaMode === 'p2p') return this.connectP2P(socket, roomId, userId, role);
    if (this._connecting) return;
    this._connecting = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this._lastConnectParams = { socket: socket, roomId: roomId, userId: userId, role: role };
    // On tab focus after backgrounding, check if transports failed while throttled
    // (browsers suspend WebRTC keepalives in background tabs, so ICE can silently fail).
    if (!this._visibilityHandler && typeof document !== 'undefined') {
      var _self = this;
      this._visibilityHandler = function() {
        if (document.visibilityState !== 'visible') return;
        if (_self.sendTransport && _self.sendTransport.connectionState === 'failed') _self._scheduleReconnect();
        else if (_self.recvTransport && _self.recvTransport.connectionState === 'failed') _self._scheduleReconnect();
      };
      document.addEventListener('visibilitychange', this._visibilityHandler);
    }
    // Listen for network changes — speeds up reconnect after WiFi↔mobile switch by
    // triggering _scheduleReconnect immediately instead of waiting for ICE timeout (~30s).
    if (!this._netChangeHandler && navigator && navigator.connection) {
      var self = this;
      this._netChangeHandler = function() {
        if (self.sendTransport && self.sendTransport.connectionState !== 'connected') {
          self._scheduleReconnect();
        }
      };
      navigator.connection.addEventListener('change', this._netChangeHandler);
    }
    try {
      if (this.statsInterval) { clearInterval(this.statsInterval); this.statsInterval = null; }
      // Fire beforeReconnect with the current tracks so components can save refs
      // for re-publish after the new send transport is ready.
      var _savedTracks = {};
      var _vp = this.producers['video'];
      var _ap = this.producers['audio'];
      if (_vp && _vp.track) _savedTracks.video = _vp.track;
      if (_ap && _ap.track) _savedTracks.audio = _ap.track;
      if (_vp || _ap) this._emit('beforeReconnect', _savedTracks);
      Object.values(this.producers).forEach(function(p) { p.close(); });
      Object.values(this.programProducers).forEach(function(p) { try { p.close(); } catch (e) {} });
      this.programProducers = {};
      Object.values(this.consumers).forEach(function(c) { c.close(); });
      // Tell the server to free the old server-side transports (ports/resources) before
      // creating new ones — only needed on same-socket reconnect; a full socket disconnect
      // already triggers server-side transport cleanup via ownedTransportIds.
      if (socket && this.sendTransport) socket.emit('close-transport', { transportId: this.sendTransport.id });
      if (socket && this.recvTransport) socket.emit('close-transport', { transportId: this.recvTransport.id });
      if (this.sendTransport) { this.sendTransport.close(); this.sendTransport = null; }
      if (this.recvTransport) { this.recvTransport.close(); this.recvTransport = null; }
      this.producers = {};
      this.consumers = {};
      this._subscribePending = {};
      this.socket = socket;
      this.roomId = roomId;
      this.userId = userId;
      this.role = role;
      var mediasoupClient = await _getMediasoupClient();
      this.device = new mediasoupClient.Device();

      var rtpCapabilities = await new Promise(function(resolve, reject) {
        socket.emit('get-rtp-capabilities', { roomId: roomId }, function(data) {
          if (data && data.error) return reject(new Error(data.error));
          if (!data) return reject(new Error('No RTP capabilities returned'));
          var caps = data.routerRtpCapabilities ? data.routerRtpCapabilities : data;
          resolve(caps);
        });
      });

      await this.device.load({ routerRtpCapabilities: rtpCapabilities });
      this._ice = await this._turnServers(socket);
      await this._createSendTransport();
      this._emit('sendTransportReady');
      await this._createRecvTransport();
      this._emit('rtcReset');
      this._startStatsMonitor();
      this._reconnectAttempts = 0;
    } finally {
      this._connecting = false;
    }
  }

  // TURN relay servers from the backend (server/lib/turnCreds.js), reused
  // until an hour before they expire. null when TURN isn't configured or the
  // server doesn't answer within 3 s: the direct UDP/TCP path is used then.
  async _turnServers(socket) {
    var c = this._turnCache;
    if (c && c.expiresAt - Date.now() > 3600000) return c.iceServers;
    // One request at a time; the server allows one every 2 s.
    if (this._turnPending) return this._turnPending;
    var self = this;
    this._turnPending = this._fetchTurn(socket).finally(function() { self._turnPending = null; });
    return this._turnPending;
  }

  async _fetchTurn(socket) {
    var ask = function() {
      return new Promise(function(resolve) {
        var done = false;
        var t = setTimeout(function() { if (!done) { done = true; resolve(null); } }, 3000);
        try {
          socket.emit('turn-credentials', {}, function(d) { if (!done) { done = true; clearTimeout(t); resolve(d); } });
        } catch (e) { clearTimeout(t); resolve(null); }
      });
    };
    var r = await ask();
    if (r && r.error === 'rate') { await new Promise(function(ok) { setTimeout(ok, 2100); }); r = await ask(); }
    if (r && r.ok && Array.isArray(r.iceServers) && r.iceServers.length) {
      this._turnCache = { iceServers: r.iceServers, expiresAt: r.expiresAt || 0 };
      return r.iceServers;
    }
    return null;
  }

  _tryIceRestart(direction) {
    var self = this;
    // Give the browser 5 seconds to self-recover before sending an ICE restart.
    // Many brief 'disconnected' events resolve on their own (NAT keepalive gap,
    // single-packet loss) — restarting immediately would interrupt that recovery.
    var transport = direction === 'send' ? this.sendTransport : this.recvTransport;
    if (!transport) return;
    var transportId = transport.id;
    setTimeout(function() {
      var current = direction === 'send' ? self.sendTransport : self.recvTransport;
      if (!current || current.id !== transportId) return; // reconnect already happened
      if (current.connectionState !== 'disconnected') return; // already recovered
      if (!self.socket || !self.socket.connected) return;
      self.socket.emit('restart-ice', { transportId: transportId }, function(data) {
        if (!data || data.error || !data.iceParameters) return;
        var c = direction === 'send' ? self.sendTransport : self.recvTransport;
        if (!c || c.id !== transportId || c.closed) return;
        c.restartIce({ iceParameters: data.iceParameters });
      });
    }, 5000);
  }

  _scheduleReconnect() {
    if (this._reconnectTimer || !this._lastConnectParams || this._connecting) return;
    var self = this;
    var delay = Math.min(30000, 3000 * Math.pow(2, this._reconnectAttempts));
    this._reconnectAttempts++;
    this._emit('reconnecting', { attempt: this._reconnectAttempts, delayMs: delay });
    this._reconnectTimer = setTimeout(function() {
      self._reconnectTimer = null;
      if (!self._lastConnectParams) return;
      var p = self._lastConnectParams;
      self.connect(p.socket, p.roomId, p.userId, p.role).catch(function() {
        self._scheduleReconnect();
      });
    }, delay);
  }

  async _createSendTransport() {
    if (this.role === 'viewer') return;
    if (!this.device.canProduce('video') && !this.device.canProduce('audio')) return;

    var self = this;
    var params = await new Promise(function(resolve, reject) {
      self.socket.emit('create-transport', { roomId: self.roomId, direction: 'send' }, function(data) {
        if (data && data.error) return reject(new Error(data.error));
        resolve(data);
      });
    });

    this.sendTransport = this.device.createSendTransport(withIce(params, this._ice));

    this.sendTransport.on('connect', function({ dtlsParameters }, callback, errback) {
      self.socket.emit('transport-connect', { transportId: self.sendTransport.id, dtlsParameters: dtlsParameters }, function(ack) {
        if (ack && ack.error) return errback(new Error(ack.error));
        callback();
      });
    });

    this.sendTransport.on('produce', function({ kind, rtpParameters, appData }, callback, errback) {
      self.socket.emit('produce', { transportId: self.sendTransport.id, kind: kind, rtpParameters: rtpParameters, appData: appData || {} }, function(data) {
        if (data && data.error) return errback(new Error(data.error));
        callback({ id: data.producerId });
      });
    });

    this.sendTransport.on('connectionstatechange', function(state) {
      self._emit('transportState', { direction: 'send', state: state });
      if (state === 'disconnected') self._tryIceRestart('send');
      if (state === 'failed') self._scheduleReconnect();
    });
  }

  async _createRecvTransport() {
    var self = this;
    var params = await new Promise(function(resolve, reject) {
      self.socket.emit('create-transport', { roomId: self.roomId, direction: 'recv' }, function(data) {
        if (data && data.error) return reject(new Error(data.error));
        resolve(data);
      });
    });

    this.recvTransport = this.device.createRecvTransport(withIce(params, this._ice));

    this.recvTransport.on('connect', function({ dtlsParameters }, callback, errback) {
      self.socket.emit('transport-connect', { transportId: self.recvTransport.id, dtlsParameters: dtlsParameters }, function(ack) {
        if (ack && ack.error) return errback(new Error(ack.error));
        callback();
      });
    });

    this.recvTransport.on('connectionstatechange', function(state) {
      self._emit('transportState', { direction: 'recv', state: state });
      if (state === 'disconnected') self._tryIceRestart('recv');
      if (state === 'failed') self._scheduleReconnect();
    });
  }

  // Direct mode: no media server; p2pMesh.js connects browsers to each other.
  // Stand-in transports and producers keep the rest of the app unchanged.
  async connectP2P(socket, roomId, userId, role) {
    if (this._connecting) return;
    this._connecting = true;
    try {
      if (this.mesh) { this.mesh.stop(); this.mesh = null; }
      if (this.statsInterval) { clearInterval(this.statsInterval); this.statsInterval = null; }
      this.socket = socket; this.roomId = roomId; this.userId = userId; this.role = role;
      this._lastConnectParams = null; // the media-server reconnect loop doesn't apply
      this.mode = 'p2p';
      var ice = await this._turnServers(socket);
      var self = this;
      this.mesh = createMesh({
        socket: socket,
        // TURN relays hide everyone's network address; without TURN the
        // server only lets people on camera together connect directly.
        iceServers: ice || [{ urls: 'stun:stun.l.google.com:19302' }],
        hasRelay: !!ice,
        onTrackGone: function(id) { self._emit('consumerClosed', { producerId: id }); }
      });
      var stub = function(id) { return { id: id, p2p: true, connectionState: 'connected', closed: false, close: function() {}, on: function() {}, observer: { on: function() {} } }; };
      this.sendTransport = stub('p2p-send');
      this.recvTransport = stub('p2p-recv');
      this.producers = {}; this.consumers = {};
      this._emit('mode', { mode: 'p2p', relayed: !!ice });
      this._emit('sendTransportReady');
      this._emit('rtcReset');
    } finally {
      this._connecting = false;
    }
  }

  async publishStream(stream, options) {
    if (!this.sendTransport) throw new Error('Send transport not initialized');
    if (this.mode === 'p2p' && this.mesh) {
      var mesh = this.mesh; var self = this;
      var kinds = await mesh.publish(stream);
      kinds.forEach(function(kind) {
        var track = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
        var p = { id: mesh.myId(kind), kind: kind, track: track, paused: false, closed: false, p2p: true,
          replaceTrack: function(o) { p.track = o && o.track; mesh.replaceTrack(kind, p.track); return Promise.resolve(); },
          pause: function() { p.paused = true; mesh.setPaused(kind, true); },
          resume: function() { p.paused = false; mesh.setPaused(kind, false); },
          close: function() { p.closed = true; mesh.unpublish(kind); },
          setEncodings: function() { return Promise.resolve(); },
          on: function() {}, observer: { on: function() {} } };
        self.producers[kind] = p;
      });
      this._emit('streamPublished', { audioTrack: stream.getAudioTracks()[0] || null, videoTrack: stream.getVideoTracks()[0] || null });
      return;
    }

    var videoTrack = stream.getVideoTracks()[0];
    var audioTrack = stream.getAudioTracks()[0];

    if (videoTrack) {
      // Close existing video producer so re-publishing (e.g. quality preset change) cleanly
      // signals removal to subscribers before creating the new producer
      if (this.producers['video']) {
        var oldVideoId = this.producers['video'].id;
        try { this.producers['video'].close(); } catch(e) {}
        delete this.producers['video'];
        if (this.socket && oldVideoId) this.socket.emit('producer-closed', { producerId: oldVideoId });
      }
      // Choose simulcast profile based on track type.
      // Screen capture (contentHint='detail') needs minimal downscaling so text stays crisp;
      // camera uses resolution-scaled tiers relative to the quality preset's bitrate cap.
      var isScreenTrack = videoTrack.contentHint === 'detail';
      var _encodings;
      if (isScreenTrack) {
        _encodings = [
          { rid: 'r0', maxBitrate: 300000,  scaleResolutionDownBy: 2 },
          { rid: 'r1', maxBitrate: 800000,  scaleResolutionDownBy: 1 },
          { rid: 'r2', maxBitrate: 2000000, scaleResolutionDownBy: 1 },
        ];
      } else {
        var topBitrate = (options && options.maxBitrate) ? Math.min(options.maxBitrate, 5000000) : 900000;
        _encodings = [
          { rid: 'r0', maxBitrate: Math.round(topBitrate * 0.11), scaleResolutionDownBy: 4 },
          { rid: 'r1', maxBitrate: Math.round(topBitrate * 0.33), scaleResolutionDownBy: 2 },
          { rid: 'r2', maxBitrate: topBitrate,                    scaleResolutionDownBy: 1 },
        ];
      }
      // stopTracks: false — closing this producer (republish, reconnect,
      // destroy) must not stop the camera/mic: the component that captured
      // the stream owns it, stops it itself, and republishes it after a
      // reconnect. With the default (true) every reconnect handed it ended
      // tracks ("track ended") and the person stayed off air.
      var videoProducer = await this.sendTransport.produce({
        track: videoTrack,
        stopTracks: false,
        encodings: _encodings,
        codecOptions: { videoGoogleStartBitrate: 1000 },
        appData: { source: isScreenTrack ? 'screen' : 'camera' }
      });
      this.producers['video'] = videoProducer;
    }

    if (audioTrack) {
      // Same: close existing audio producer before recreating
      if (this.producers['audio']) {
        var oldAudioId = this.producers['audio'].id;
        try { this.producers['audio'].close(); } catch(e) {}
        delete this.producers['audio'];
        if (this.socket && oldAudioId) this.socket.emit('producer-closed', { producerId: oldAudioId });
      }
      // Audio Pro (audioPro.js): stereo, high bitrate, no DTX; speech otherwise.
      var _mic = micProduceOptions(options && options.audioPro);
      if (options && options.audioPro && options.audioPro.on && 'contentHint' in audioTrack) audioTrack.contentHint = 'music';
      var audioProducer = await this.sendTransport.produce(Object.assign({ track: audioTrack, stopTracks: false }, _mic));
      this.producers['audio'] = audioProducer;
    }
    this._emit('streamPublished', { audioTrack: audioTrack || null, videoTrack: videoTrack || null });
  }

  async subscribeToProducer(producerId) {
    if (isP2PId(producerId)) {
      if (!this.mesh) throw new Error('Direct mode not connected');
      var me = this;
      return this.mesh.subscribe(producerId).catch(function(err) {
        if (err && (err.message === 'relay-needed' || err.message === 'full')) me._emit('directRefused', { reason: err.message });
        throw err;
      });
    }
    if (!this.recvTransport) throw new Error('Recv transport not initialized');
    if (!this.device.loaded) throw new Error('Device not loaded');

    // Return existing consumer's stream if still alive
    var existing = this.consumers[producerId];
    if (existing && !existing.closed && existing.track && existing.track.readyState !== 'ended') {
      return new MediaStream([existing.track]);
    }
    // Clean up stale consumer before re-subscribing
    if (existing) {
      try { existing.close(); } catch(e) {}
      delete this.consumers[producerId];
    }

    // Dedup concurrent subscribe calls for the same producerId — prevents creating two
    // consumers when a component mounts and re-mounts before the first subscribe resolves.
    if (this._subscribePending[producerId]) {
      return this._subscribePending[producerId];
    }

    var self = this;
    var pending = new Promise(function(resolve, reject) {
      self.socket.emit('consume', {
        transportId: self.recvTransport.id,
        producerId: producerId,
        rtpCapabilities: self.device.rtpCapabilities
      }, function(data) {
        if (data && data.error) return reject(new Error(data.error));
        resolve(data);
      });
    }).then(function(consumerParams) {
      return self.recvTransport.consume(consumerParams);
    }).then(function(consumer) {
      self.consumers[producerId] = consumer;
      consumer.on('producerclose', function() {
        delete self.consumers[producerId];
        self._emit('consumerClosed', { producerId: producerId });
      });
      consumer.on('transportclose', function() { delete self.consumers[producerId]; });
      // Track 'ended' fires when the remote side closes without a proper producerclose signal
      consumer.track.addEventListener('ended', function() {
        if (!consumer.closed) {
          delete self.consumers[producerId];
          self._emit('consumerClosed', { producerId: producerId });
        }
      });
      return new MediaStream([consumer.track]);
    }).finally(function() {
      delete self._subscribePending[producerId];
    });

    this._subscribePending[producerId] = pending;
    return pending;
  }

  // Room check: which way this device's media travels. 'relay' means through
  // the TURN relay, 'direct' means a direct route to the media server. Reads
  // candidate types from browser stats only; never addresses.
  async _routeOf(transport) {
    if (!transport || transport.closed) return null;
    var out = { route: 'unknown', state: transport.connectionState || 'new', protocol: null, rttMs: null };
    try {
      var stats = await transport.getStats();
      var byId = {}; var pairId = null; var pair = null;
      stats.forEach(function(r) {
        byId[r.id] = r;
        if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId;
        if (r.type === 'candidate-pair' && r.selected && !pair) pair = r; // Firefox
      });
      if (pairId && byId[pairId]) pair = byId[pairId];
      if (!pair) stats.forEach(function(r) { if (!pair && r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
      if (pair) {
        var l = byId[pair.localCandidateId] || {}; var rm = byId[pair.remoteCandidateId] || {};
        out.route = (l.candidateType === 'relay' || rm.candidateType === 'relay') ? 'relay' : (l.candidateType ? 'direct' : 'unknown');
        out.protocol = l.candidateType === 'relay' ? (l.relayProtocol || l.protocol || null) : (l.protocol || null);
        out.rttMs = pair.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null;
      }
    } catch (e) {}
    return out;
  }

  async connectionRoute() {
    return { receive: await this._routeOf(this.recvTransport), send: await this._routeOf(this.sendTransport) };
  }

  on(event, cb) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(cb);
  }

  off(event, cb) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter(function(fn) { return fn !== cb; });
  }

  _emit(event, data) {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach(function(cb) { return cb(data); });
  }

  _startStatsMonitor() {
    var self = this;
    var prevBytesSent = 0;
    var prevPacketsSent = 0;
    var prevPacketsLost = 0;
    var prevBytesRecv = 0;
    var poorRecvCount = 0;
    var goodRecvCount = 0;
    var currentRecvLayer = 1; // track last requested layer to avoid redundant emits
    var consumerPrevBytes = {}; // producerId → prevBytesReceived for per-consumer bitrate
    var consumerStatsTick = 0; // sample per-consumer stats every other tick (4s)
    var _statsRunning = false; // guard against overlapping async runs
    this.statsInterval = setInterval(async function() {
      if (_statsRunning) return;
      _statsRunning = true;
      try {
        var bytesSent = 0;
        var packetsSent = 0;
        var packetsLost = 0;
        var rttMs = null;

        if (self.sendTransport) {
          var stats = await self.sendTransport.getStats();
          stats.forEach(function(report) {
            if (report.type === 'outbound-rtp') {
              if (report.bytesSent)    bytesSent    += report.bytesSent;
              if (report.packetsSent)  packetsSent  += report.packetsSent;
            }
            if (report.type === 'remote-inbound-rtp') {
              if (report.roundTripTime != null) rttMs = Math.round(report.roundTripTime * 1000);
              if (report.packetsLost  != null) packetsLost += report.packetsLost;
            }
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime != null) {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          });
        }

        var bytesRecv = 0;
        if (self.recvTransport) {
          try {
            var recvStats = await self.recvTransport.getStats();
            recvStats.forEach(function(report) {
              if (report.type === 'inbound-rtp' && report.bytesReceived) {
                bytesRecv += report.bytesReceived;
              }
            });
          } catch (e) {}
        }

        var bitratekbps    = Math.round((bytesSent - prevBytesSent) * 8 / 2 / 1000);
        var recvBitratekbps = Math.round((bytesRecv - prevBytesRecv) * 8 / 2 / 1000);
        var lostDelta      = packetsLost - prevPacketsLost;
        var sentDelta      = packetsSent - prevPacketsSent;
        var lossPct        = sentDelta > 0 ? Math.min(100, Math.round((lostDelta / (sentDelta + lostDelta)) * 100)) : 0;

        prevBytesSent    = bytesSent;
        prevPacketsSent  = packetsSent;
        prevPacketsLost  = packetsLost;
        prevBytesRecv    = bytesRecv;

        self._emit('stats', {
          bytesSent:       bytesSent,
          bitratekbps:     Math.max(0, bitratekbps),
          recvBitratekbps: Math.max(0, recvBitratekbps),
          rttMs:           rttMs,
          lossPct:         Math.max(0, lossPct),
        });

        // Adaptive recv quality — 3-tier: degrade fast on poor bw, recover conservatively.
        // Layer 0 (r0 ~100 kbps/consumer): emergency downgrade after 2 poor samples.
        // Layer 1 (r1 ~300 kbps/consumer): default; re-enter when rb recovers above 250 kbps.
        // Layer 2 (r2 ~900 kbps/consumer): upgrade only after 4 sustained good-bw samples.
        if (self.socket && self.recvTransport) {
          var rb = Math.max(0, recvBitratekbps);
          if (rb > 0 && rb < 150) {
            poorRecvCount++;
            goodRecvCount = 0;
            if (poorRecvCount >= 2 && currentRecvLayer !== 0) {
              currentRecvLayer = 0;
              self.socket.emit('consumer:adapt-layer', { spatialLayer: 0 });
            }
          } else if (rb >= 800) {
            poorRecvCount = 0;
            goodRecvCount++;
            if (goodRecvCount >= 4 && currentRecvLayer < 2) {
              goodRecvCount = 0;
              currentRecvLayer = 2;
              self.socket.emit('consumer:adapt-layer', { spatialLayer: 2 });
            }
          } else if (rb >= 250) {
            poorRecvCount = 0;
            goodRecvCount = 0;
            if (currentRecvLayer !== 1) {
              currentRecvLayer = 1;
              self.socket.emit('consumer:adapt-layer', { spatialLayer: 1 });
            }
          } else {
            // 150–249 kbps band — stable, no change
            poorRecvCount = 0;
            goodRecvCount = 0;
          }
        }
        // Per-consumer recv stats for remote tile quality indicators (every 4s)
        consumerStatsTick++;
        if (consumerStatsTick % 2 === 0) {
          // Prune stale consumerPrevBytes entries for closed consumers
          var allPids = Object.keys(consumerPrevBytes);
          for (var _pi = 0; _pi < allPids.length; _pi++) {
            if (!self.consumers[allPids[_pi]]) delete consumerPrevBytes[allPids[_pi]];
          }
          var pids = Object.keys(self.consumers);
          for (var _i = 0; _i < pids.length; _i++) {
            var _pid = pids[_i];
            var _c = self.consumers[_pid];
            if (!_c || _c.closed || _c.kind !== 'video') continue;
            try {
              var _cs = await _c.getStats();
              var _rb = 0; var _jitter = 0; var _lost = 0;
              _cs.forEach(function(r) {
                if (r.type === 'inbound-rtp') {
                  if (r.bytesReceived) _rb += r.bytesReceived;
                  if (r.jitter) _jitter = r.jitter;
                  if (r.packetsLost) _lost = r.packetsLost;
                }
              });
              var _prev = consumerPrevBytes[_pid] || 0;
              var _kbps = Math.max(0, Math.round((_rb - _prev) * 8 / 4 / 1000));
              consumerPrevBytes[_pid] = _rb;
              self._emit('consumerStats', { producerId: _pid, bitratekbps: _kbps, jitter: _jitter, packetsLost: _lost });
            } catch (_) {}
          }
        }

      } catch (e) {
        // stats not critical
      } finally {
        _statsRunning = false;
      }
    }, 2000);
  }

  async replaceTrack(kind, newTrack) {
    if (!this.producers[kind]) return;
    try {
      await this.producers[kind].replaceTrack({ track: newTrack });
    } catch(e) {
      console.error('[RTC] replaceTrack error:', e);
    }
  }

  async setVideoEncodings(encodings) {
    if (!this.producers['video']) return;
    try {
      await this.producers['video'].setEncodings(encodings);
    } catch(e) {
      // setEncodings not supported by this version — safe to ignore
    }
  }

  getVideoEncodings() {
    var p = this.producers['video'];
    if (!p || !p.encodings) return null;
    return p.encodings;
  }

  pauseProducer(kind) {
    if (this.producers[kind] && this.producers[kind].p2p) { this.producers[kind].pause(); return; }
    if (this.producers[kind]) {
      this.producers[kind].pause();
      this.socket.emit('producer-pause', { roomId: this.roomId, producerId: this.producers[kind].id });
    }
  }

  resumeProducer(kind) {
    if (this.producers[kind] && this.producers[kind].p2p) { this.producers[kind].resume(); return; }
    if (this.producers[kind]) {
      this.producers[kind].resume();
      this.socket.emit('producer-resume', { roomId: this.roomId, producerId: this.producers[kind].id });
    }
  }

  // Program feed (Phase 3): the host's stage composite. Not a stage tile —
  // the server routes it only to the RTMP bridge (platforms + guest channels).
  async produceProgram(videoTrack, audioTrack) {
    if (!this.sendTransport) throw new Error('Send transport not initialized');
    // Sending to other platforms needs the media server.
    if (this.mode === 'p2p') throw new Error('Not available in direct mode');
    this.stopProgram();
    var made = {};
    try {
      if (videoTrack) {
        made.video = await this.sendTransport.produce({
          track: videoTrack,
          encodings: [{ maxBitrate: 2500000, maxFramerate: 30 }],
          codecOptions: { videoGoogleStartBitrate: 1500 },
          appData: { source: 'program' }
        });
      }
      if (audioTrack) {
        made.audio = await this.sendTransport.produce({
          track: audioTrack,
          codecOptions: { opusStereo: true, opusDtx: false, opusFec: true, opusMaxPlaybackRate: 48000, opusMaxAverageBitrate: 128000 },
          appData: { source: 'program' }
        });
      }
    } catch (err) {
      this.programProducers = made;
      this.stopProgram();
      throw err;
    }
    this.programProducers = made;
    return { video: made.video ? made.video.id : null, audio: made.audio ? made.audio.id : null };
  }

  hasProgram() {
    var v = this.programProducers.video;
    return !!(v && !v.closed);
  }

  stopProgram() {
    var self = this;
    Object.keys(this.programProducers).forEach(function(kind) {
      var p = self.programProducers[kind];
      if (!p) return;
      var id = p.id;
      try { p.close(); } catch (e) {}
      if (self.socket && id) self.socket.emit('producer-closed', { producerId: id });
    });
    this.programProducers = {};
  }

  closeProducer(kind) {
    if (!this.producers[kind]) return;
    if (this.producers[kind].p2p) { this.producers[kind].close(); delete this.producers[kind]; return; }
    var producerId = this.producers[kind].id;
    this.producers[kind].close();
    delete this.producers[kind];
    if (this.socket && producerId) {
      this.socket.emit('producer-closed', { producerId: producerId });
    }
  }

  destroy() {
    if (this.mesh) { this.mesh.stop(); this.mesh = null; }
    if (this.mode === 'p2p') { this.mode = 'sfu'; this.producers = {}; this.consumers = {}; this.sendTransport = null; this.recvTransport = null; }
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this._lastConnectParams = null;
    if (this._visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    if (this._netChangeHandler && navigator && navigator.connection) {
      navigator.connection.removeEventListener('change', this._netChangeHandler);
      this._netChangeHandler = null;
    }
    if (this.statsInterval) { clearInterval(this.statsInterval); this.statsInterval = null; }
    Object.values(this.producers).forEach(function(p) { return p.close(); });
    Object.values(this.programProducers).forEach(function(p) { try { p.close(); } catch (e) {} });
    this.programProducers = {};
    Object.values(this.consumers).forEach(function(c) { return c.close(); });
    if (this.sendTransport) { this.sendTransport.close(); this.sendTransport = null; }
    if (this.recvTransport) { this.recvTransport.close(); this.recvTransport = null; }
    this.producers = {};
    this.consumers = {};
  }
}

var rtcManager = new SeeWhyRTC();
export default rtcManager;