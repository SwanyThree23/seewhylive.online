'use strict';
// Whole-stage transcription on the server, for the host's AI tools (Remix
// Studio podcasts, songs and mini dramas, and notebooks).
//
// Until now a show's transcript held only what the host's own browser heard
// (speech recognition in LiveRoomPage), so guests' words were missing and
// iPhones often sent nothing. While the host has "AI transcript" on, this
// listens to each speaker who said yes, one at a time, through the media
// server, and sends their speech to the speech-to-text API (Whisper).
// Every line is labelled with who said it ("Sam: ...").
//
// Per speaker: a local PlainTransport consumer of their mic (the same
// pattern as the per-guest recorder), FFmpeg trimming silence and cutting
// 30-second MP3 pieces, each piece transcribed then deleted. Silence is cut
// out before the pieces, so a quiet mic costs nothing.
//
// Consent is decided by the caller (index.js): only people who tapped
// "Allow" are passed to sync(). Audio is never kept; pieces are deleted
// as soon as they're read.
//
// create(deps):
//   mediasoup   getRoomProducers, getOrCreateRouter
//   rtp         { buildSdp, plainConsumer, freePortPair, releasePorts } (RTMP bridge)
//   spawn, transcribe(filePath, roomId) → Promise<string>,
//   onText(roomId, speakerId, name, text, ts), tmpDir, now, logger, segmentSecs

var fs = require('fs');
var path = require('path');

var SEGMENT_SECS = 30;
var MAX_TAPS = 24;              // speakers transcribed at once, whole server
var MAX_PER_ROOM = 8;
var MAX_BYTES = 8 * 1024 * 1024;
var SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function create(deps) {
  var ms = deps.mediasoup;
  var rtp = deps.rtp;
  var now = deps.now || Date.now;
  var log = deps.logger || { info: function() {}, warn: function() {} };
  var segSecs = deps.segmentSecs || SEGMENT_SECS;
  var base = deps.tmpDir || path.join(require('os').tmpdir(), 'seewhy-stage-transcribe');
  var taps = new Map(); // roomId + '/' + speakerId → tap

  function keyOf(roomId, speakerId) { return roomId + '/' + speakerId; }

  // The speaker's own mic (not a screen share or the program feed).
  function micOf(roomId, speakerId) {
    var id = null;
    ms.getRoomProducers(roomId).forEach(function(p) {
      if (p.guestId !== speakerId || p.kind !== 'audio') return;
      var src = p.appData && p.appData.source;
      if (src === 'program' || src === 'screen') return;
      id = p.producerId; // latest wins
    });
    return id;
  }

  async function startTap(w, producerId) {
    var key = keyOf(w.roomId, w.speakerId);
    var tap = { roomId: w.roomId, speakerId: w.speakerId, name: w.name, producerId: producerId, parts: { ports: [], transports: [], consumers: [] },
      dir: path.join(base, w.roomId, w.speakerId), startedAt: now(), done: new Set(), busy: false, stopping: false, proc: null };
    taps.set(key, tap); // reserve the slot before awaiting
    try {
      fs.rmSync(tap.dir, { recursive: true, force: true });
      fs.mkdirSync(tap.dir, { recursive: true });
      var router = await ms.getOrCreateRouter(w.roomId);
      var port = await rtp.freePortPair();
      tap.parts.ports.push(port);
      var a = await rtp.plainConsumer(router, producerId, port);
      tap.parts.transports.push(a.transport);
      tap.parts.consumers.push(a.consumer);
      var sdpPath = path.join(tap.dir, 'in.sdp');
      fs.writeFileSync(sdpPath, rtp.buildSdp(a.consumer, null, port, null));
      var args = ['-hide_banner', '-loglevel', 'error', '-nostdin',
        '-protocol_whitelist', 'file,udp,rtp', '-reorder_queue_size', '512', '-fflags', '+genpts',
        '-i', sdpPath, '-vn', '-ac', '1', '-ar', '16000',
        // Drop pauses longer than a second: only speech reaches the pieces.
        '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=1:stop_threshold=-45dB',
        '-c:a', 'libmp3lame', '-b:a', '32k', '-f', 'segment', '-segment_time', String(segSecs), '-reset_timestamps', '1',
        path.join(tap.dir, 'seg%05d.mp3')];
      tap.proc = deps.spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'ignore'] });
      if (tap.proc && tap.proc.on) {
        tap.proc.on('error', function(e) { log.warn('[stage-transcribe] ffmpeg: ' + e.message); });
        tap.proc.on('exit', function() {
          if (taps.get(key) !== tap) return;
          tap.stopping = true;
          drain(tap, true).then(function() { cleanup(key, tap); });
        });
      }
      a.consumer.resume().catch(function() {});
      log.info('[stage-transcribe] started', { room: w.roomId.slice(0, 8) });
    } catch (e) {
      log.warn('[stage-transcribe] could not start: ' + e.message);
      cleanup(key, tap);
    }
  }

  function teardown(tap) {
    tap.parts.consumers.forEach(function(c) { try { c.close(); } catch (e) {} });
    tap.parts.transports.forEach(function(t) { try { t.close(); } catch (e) {} });
    try { rtp.releasePorts(tap.parts.ports); } catch (e) {}
    tap.parts = { ports: [], transports: [], consumers: [] };
  }

  function cleanup(key, tap) {
    teardown(tap);
    if (taps.get(key) === tap) taps.delete(key);
    try { fs.rmSync(tap.dir, { recursive: true, force: true }); } catch (e) {}
  }

  // Transcribe finished pieces in order: a piece is finished once a later one
  // exists, or when FFmpeg has stopped. Each piece is deleted after.
  async function drain(tap, final) {
    if (tap.busy) return;
    tap.busy = true;
    try {
      var files = [];
      try { files = fs.readdirSync(tap.dir).filter(function(f) { return /^seg\d+\.mp3$/.test(f); }).sort(); } catch (e) { files = []; }
      var ready = final ? files : files.slice(0, -1);
      for (var i = 0; i < ready.length; i++) {
        var f = ready[i];
        if (tap.done.has(f)) continue;
        tap.done.add(f);
        var full = path.join(tap.dir, f);
        try {
          var size = fs.statSync(full).size;
          if (size > 2048 && size < MAX_BYTES && !tap.withdrawn) {
            var text = String((await deps.transcribe(full, tap.roomId)) || '').trim();
            if (text && !tap.withdrawn) deps.onText(tap.roomId, tap.speakerId, tap.name, text, now());
          }
        } catch (e) { log.warn('[stage-transcribe] piece: ' + e.message); }
        try { fs.unlinkSync(full); } catch (e) {}
      }
    } finally { tap.busy = false; }
  }

  function stopTap(key, opts) {
    var tap = taps.get(key);
    if (!tap || tap.stopping) return;
    tap.stopping = true;
    // Withdrawn consent: what wasn't transcribed yet is thrown away, not read.
    if (opts && opts.withdrawn) tap.withdrawn = true;
    try { tap.proc.kill('SIGINT'); } catch (e) {}
    // FFmpeg reading RTP can sit in a read and ignore the first SIGINT.
    var t2 = setTimeout(function() { if (taps.get(key) === tap) { try { tap.proc.kill('SIGINT'); } catch (e) {} } }, 1000);
    if (t2.unref) t2.unref();
    var t = setTimeout(function() {
      if (taps.get(key) !== tap) return;
      try { tap.proc.kill('SIGKILL'); } catch (e) {}
      drain(tap, true).then(function() { cleanup(key, tap); });
    }, 5000);
    if (t.unref) t.unref();
  }

  // Called on a timer with who should be transcribed right now:
  // [{ roomId, speakerId, name }]. Starts, re-points (new mic) and stops taps.
  function sync(wanted) {
    var want = new Map();
    var perRoom = {};
    (wanted || []).forEach(function(w) {
      if (!w || !SAFE_ID.test(String(w.roomId)) || !SAFE_ID.test(String(w.speakerId))) return;
      perRoom[w.roomId] = (perRoom[w.roomId] || 0) + 1;
      if (perRoom[w.roomId] > MAX_PER_ROOM) return;
      want.set(keyOf(w.roomId, w.speakerId), w);
    });
    taps.forEach(function(tap, key) {
      var w = want.get(key);
      if (!w) return stopTap(key);
      var mic = micOf(tap.roomId, tap.speakerId);
      if (mic !== tap.producerId) return stopTap(key); // mic changed or gone: restart next round
      if (w.name) tap.name = String(w.name).slice(0, 40);
      drain(tap, false);
    });
    want.forEach(function(w, key) {
      if (taps.has(key) || taps.size >= MAX_TAPS) return;
      var mic = micOf(w.roomId, w.speakerId);
      if (!mic) return;
      startTap({ roomId: w.roomId, speakerId: w.speakerId, name: String(w.name || 'Guest').slice(0, 40) }, mic);
    });
  }

  // Someone said no after saying yes: stop now and drop their unread audio.
  function withdraw(roomId, speakerId) { stopTap(keyOf(roomId, speakerId), { withdrawn: true }); }

  function active(roomId) {
    var out = [];
    taps.forEach(function(t) { if (!roomId || t.roomId === roomId) out.push({ speakerId: t.speakerId, name: t.name }); });
    return out;
  }

  return { sync: sync, withdraw: withdraw, active: active };
}

module.exports = { create: create, SEGMENT_SECS: SEGMENT_SECS, MAX_PER_ROOM: MAX_PER_ROOM };
