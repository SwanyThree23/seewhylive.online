'use strict';

/**
 * mediasoup-rtmp-bridge.js - Bridges a room's MediaSoup producers into the
 * local RTMP ingest port (rtmp://localhost:1935/live/{roomId}) so browser
 * "go live" hosts (webcam via mediasoup) can use the existing external
 * fan-out pipeline (rtmp.js) the same way OBS/Streamlabs hosts already do.
 *
 * Approach (standard mediasoup FFmpeg-consumer pattern):
 *   1. Create a PlainTransport per stream, consume the host's audio and
 *      video producers into it over RTP (rtcpMux off, comedia: false —
 *      we tell mediasoup exactly where to send RTP instead of relying on
 *      the "learn remote endpoint from first packet" behavior, since the
 *      remote endpoint (FFmpeg) is local and known in advance).
 *   2. Write an SDP file describing those two RTP streams.
 *   3. Spawn FFmpeg reading that SDP, muxing to
 *      rtmp://localhost:1935/live/{roomId} (the same input rtmp.js's
 *      fanout FFmpeg process reads from).
 *
 * This module owns ONLY the mediasoup-producer -> local-RTMP-input hop.
 * External platform fan-out (YouTube/Twitch/etc.) is unchanged — it still
 * happens via rtmp.js / POST /api/fanout-start reading from that same
 * local RTMP input, exactly as it does today for OBS-based hosts.
 */

var spawn = require('./lib/childReaper').spawn; // tracked: never outlives the server
var fs = require('fs');
var path = require('path');
var os = require('os');

var mediasoup = require('./mediasoup');
var logger = require('./lib/logger');

// roomId -> { transport, audioConsumer, videoConsumer, ffmpegProcess, sdpPath, restartCount }
var bridges = new Map();

var SAFE_ROOM_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var BRIDGE_ANNOUNCED_IP = process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1';
var MAX_RESTARTS = 3;
// A bridge that ran this long was healthy: its next crash starts a fresh
// restart budget. Quicker crashes count against the budget across restarts.
var STABLE_RUN_MS = 60000;

// ─── SDP construction ────────────────────────────────────────────────────
// FFmpeg needs a static SDP file (protocol_whitelist file,rtp,udp) describing
// where to read RTP from. Payload types/codec strings must match what the
// mediasoup router negotiated for this consumer.
function buildSdp(audioConsumer, videoConsumer, audioPort, videoPort) {
  var lines = [
    'v=0',
    'o=- 0 0 IN IP4 127.0.0.1',
    's=SeeWhy LIVE Bridge',
    'c=IN IP4 127.0.0.1',
    't=0 0'
  ];

  if (audioConsumer) {
    var aCodec = audioConsumer.rtpParameters.codecs[0];
    var aPt = aCodec.payloadType;
    lines.push(
      'm=audio ' + audioPort + ' RTP/AVP ' + aPt,
      'a=rtpmap:' + aPt + ' ' + aCodec.mimeType.split('/')[1] + '/' + aCodec.clockRate + (aCodec.channels ? '/' + aCodec.channels : ''),
      'a=recvonly'
    );
  }

  if (videoConsumer) {
    var vCodec = videoConsumer.rtpParameters.codecs[0];
    var vPt = vCodec.payloadType;
    var fmtpParts = [];
    if (vCodec.parameters) {
      Object.keys(vCodec.parameters).forEach(function(k) {
        fmtpParts.push(k + '=' + vCodec.parameters[k]);
      });
    }
    lines.push(
      'm=video ' + videoPort + ' RTP/AVP ' + vPt,
      'a=rtpmap:' + vPt + ' ' + vCodec.mimeType.split('/')[1] + '/' + vCodec.clockRate
    );
    if (fmtpParts.length > 0) {
      lines.push('a=fmtp:' + vPt + ' ' + fmtpParts.join(';'));
    }
    lines.push('a=recvonly');
  }

  return lines.join('\r\n') + '\r\n';
}

function _cleanupBridgeResources(bridge) {
  try { if (bridge.audioConsumer)  bridge.audioConsumer.close();  } catch (e) {}
  try { if (bridge.videoConsumer)  bridge.videoConsumer.close();  } catch (e) {}
  try { if (bridge.transport)      bridge.transport.close();      } catch (e) {}
  try { if (bridge.videoTransport) bridge.videoTransport.close(); } catch (e) {}
  try { if (bridge.sdpPath)        fs.unlinkSync(bridge.sdpPath); } catch (e) {}
  _releasePorts(bridge);
}

// ─── Core bridge control ─────────────────────────────────────────────────

/**
 * Start bridging roomId's current host producers into the local RTMP
 * ingest port. No-op (returns existing bridge) if already running for
 * this room. Call this from the 'go-live' handler, before rtmp fan-out
 * is expected to see a live input.
 */
// FFmpeg listens on RTP port P and RTCP port P+1 (rtcpMux off). Pick even
// pairs outside mediasoup's worker range (40000-49999) and verify both bind.
var dgram = require('dgram');
var BRIDGE_PORT_MIN = 50000;
var BRIDGE_PORT_MAX = 59998;
var _reservedPorts = new Set();
var KEYFRAME_EVERY_MS = 2000;
var KEYFRAME_FOR_MS = 30000;
function _probeUdp(port) {
  return new Promise(function(resolve) {
    var sock = dgram.createSocket('udp4');
    sock.once('error', function() { try { sock.close(); } catch (e) {} resolve(false); });
    sock.bind(port, '127.0.0.1', function() { sock.close(function() { resolve(true); }); });
  });
}
async function _freePortPair() {
  for (var i = 0; i < 40; i++) {
    var p = BRIDGE_PORT_MIN + 2 * Math.floor(Math.random() * ((BRIDGE_PORT_MAX - BRIDGE_PORT_MIN) / 2));
    if (_reservedPorts.has(p)) continue;
    if (await _probeUdp(p) && await _probeUdp(p + 1)) { _reservedPorts.add(p); return p; }
  }
  throw new Error('startBridge: no free UDP port pair for FFmpeg');
}
function _releasePorts(bridge) {
  if (bridge && bridge.ports) bridge.ports.forEach(function(p) { _reservedPorts.delete(p); });
}

async function _plainConsumer(router, producerId, ffmpegPort) {
  var transport = await router.createPlainTransport({
    listenInfo: { protocol: 'udp', ip: '127.0.0.1' },   // local only: FFmpeg runs on this host
    rtcpMux: false,
    comedia: false
  });
  try {
    // mediasoup sends RTP to FFmpeg's port and RTCP to port+1.
    await transport.connect({ ip: '127.0.0.1', port: ffmpegPort, rtcpPort: ffmpegPort + 1 });
    var consumer = await transport.consume({
      producerId: producerId,
      rtpCapabilities: router.rtpCapabilities,
      paused: true
    });
    return { transport: transport, consumer: consumer };
  } catch (err) {
    try { transport.close(); } catch (e) {}
    throw err;
  }
}

async function startBridge(roomId, producerIds, _restartCount) {
  if (!SAFE_ROOM_RE.test(roomId)) {
    throw new Error('startBridge: invalid roomId');
  }
  if (bridges.has(roomId)) {
    return bridges.get(roomId);
  }
  if (!producerIds || (!producerIds.audio && !producerIds.video)) {
    throw new Error('startBridge: no producers to bridge for room ' + roomId);
  }

  var router = mediasoup.getOrCreateRouter ? await mediasoup.getOrCreateRouter(roomId) : null;
  if (!router) {
    throw new Error('startBridge: no router for room ' + roomId);
  }

  var transport = null;       // audio
  var videoTransport = null;
  var audioConsumer = null;
  var videoConsumer = null;
  var audioPort = null;
  var videoPort = null;
  var ports = [];

  try {
    if (producerIds.audio) {
      audioPort = await _freePortPair();
      ports.push(audioPort);
      var a = await _plainConsumer(router, producerIds.audio, audioPort);
      transport = a.transport; audioConsumer = a.consumer;
    }
    if (producerIds.video) {
      videoPort = await _freePortPair();
      ports.push(videoPort);
      var v = await _plainConsumer(router, producerIds.video, videoPort);
      videoTransport = v.transport; videoConsumer = v.consumer;
    }

    var sdpDir = path.join(os.tmpdir(), 'seewhy-bridge');
    fs.mkdirSync(sdpDir, { recursive: true });
    var sdpPath = path.join(sdpDir, roomId + '.sdp');
    fs.writeFileSync(sdpPath, buildSdp(audioConsumer, videoConsumer, audioPort, videoPort));

    // ?src=sfu tells the MediaMTX ready/done hooks this is the in-app feed.
    var outputUrl = 'rtmp://127.0.0.1:1935/live/' + roomId + '?src=sfu';

    var ffmpegArgs = [
      '-hide_banner', '-loglevel', 'warning',
      '-protocol_whitelist', 'file,udp,rtp',
      '-analyzeduration', '3000000', '-probesize', '5000000',
      '-reorder_queue_size', '512',
      '-fflags', '+genpts',
      '-i', sdpPath
    ];
    // Platforms (YouTube, Twitch…) reject feeds without audio: add silence.
    if (!audioConsumer) ffmpegArgs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    if (videoConsumer) {
      ffmpegArgs.push('-map', '0:v:0',
        '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
        '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k',
        '-r', '30', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0');
    }
    ffmpegArgs.push('-map', audioConsumer ? '0:a:0' : '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
    if (!audioConsumer) ffmpegArgs.push('-shortest');
    ffmpegArgs.push('-f', 'flv', outputUrl);

    var logDir = process.env.BRIDGE_LOG_DIR || '/var/log/seewhy';
    try { fs.mkdirSync(logDir, { recursive: true }); } catch (e) { logDir = os.tmpdir(); }
    var logStream = null;
    try {
      logStream = fs.createWriteStream(path.join(logDir, 'bridge-' + roomId + '.log'), { flags: 'a' });
      // An unwritable log must never crash the server (unhandled 'error').
      logStream.on('error', function() {});
    } catch (e) {
      logStream = null;
    }

    var ffmpegProcess = spawn('ffmpeg', ffmpegArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    if (logStream) {
      ffmpegProcess.stdout.pipe(logStream);
      ffmpegProcess.stderr.pipe(logStream);
    }

    var bridge = {
      transport: transport,
      videoTransport: videoTransport,
      audioConsumer: audioConsumer,
      videoConsumer: videoConsumer,
      ffmpegProcess: ffmpegProcess,
      sdpPath: sdpPath,
      restartCount: _restartCount || 0,
      startedAt: Date.now(),
      producerIds: producerIds,
      ports: ports
    };

    ffmpegProcess.on('exit', function(code, signal) {
      logger.warn('[bridge] ffmpeg exited', { roomId: roomId, code: code, signal: signal });
      if (bridges.get(roomId) !== bridge) return; // already replaced/stopped
      if (Date.now() - bridge.startedAt >= STABLE_RUN_MS) bridge.restartCount = 0;
      if (bridge.restartCount < MAX_RESTARTS) {
        var next = bridge.restartCount + 1;
        setTimeout(function() {
          // Ended (stopBridge) or re-pointed at new producers (refreshBridge)
          // meanwhile: this restart is stale. Restarting anyway would tear
          // down the new bridge, or re-create the router of an ended room.
          if (bridges.get(roomId) !== bridge) return;
          stopBridge(roomId).finally(function() {
            if (bridges.has(roomId)) return;
            startBridge(roomId, producerIds, next).catch(function(err) {
              logger.error('[bridge] restart failed', { roomId: roomId, err: err.message });
            });
          });
        }, 2000 * next);
      } else {
        logger.error('[bridge] giving up after ' + MAX_RESTARTS + ' quick restarts', { roomId: roomId });
        bridges.delete(roomId);
        _cleanupBridgeResources(bridge);
      }
    });

    bridges.set(roomId, bridge);

    // Unpause consumers once FFmpeg has had a moment to bind the SDP-declared
    // ports — mirrors mediasoup's documented ffmpeg-consumer demo pattern.
    setTimeout(function() {
      if (audioConsumer) audioConsumer.resume().catch(function() {});
      if (videoConsumer) {
        videoConsumer.resume().then(function() {
          // FFmpeg can't decode (or write anything to RTMP) until a keyframe
          // arrives. Right after the server starts, the sender is still
          // ramping up and early requests can all be missed, which left the
          // first broadcast with audio but no program feed. Keep asking every
          // KEYFRAME_EVERY_MS for the first KEYFRAME_FOR_MS (a few bytes each).
          var asked = 0;
          var kf = setInterval(function() {
            if (bridges.get(roomId) !== bridge || videoConsumer.closed || ++asked > KEYFRAME_FOR_MS / KEYFRAME_EVERY_MS) { clearInterval(kf); return; }
            videoConsumer.requestKeyFrame().catch(function() {});
          }, KEYFRAME_EVERY_MS);
          if (kf.unref) kf.unref();
          videoConsumer.requestKeyFrame().catch(function() {});
        }).catch(function(err) { logger.warn('[bridge] video resume failed', { roomId: roomId, err: err && err.message }); });
      }
    }, 1000);

    return bridge;
  } catch (err) {
    // Clean up any partially-created transports/consumers on failure
    try { if (audioConsumer) audioConsumer.close(); } catch (e) {}
    try { if (videoConsumer) videoConsumer.close(); } catch (e) {}
    try { if (transport) transport.close(); } catch (e) {}
    try { if (videoTransport) videoTransport.close(); } catch (e) {}
    ports.forEach(function(p) { _reservedPorts.delete(p); });
    throw err;
  }
}

/**
 * Stop the bridge for roomId, if running. Call this from 'end-broadcast'
 * / room-cleanup alongside rtmp.stopFanout.
 */
function stopBridge(roomId) {
  return new Promise(function(resolve) {
    var bridge = bridges.get(roomId);
    if (!bridge) return resolve();
    bridges.delete(roomId);

    try {
      var _fp = bridge.ffmpegProcess;
      // Already exited (a crash we are restarting from): no 'exit' will come.
      var _running = _fp && !_fp.killed && _fp.exitCode === null && !_fp.signalCode;
      if (_running) {
        bridge.ffmpegProcess.once('exit', function() {
          _cleanupBridgeResources(bridge);
          resolve();
        });
        require('./lib/procKill').stop(bridge.ffmpegProcess);
        // Fallback in case 'exit' never fires
        setTimeout(function() {
          _cleanupBridgeResources(bridge);
          resolve();
        }, 3000);
        return;
      }
    } catch (e) { /* ignore */ }

    _cleanupBridgeResources(bridge);
    resolve();
  });
}

function isBridged(roomId) {
  return bridges.has(roomId);
}

// Producer ids the running bridge is consuming ({ audio, video }) or null.
function getProducerIds(roomId) {
  var b = bridges.get(roomId);
  return b ? (b.producerIds || null) : null;
}

module.exports = {
  startBridge: startBridge,
  stopBridge: stopBridge,
  isBridged: isBridged,
  getProducerIds: getProducerIds,
  // RTP → FFmpeg plumbing, shared with lib/isoRecorder.js
  rtp: {
    buildSdp: buildSdp,
    plainConsumer: _plainConsumer,
    freePortPair: _freePortPair,
    releasePorts: function(ports) { (ports || []).forEach(function(p) { _reservedPorts.delete(p); }); }
  }
};
