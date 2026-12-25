'use strict';
// Server-side transcription for shows sent from an encoder (OBS and other
// RTMP software). Browser hosts are transcribed by their own speech
// recognition (LiveRoomPage); an encoder show has no browser doing that, so
// while one is live this reads the room's local feed (live/<roomId> on the
// MediaMTX server), cuts the audio into 30-second MP3 pieces with FFmpeg and
// sends each piece to the speech-to-text API. Lines go to the room's caption
// log marked silent: kept for the host's Remix Studio transcript, never shown
// to viewers. Each piece is deleted once transcribed.
//
// deps: { spawn, transcribe(filePath) → Promise<string>, onText(roomId, text, ts),
//         inputUrl(roomId), tmpDir, now(), logger, segmentSecs }

var fs = require('fs');
var path = require('path');

var SEGMENT_SECS = 30;
var MAX_ROOMS = 20;          // concurrent encoder shows transcribed at once
var MAX_BYTES = 8 * 1024 * 1024;

function create(deps) {
  var now = deps.now || Date.now;
  var log = deps.logger || { info: function() {}, warn: function() {} };
  var segSecs = deps.segmentSecs || SEGMENT_SECS;
  var base = deps.tmpDir || path.join(require('os').tmpdir(), 'seewhy-transcribe');
  var running = new Map(); // roomId → { proc, dir, startedAt, done: Set, busy, stopping }

  function start(roomId) {
    if (running.has(roomId) || running.size >= MAX_ROOMS) return false;
    var dir = path.join(base, String(roomId).replace(/[^A-Za-z0-9_-]/g, '_'));
    try { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); } catch (e) { log.warn('[transcribe] ' + e.message); return false; }
    var args = ['-hide_banner', '-loglevel', 'error', '-i', deps.inputUrl(roomId), '-vn', '-ac', '1', '-ar', '16000',
      '-c:a', 'libmp3lame', '-b:a', '32k', '-f', 'segment', '-segment_time', String(segSecs), '-reset_timestamps', '1',
      path.join(dir, 'seg%05d.mp3')];
    var proc;
    try { proc = deps.spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'ignore'] }); } catch (e) { log.warn('[transcribe] ffmpeg: ' + e.message); return false; }
    var r = { proc: proc, dir: dir, startedAt: now(), done: new Set(), busy: false, stopping: false };
    running.set(roomId, r);
    if (proc && proc.on) {
      proc.on('error', function(e) { log.warn('[transcribe] ffmpeg ' + roomId.slice(0, 8) + ': ' + e.message); });
      proc.on('exit', function() {
        if (running.get(roomId) !== r) return;
        // The feed ended or FFmpeg died: read what's left, then forget the room.
        r.stopping = true;
        drain(roomId, true).then(function() { cleanup(roomId, r); });
      });
    }
    log.info('[transcribe] started for room ' + roomId.slice(0, 8));
    return true;
  }

  function cleanup(roomId, r) {
    if (running.get(roomId) === r) running.delete(roomId);
    try { fs.rmSync(r.dir, { recursive: true, force: true }); } catch (e) { /* gone */ }
  }

  // Transcribe finished pieces in order. A piece is finished once a later one
  // exists (FFmpeg has moved on), or when the process has stopped (final).
  async function drain(roomId, final) {
    var r = running.get(roomId);
    if (!r || r.busy) return;
    r.busy = true;
    try {
      var files = [];
      try { files = fs.readdirSync(r.dir).filter(function(f) { return /^seg\d+\.mp3$/.test(f); }).sort(); } catch (e) { files = []; }
      var ready = final ? files : files.slice(0, -1);
      for (var i = 0; i < ready.length; i++) {
        var f = ready[i];
        if (r.done.has(f)) continue;
        r.done.add(f);
        var full = path.join(r.dir, f);
        var idx = parseInt(f.slice(3), 10) || 0;
        try {
          var size = fs.statSync(full).size;
          if (size > 1024 && size < MAX_BYTES) {
            var text = String((await deps.transcribe(full, roomId)) || '').trim();
            if (text) deps.onText(roomId, text, r.startedAt + idx * segSecs * 1000);
          }
        } catch (e) { log.warn('[transcribe] piece ' + f + ': ' + e.message); }
        try { fs.unlinkSync(full); } catch (e) { /* ignore */ }
      }
    } finally { r.busy = false; }
  }

  function stop(roomId) {
    var r = running.get(roomId);
    if (!r || r.stopping) return;
    r.stopping = true;
    try { r.proc.kill('SIGINT'); } catch (e) { /* already gone */ }
    // If no exit event ever comes (fake or stuck process), still finish.
    var t = setTimeout(function() { if (running.get(roomId) === r) drain(roomId, true).then(function() { cleanup(roomId, r); }); }, 5000);
    if (t.unref) t.unref();
  }

  // Called on a timer with the rooms that should be transcribed right now.
  function sync(wanted) {
    var want = new Set(wanted);
    want.forEach(function(id) { if (!running.has(id)) start(id); });
    running.forEach(function(r, id) {
      if (!want.has(id)) stop(id);
      else drain(id, false);
    });
  }

  return { start: start, stop: stop, sync: sync, drain: drain, active: function() { return Array.from(running.keys()); } };
}

// OpenAI speech-to-text for one file. Resolves the text.
// key: a key the show's crew lent (lib/aiKeyLend.js); else the server's.
function openaiTranscribe(filePath, key) {
  key = key || process.env.OPENAI_API_KEY;
  var form = new FormData();
  form.append('model', process.env.TRANSCRIBE_MODEL || 'whisper-1');
  form.append('response_format', 'text');
  form.append('file', new Blob([fs.readFileSync(filePath)], { type: 'audio/mpeg' }), path.basename(filePath));
  return fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form, signal: AbortSignal.timeout(60000),
  }).then(function(res) {
    if (!res.ok) { var e = new Error('speech-to-text refused (' + res.status + ')'); e.status = res.status; throw e; }
    return res.text();
  });
}

module.exports = { create: create, openaiTranscribe: openaiTranscribe, SEGMENT_SECS: SEGMENT_SECS };
