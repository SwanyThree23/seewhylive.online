'use strict';
// Per-destination relays: one small FFmpeg per destination, each reading the
// room's feed from the local ingest. Unlike the one-process fan-outs
// (rtmp.js, /api/fanout-start), a destination can be added or stopped while
// you are live without touching the others, and each restarts on its own.
//
// Orientation:
//   landscape  stream copy (no re-encode, almost free)
//   portrait   9:16 for vertical platforms: the 16:9 picture centred on a
//              blurred fill ('fit') or centre-cropped ('crop'). Re-encodes,
//              so the number at once is capped per server.
//
// Keys live only in memory here: never returned by list(), never logged
// (FFmpeg's stderr is discarded).

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PRIV = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
var KEY_RE = /^[A-Za-z0-9_\-.?=&]{1,300}$/;

var PLATFORM_HOSTS = [
  [/youtube\.com$/i, 'youtube'], [/twitch\.tv$/i, 'twitch'], [/facebook\.com$/i, 'facebook'],
  [/tiktok/i, 'tiktok'], [/live-video\.net$/i, 'kick'], [/instagram\.com$/i, 'instagram'],
  [/(x|twitter|pscp)\.(com|tv)$/i, 'x'], [/linkedin\.com$/i, 'linkedin'], [/rumble\.com$/i, 'rumble']
];

function platformOf(url) {
  var h = '';
  try { h = new URL(url).hostname; } catch (e) { return 'custom'; }
  for (var i = 0; i < PLATFORM_HOSTS.length; i++) if (PLATFORM_HOSTS[i][0].test(h)) return PLATFORM_HOSTS[i][1];
  return 'custom';
}

// SSRF guard: rtmp(s) only, public hosts only, after DNS resolution too.
async function checkUrl(url, lookup) {
  var u;
  try { u = new URL(String(url || '')); } catch (e) { return 'That server address isn’t a valid link.'; }
  if (!/^rtmps?:$/i.test(u.protocol)) return 'The server address must start with rtmp:// or rtmps://.';
  if (!u.hostname || PRIV.test(u.hostname)) return 'That server address isn’t allowed.';
  if (lookup) {
    try {
      var r = await lookup(u.hostname);
      if (PRIV.test(r.address)) return 'That server address isn’t allowed.';
    } catch (e) { return 'Couldn’t find that server. Check the address.'; }
  }
  return null;
}

function outputUrl(url, key) {
  return String(url).replace(/\/+$/, '') + '/' + key;
}

// FFmpeg arguments for one relay.
function buildArgs(inputUrl, outUrl, orientation, portraitMode) {
  var args = ['-hide_banner', '-loglevel', 'error', '-rw_timeout', '10000000', '-i', inputUrl];
  if (orientation !== 'portrait') return args.concat(['-c', 'copy', '-f', 'flv', outUrl]);
  var vf = portraitMode === 'crop'
    ? '[0:v]scale=-2:1920,crop=1080:1920[v]'
    : '[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2[bg];[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[v]';
  return args.concat([
    '-filter_complex', vf, '-map', '[v]', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
    '-b:v', '4500k', '-maxrate', '4500k', '-bufsize', '9000k', '-g', '60', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-f', 'flv', outUrl
  ]);
}

// opts: { spawn(cmd, args, opts), now(), lookup(host), inputUrl(roomId),
//         onEvent(roomId, relayId, event, info), maxPerRoom, maxPortrait,
//         maxRestarts, backoffMs, liveAfterMs, stableMs, newId() }
function create(opts) {
  opts = opts || {};
  var now = opts.now || Date.now;
  var MAX_ROOM = opts.maxPerRoom || 10;
  var MAX_PORTRAIT = opts.maxPortrait == null ? 2 : opts.maxPortrait;
  var MAX_RESTARTS = opts.maxRestarts || 4;
  var BACKOFF = opts.backoffMs || 2000;
  var LIVE_AFTER = opts.liveAfterMs || 8000;
  var STABLE = opts.stableMs || 60000;
  var newId = opts.newId || function () { return require('crypto').randomBytes(6).toString('hex'); };
  var inputUrl = opts.inputUrl || function (roomId) { return 'rtmp://127.0.0.1:1935/live/' + roomId; };
  var onEvent = opts.onEvent || function () {};
  var rooms = new Map(); // roomId → Map<id, relay>

  function portraitCount() {
    var n = 0;
    rooms.forEach(function (m) { m.forEach(function (r) { if (r.orientation === 'portrait' && r.state !== 'stopped') n += 1; }); });
    return n;
  }

  function run(roomId, r) {
    var proc = opts.spawn('ffmpeg', buildArgs(inputUrl(roomId), outputUrl(r.url, r.key), r.orientation, r.portraitMode), { stdio: ['ignore', 'ignore', 'ignore'] });
    r.proc = proc;
    r.runStartedAt = now();
    clearTimeout(r.liveTimer);
    r.liveTimer = setTimeout(function () {
      if (r.proc !== proc || r.stopped) return;
      var wasReconnecting = r.state === 'reconnecting';
      r.state = 'live';
      if (wasReconnecting) onEvent(roomId, r.id, 'recovered', publicView(r));
    }, LIVE_AFTER);
    if (r.liveTimer.unref) r.liveTimer.unref();
    proc.on('error', function () { /* reported through exit */ });
    proc.on('exit', function () {
      if (r.proc !== proc || r.stopped) return;
      if (now() - r.runStartedAt >= STABLE) r.restarts = 0;
      if (r.restarts >= MAX_RESTARTS) {
        r.state = 'stopped';
        r.stoppedReason = 'gave-up';
        onEvent(roomId, r.id, 'failed', publicView(r));
        return;
      }
      var wait = BACKOFF * Math.pow(2, r.restarts);
      r.restarts += 1;
      r.totalRestarts += 1;
      r.state = 'reconnecting';
      onEvent(roomId, r.id, 'restarted', publicView(r));
      r.retryTimer = setTimeout(function () { if (!r.stopped) run(roomId, r); }, wait);
      if (r.retryTimer.unref) r.retryTimer.unref();
    });
  }

  function publicView(r) {
    return {
      id: r.id, label: r.label, platform: r.platform, orientation: r.orientation,
      portraitMode: r.orientation === 'portrait' ? r.portraitMode : null,
      state: r.state, startedAt: r.startedAt, restarts: r.totalRestarts,
      destId: r.destId || null, stoppedReason: r.stoppedReason || null
    };
  }

  // d: { url, key, label, platform, orientation, portraitMode, destId, ownerId }
  // Resolves { ok, relay } or { ok: false, error, status }.
  async function add(roomId, d) {
    if (!UUID_RE.test(String(roomId || ''))) return { ok: false, status: 400, error: 'invalid room' };
    var key = String((d && d.key) || '').trim();
    if (!key || !KEY_RE.test(key)) return { ok: false, status: 400, error: 'That stream key has characters a stream key can’t have.' };
    var bad = await checkUrl(d.url, opts.lookup);
    if (bad) return { ok: false, status: 400, error: bad };
    var m = rooms.get(roomId) || new Map();
    var active = Array.from(m.values()).filter(function (r) { return r.state !== 'stopped'; });
    if (active.length >= MAX_ROOM) return { ok: false, status: 400, error: 'You’re already sending to ' + MAX_ROOM + ' places from this room.' };
    if (active.some(function (r) { return r.url === String(d.url).replace(/\/+$/, '') && r.key === key; })) return { ok: false, status: 409, error: 'You’re already sending to that destination.' };
    var orientation = d.orientation === 'portrait' ? 'portrait' : 'landscape';
    if (orientation === 'portrait' && portraitCount() >= MAX_PORTRAIT) {
      return { ok: false, status: 503, error: 'Vertical streams are busy on this server right now. Try landscape, or again in a few minutes.' };
    }
    var r = {
      id: newId(), url: String(d.url).replace(/\/+$/, ''), key: key,
      label: String(d.label || '').slice(0, 60) || null, platform: d.platform || platformOf(d.url),
      orientation: orientation, portraitMode: d.portraitMode === 'crop' ? 'crop' : 'fit',
      destId: d.destId || null, ownerId: d.ownerId || null,
      state: 'starting', startedAt: now(), restarts: 0, totalRestarts: 0, stopped: false
    };
    if (!r.label) r.label = r.platform === 'custom' ? 'Custom destination' : r.platform;
    m.set(r.id, r);
    rooms.set(roomId, m);
    run(roomId, r);
    onEvent(roomId, r.id, 'started', publicView(r));
    return { ok: true, relay: publicView(r) };
  }

  function kill(r) {
    r.stopped = true;
    clearTimeout(r.liveTimer);
    clearTimeout(r.retryTimer);
    try { if (r.proc && r.proc.exitCode == null) r.proc.kill('SIGTERM'); } catch (e) { /* gone */ }
  }

  function remove(roomId, id) {
    var m = rooms.get(roomId);
    var r = m && m.get(id);
    if (!r) return false;
    kill(r);
    m.delete(id);
    if (!m.size) rooms.delete(roomId);
    onEvent(roomId, id, 'stopped', publicView(Object.assign({}, r, { state: 'stopped', stoppedReason: 'by-you' })));
    return true;
  }

  function removeAll(roomId) {
    var m = rooms.get(roomId);
    if (!m) return 0;
    var n = 0;
    Array.from(m.keys()).forEach(function (id) { if (remove(roomId, id)) n += 1; });
    return n;
  }

  // Try a relay that gave up again (e.g. the platform was down).
  function retry(roomId, id) {
    var m = rooms.get(roomId);
    var r = m && m.get(id);
    if (!r || r.state !== 'stopped') return null;
    r.stopped = false;
    r.restarts = 0;
    r.stoppedReason = null;
    r.state = 'starting';
    run(roomId, r);
    return publicView(r);
  }

  function list(roomId) {
    var m = rooms.get(roomId);
    return m ? Array.from(m.values()).map(publicView) : [];
  }

  function stopAll() { Array.from(rooms.keys()).forEach(removeAll); }

  return { add: add, remove: remove, removeAll: removeAll, retry: retry, list: list, stopAll: stopAll, _rooms: rooms };
}

module.exports = { create: create, buildArgs: buildArgs, checkUrl: checkUrl, platformOf: platformOf, outputUrl: outputUrl };
