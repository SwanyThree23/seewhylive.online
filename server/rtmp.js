'use strict';

/**
 * rtmp.js - FFmpeg RTMP fanout with HLS/DASH output for SeeWhy LIVE v33.0
 * Manages one FFmpeg process per room that fans out to all destinations
 * plus writes HLS and DASH manifests for in-app playback.
 */

var relayAlerts = require('./lib/relayAlerts');
var spawn = require('./lib/childReaper').spawn; // tracked: never outlives the server
var redactKeys = require('./lib/redactKeys');
var EventEmitter = require('events');
var fs = require('fs');
var path = require('path');
var logger = require('./lib/logger');

var emitter = new EventEmitter();

// ─── Platform RTMP base URLs ──────────────────────────────────────────────
var RTMP_BASE_URLS = {
  youtube:  'rtmp://a.rtmp.youtube.com/live2',
  tiktok:   'rtmp://push.rtmp.tiktok.com/live',
  twitch:   'rtmp://live.twitch.tv/app',
  facebook: 'rtmps://live-api-s.facebook.com:443/rtmp',
  kick:     'rtmp://fa723fc1b171.global-contribute.live-video.net/app',
  rumble:   'rtmp://p.contribute.live-video.net/live',
  custom:   null  // caller supplies full rtmpUrl
};

// ─── Internal state ───────────────────────────────────────────────────────
// roomId → { process, destinations, restartCount, lastRestart, healthTimer }
var fanouts = new Map();
// roomId → { hostGuestId, destinations, at }: fan-outs that gave up while the
// room is still live, so they can resume when the host's feed comes back.
var failed = new Map();
var FAILED_TTL_MS = 10 * 60 * 1000;

var SAFE_ROOM_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PRIVATE_HOST_RE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.|localhost$|::1$)/i;

var MAX_RESTARTS  = 3;
var BASE_BACKOFF  = 2000;  // ms
// A run this long counts as healthy: the restart budget starts over, so a few
// network blips spread across a long broadcast don't end it for good.
var STABLE_RUN_MS = 60000;
// A restarted FFmpeg that is still up after this long is reported as recovered.
var RECOVERED_AFTER_MS = 10000;
var HEALTH_INTERVAL = 30000; // ms
var LOG_DIR = process.env.LOG_DIR || '/var/log/seewhy';
var HLS_DIR = '/var/www/html/hls';
var DASH_DIR = '/var/www/html/dash';

// ─── Helpers ──────────────────────────────────────────────────────────────

function ensureDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    if (err.code !== 'EEXIST') {
      logger.error('[rtmp] failed to create directory', dir, err);
    }
  }
}

function buildFfmpegArgs(roomId, destinations) {
  if (!SAFE_ROOM_RE.test(roomId)) {
    throw new Error('buildFfmpegArgs: invalid roomId');
  }

  var inputUrl = 'rtmp://127.0.0.1:1935/live/' + roomId;
  var hlsPath  = HLS_DIR + '/' + roomId + '/index.m3u8';
  var dashPath = DASH_DIR + '/' + roomId + '/manifest.mpd';

  ensureDir(HLS_DIR + '/' + roomId);
  ensureDir(DASH_DIR + '/' + roomId);

  var args = [
    '-re',
    '-i', inputUrl,
    '-loglevel', 'warning'
  ];

  for (var i = 0; i < destinations.length; i++) {
    var dest = destinations[i];
    var baseUrl = RTMP_BASE_URLS[dest.platform];
    if (dest.platform === 'custom' || !baseUrl) {
      var _rtmpUrl = String(dest.rtmpUrl || '');
      if (!/^rtmps?:\/\//i.test(_rtmpUrl)) {
        throw new Error('invalid rtmpUrl: must start with rtmp:// or rtmps://');
      }
      var _parsed;
      try { _parsed = new URL(_rtmpUrl); } catch (e) { throw new Error('invalid rtmpUrl: malformed URL'); }
      if (PRIVATE_HOST_RE.test(_parsed.hostname)) {
        throw new Error('invalid rtmpUrl: private/loopback host not allowed');
      }
      baseUrl = _rtmpUrl;
    }
    var _safeKey = String(dest.streamKey || '').replace(/[^A-Za-z0-9_\-\.]/g, '').slice(0, 200);
    var fullUrl = baseUrl + '/' + _safeKey;
    args.push('-c', 'copy', '-f', 'flv', fullUrl);
  }

  args.push(
    '-c', 'copy',
    '-f', 'hls',
    '-hls_time', '2',
    '-hls_list_size', '10',
    '-hls_flags', 'delete_segments',
    hlsPath
  );

  args.push(
    '-c', 'copy',
    '-f', 'dash',
    dashPath
  );

  return args;
}

function openLogStream(roomId) {
  ensureDir(LOG_DIR);
  var logFile = LOG_DIR + '/ffmpeg-' + roomId + '.log';
  var ws = fs.createWriteStream(logFile, { flags: 'a' });
  // An unwritable log must not crash the server (an unhandled 'error' would).
  ws.on('error', function(err) { logger.warn('[rtmp] FFmpeg log unavailable for room ' + roomId + ': ' + err.message); });
  return ws;
}

// ─── Core fanout control ──────────────────────────────────────────────────

function startFanout(roomId, hostGuestId, destinations) {
  if (fanouts.has(roomId)) {
    stopFanout(roomId);
  }

  var args = buildFfmpegArgs(roomId, destinations);
  var logStream = openLogStream(roomId);

  var ts = new Date().toISOString();
  var _redactedArgs = args.map(function(a, i) {
    // Redact stream key (last path segment of every RTMP destination URL)
    if (i > 0 && args[i - 1] === 'flv' && /^rtmps?:\/\//i.test(a)) {
      return a.replace(/\/[^/]*$/, '/<redacted>');
    }
    return a;
  });
  logStream.write('[' + ts + '] Starting FFmpeg: ffmpeg ' + _redactedArgs.join(' ') + '\n');

  var proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });

  // FFmpeg errors name the output URL, key included: redact before the log.
  proc.stderr.pipe(redactKeys.stream(redactKeys.outputKeys(args))).pipe(logStream, { end: false });

  var entry = {
    process:      proc,
    destinations: destinations,
    restartCount: 0,
    lastRestart:  Date.now(),
    healthTimer:  null,
    logStream:    logStream,
    hostGuestId:  hostGuestId
  };

  fanouts.set(roomId, entry);

  proc.on('error', function(err) {
    var errTs = new Date().toISOString();
    logStream.write('[' + errTs + '] FFmpeg process error: ' + err.message + '\n');
    logger.error('[rtmp] FFmpeg error for room', roomId, err);
  });

  proc.on('exit', function(code, signal) {
    var exitTs = new Date().toISOString();
    logStream.write('[' + exitTs + '] FFmpeg exited code=' + code + ' signal=' + signal + '\n');
    onExit(roomId, entry, proc);
  });

  entry.healthTimer = setInterval(function() {
    healthCheck(roomId);
  }, HEALTH_INTERVAL);

  emitter.emit('fanout-started', { roomId: roomId, hostGuestId: hostGuestId, destinations: destinations });
  logger.info('[rtmp] fanout started for room', roomId, 'to', destinations.length, 'destinations');
}

// Restart straight away when FFmpeg exits, rather than at the next 30 s
// health check. Ignores exits of a process that was replaced or stopped.
function onExit(roomId, entry, proc) {
  if (fanouts.get(roomId) !== entry || entry.process !== proc) return;
  healthCheck(roomId);
}

function healthCheck(roomId) {
  var entry = fanouts.get(roomId);
  if (!entry || entry.restarting) return;

  var proc = entry.process;
  var alive = proc.exitCode === null && proc.signalCode === null && !proc.killed;

  if (alive) return;

  if (Date.now() - entry.lastRestart >= STABLE_RUN_MS) entry.restartCount = 0;

  if (entry.restartCount >= MAX_RESTARTS) {
    entry.logStream.write('[' + new Date().toISOString() + '] Max restarts reached, giving up.\n');
    entry.logStream.end();
    clearInterval(entry.healthTimer);
    fanouts.delete(roomId);
    failed.set(roomId, { hostGuestId: entry.hostGuestId, destinations: entry.destinations, at: Date.now() });
    emitter.emit('fanout-failed', { roomId: roomId, platforms: relayAlerts.platformsOf(entry.destinations) });
    logger.error('[rtmp] fanout permanently failed for room', roomId);
    return;
  }

  var backoff = BASE_BACKOFF * Math.pow(2, entry.restartCount);
  entry.restartCount += 1;
  entry.restarting = true;

  entry.logStream.write(
    '[' + new Date().toISOString() + '] Restarting FFmpeg in ' + backoff + 'ms (attempt ' + entry.restartCount + '/' + MAX_RESTARTS + ')\n'
  );

  setTimeout(function() {
    var current = fanouts.get(roomId);
    if (current !== entry) return;
    current.restarting = false;
    current.lastRestart = Date.now();

    var args = buildFfmpegArgs(roomId, current.destinations);
    var newProc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    newProc.stderr.pipe(redactKeys.stream(redactKeys.outputKeys(args))).pipe(current.logStream, { end: false });

    newProc.on('error', function(err) {
      current.logStream.write('[' + new Date().toISOString() + '] FFmpeg error: ' + err.message + '\n');
    });
    newProc.on('exit', function(code, signal) {
      current.logStream.write('[' + new Date().toISOString() + '] FFmpeg exited code=' + code + ' signal=' + signal + '\n');
      onExit(roomId, current, newProc);
    });

    current.process = newProc;
    emitter.emit('fanout-restarted', { roomId: roomId, attempt: current.restartCount, platforms: relayAlerts.platformsOf(current.destinations) });
    // Only say it's back once it has stayed up for a while.
    setTimeout(function() {
      if (fanouts.get(roomId) === current && current.process === newProc && newProc.exitCode === null && !newProc.killed) {
        emitter.emit('fanout-recovered', { roomId: roomId, platforms: relayAlerts.platformsOf(current.destinations) });
      }
    }, RECOVERED_AFTER_MS);
    logger.info('[rtmp] fanout restarted for room', roomId, '(attempt', current.restartCount + ')');
  }, backoff);
}

function stopFanout(roomId) {
  failed.delete(roomId);
  var entry = fanouts.get(roomId);
  if (!entry) return;

  clearInterval(entry.healthTimer);

  try {
    entry.process.kill('SIGTERM');
    setTimeout(function() {
      try {
        if (entry.process.exitCode === null) {
          entry.process.kill('SIGKILL');
        }
      } catch (e) { /* already dead */ }
    }, 3000);
  } catch (err) {
    logger.error('[rtmp] error killing FFmpeg for room', roomId, err);
  }

  entry.logStream.write('[' + new Date().toISOString() + '] Fanout stopped.\n');
  entry.logStream.end();

  fanouts.delete(roomId);
  emitter.emit('fanout-stopped', { roomId: roomId });
  logger.info('[rtmp] fanout stopped for room', roomId);
}

// Start a fan-out that gave up again (e.g. the host's connection dropped for
// longer than the quick restarts and came back). Returns true if restarted.
function resumeFanout(roomId) {
  var f = failed.get(roomId);
  if (!f || fanouts.has(roomId)) return false;
  failed.delete(roomId);
  if (Date.now() - f.at > FAILED_TTL_MS) return false;
  startFanout(roomId, f.hostGuestId, f.destinations);
  logger.info('[rtmp] fanout resumed for room', roomId);
  return true;
}

function getFanoutStatus(roomId) {
  var entry = fanouts.get(roomId);
  if (!entry) return null;

  return {
    roomId:       roomId,
    alive:        entry.process.exitCode === null && !entry.process.killed,
    restartCount: entry.restartCount,
    lastRestart:  entry.lastRestart,
    destinations: entry.destinations.map(function(d) {
      return { platform: d.platform };
    })
  };
}

function getAllFanouts() {
  var result = [];
  fanouts.forEach(function(entry, roomId) {
    result.push({
      roomId:       roomId,
      alive:        entry.process.exitCode === null && !entry.process.killed,
      restartCount: entry.restartCount,
      lastRestart:  entry.lastRestart,
      destinations: entry.destinations.map(function(d) {
        return { platform: d.platform };
      })
    });
  });
  return result;
}

function stopAllFanouts() {
  failed.clear();
  var roomIds = Array.from(fanouts.keys());
  roomIds.forEach(function(roomId) {
    try { stopFanout(roomId); } catch (e) { /* ignore */ }
  });
}

// ─── Exports ──────────────────────────────────────────────────────────────
module.exports = {
  STABLE_RUN_MS:  STABLE_RUN_MS,
  RECOVERED_AFTER_MS: RECOVERED_AFTER_MS,
  startFanout:    startFanout,
  stopFanout:     stopFanout,
  resumeFanout:   resumeFanout,
  stopAllFanouts: stopAllFanouts,
  getFanoutStatus: getFanoutStatus,
  getAllFanouts:   getAllFanouts,
  on:   emitter.on.bind(emitter),
  off:  emitter.off.bind(emitter),
  emit: emitter.emit.bind(emitter)
};
