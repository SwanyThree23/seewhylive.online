'use strict';
// Per-guest ("ISO") recording. While a room is recording, every on-air
// participant gets their own FFmpeg process that copies their camera and mic
// (no re-encode) into Matroska chunks of SEGMENT seconds. Each chunk is
// uploaded as soon as it closes, so a crash costs at most one chunk; chunks
// left on disk by a crash are uploaded by sweep() at the next start.
//
// Layout on disk and in storage:  <roomId>/<sessionId>/<guestId>/take<N>-<NNNN>.mkv
//
// create(opts):
//   mediasoup     getRoomProducers, getOrCreateRouter
//   rtp           { buildSdp, plainConsumer, freePortPair, releasePorts } (RTMP bridge)
//   dir           local working directory
//   segmentSeconds  chunk length (default 300)
//   upload(localPath, key) → Promise<{ storage: 'supabase'|'local' }>
//   onChunk({ roomId, sessionId, guestId, name, take, seq, key, localPath, bytes, storage, status })
//   spawn, logger, now, retryDelays

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
var CHUNK_RE = /^take(\d+)-(\d{4})\.mkv$/;

function create(opts) {
  var ms = opts.mediasoup;
  var rtp = opts.rtp;
  var dir = opts.dir;
  var SEG = Math.max(10, parseInt(opts.segmentSeconds, 10) || 300);
  var spawn = opts.spawn || require('./childReaper').spawn;
  var logger = opts.logger || console;
  var now = opts.now || Date.now;
  var upload = opts.upload;
  var onChunk = opts.onChunk || function() {};

  var sessions = new Map();   // roomId → { sessionId, startedAt, by, guests: Map<guestId, Guest> }

  function chunkKey(roomId, sessionId, guestId, file) { return [roomId, sessionId, guestId, file].join('/'); }

  // ── uploads (serialised per file, retried) ───────────────────────────────
  var uploading = new Set();
  function uploadChunk(meta) {
    if (uploading.has(meta.localPath)) return Promise.resolve();
    uploading.add(meta.localPath);
    var bytes = 0;
    try { bytes = fs.statSync(meta.localPath).size; } catch (e) { uploading.delete(meta.localPath); return Promise.resolve(); }
    meta.bytes = bytes;
    var attempt = 0;
    var delays = opts.retryDelays || [2000, 8000, 30000];
    function go() {
      return Promise.resolve().then(function() { return upload(meta.localPath, meta.key); }).then(function(r) {
        meta.storage = (r && r.storage) || 'local';
        meta.status = 'uploaded';
        onChunk(meta);
        uploading.delete(meta.localPath);
      }, function(err) {
        if (attempt < delays.length) {
          var d = delays[attempt++];
          logger.warn('[iso] upload failed, retrying', { key: meta.key, err: err && err.message, in: d });
          return new Promise(function(r) { setTimeout(r, d); }).then(go);
        }
        meta.status = 'failed';
        meta.storage = 'local';
        logger.error('[iso] upload gave up; chunk kept on disk', { key: meta.key, err: err && err.message });
        onChunk(meta);
        uploading.delete(meta.localPath);
      });
    }
    return go();
  }

  // ── one take = one FFmpeg process for one participant ────────────────────
  async function startTake(roomId, sess, g) {
    var producers = g.producers;
    var router = await ms.getOrCreateRouter(roomId);
    var parts = { ports: [], transports: [], consumers: [] };
    var audio = null, video = null, aPort = null, vPort = null;
    try {
      if (producers.audio) {
        aPort = await rtp.freePortPair(); parts.ports.push(aPort);
        var a = await rtp.plainConsumer(router, producers.audio, aPort);
        parts.transports.push(a.transport); audio = a.consumer; parts.consumers.push(audio);
      }
      if (producers.video) {
        vPort = await rtp.freePortPair(); parts.ports.push(vPort);
        var v = await rtp.plainConsumer(router, producers.video, vPort);
        parts.transports.push(v.transport); video = v.consumer; parts.consumers.push(video);
        // Simulcast: record the best layer.
        try { await video.setPreferredLayers({ spatialLayer: 2, temporalLayer: 2 }); } catch (e) {}
      }
    } catch (err) {
      teardown(parts);
      throw err;
    }
    g.take += 1;
    var take = g.take;
    var gdir = path.join(dir, roomId, sess.sessionId, g.guestId);
    fs.mkdirSync(gdir, { recursive: true });
    var sdpPath = path.join(gdir, 'take' + take + '.sdp');
    fs.writeFileSync(sdpPath, rtp.buildSdp(audio, video, aPort, vPort));
    var listPath = path.join(gdir, 'take' + take + '.csv');
    var args = [
      '-hide_banner', '-loglevel', 'warning', '-nostdin',
      '-protocol_whitelist', 'file,udp,rtp',
      '-analyzeduration', '3000000', '-probesize', '5000000',
      '-reorder_queue_size', '512', '-fflags', '+genpts',
      '-i', sdpPath,
      '-map', '0', '-c', 'copy',
      '-f', 'segment', '-segment_time', String(SEG), '-segment_format', 'matroska',
      '-reset_timestamps', '1',
      '-segment_list', listPath, '-segment_list_type', 'csv',
      path.join(gdir, 'take' + take + '-%04d.mkv')
    ];
    var ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    var errTail = '';
    if (ff.stderr) ff.stderr.on('data', function(d) { errTail = (errTail + d).slice(-800); });
    var t = {
      take: take, ff: ff, parts: parts, dir: gdir, listPath: listPath, sdpPath: sdpPath,
      done: new Set(), startedAt: now(), timers: [], exited: false
    };
    g.current = t;

    function collect(final) {
      var files = [];
      try {
        String(fs.readFileSync(listPath, 'utf8')).split(/\r?\n/).forEach(function(line) {
          var f = line.split(',')[0];
          if (CHUNK_RE.test(f)) files.push(f);
        });
      } catch (e) { /* no list yet */ }
      if (final) {
        // After exit every chunk of this take is complete, listed or not.
        try { fs.readdirSync(gdir).forEach(function(f) { var m = CHUNK_RE.exec(f); if (m && +m[1] === take && files.indexOf(f) < 0) files.push(f); }); } catch (e) {}
      }
      files.forEach(function(f) {
        if (t.done.has(f)) return;
        t.done.add(f);
        var m = CHUNK_RE.exec(f);
        var meta = {
          roomId: roomId, sessionId: sess.sessionId, guestId: g.guestId, name: g.name,
          take: take, seq: +m[2], key: chunkKey(roomId, sess.sessionId, g.guestId, f),
          localPath: path.join(gdir, f), status: 'pending'
        };
        g.chunks.push(meta);
        uploadChunk(meta);
      });
    }
    t.timers.push(setInterval(function() { collect(false); }, 2000));
    // Copy mode can only cut a chunk on a keyframe. Ask for keyframes while
    // starting, then from just before each chunk's nominal end until FFmpeg
    // has actually closed it (not continuously: keyframes cost every viewer).
    if (video) {
      var lastKf = 0;
      t.timers.push(setInterval(function() {
        if (video.closed) return;
        var el = (now() - t.startedAt) / 1000;
        var closed = 0;
        try { closed = String(fs.readFileSync(listPath, 'utf8')).split(/\r?\n/).filter(function(l) { return l; }).length; } catch (e) {}
        var due = el < 8 || el >= (closed + 1) * SEG - 1;
        if (due && now() - lastKf > 950) {
          lastKf = now();
          video.requestKeyFrame().catch(function() {});
        }
      }, 500));
    }
    // A source going away ends the take; ensureGuest starts the next one.
    parts.consumers.forEach(function(c) {
      c.on('producerclose', function() { if (g.current === t) stopTake(g); });
    });
    ff.on('exit', function(code, signal) {
      t.exited = true;
      t.timers.forEach(clearInterval);
      collect(true);
      teardown(parts);
      try { fs.unlinkSync(sdpPath); } catch (e) {}
      if (process.env.ISO_DEBUG) logger.info('[iso] take exit', { guestId: g.guestId, take: take, code: code, signal: signal, layers: video && video.currentLayers, err: errTail.slice(-300) });
      if (code && !t.stopping) logger.warn('[iso] ffmpeg exited', { roomId: roomId, guestId: g.guestId, code: code, signal: signal, err: errTail.slice(-300) });
      if (g.current === t) g.current = null;
      if (t.onExit) t.onExit();
    });
    // Unpause once FFmpeg has bound its ports.
    setTimeout(function() {
      parts.consumers.forEach(function(c) { if (!c.closed) c.resume().catch(function() {}); });
    }, 800);
    return t;
  }

  function teardown(parts) {
    parts.consumers.forEach(function(c) { try { c.close(); } catch (e) {} });
    parts.transports.forEach(function(tr) { try { tr.close(); } catch (e) {} });
    rtp.releasePorts(parts.ports);
  }

  function stopTake(g) {
    var t = g.current;
    if (!t) return Promise.resolve();
    g.current = null;
    return new Promise(function(resolve) {
      if (t.exited) return resolve();
      t.stopping = true;
      t.onExit = resolve;
      // SIGINT lets FFmpeg finish the open chunk properly. Once it's running,
      // one SIGINT doesn't interrupt a blocking read (if the source is already
      // gone nothing arrives to end it); the second one does, still finishing
      // the file.
      try { t.ff.kill('SIGINT'); } catch (e) { resolve(); }
      setTimeout(function() { if (!t.exited) { try { t.ff.kill('SIGINT'); } catch (e) {} } }, 1000);
      setTimeout(function() { if (!t.exited) { try { t.ff.kill('SIGKILL'); } catch (e) {} } }, 5000);
      setTimeout(resolve, 6000);
    });
  }

  function currentProducers(roomId, guestId) {
    var out = { audio: null, video: null };
    ms.getRoomProducers(roomId).forEach(function(p) {
      if (p.guestId !== guestId) return;
      var src = p.appData && p.appData.source;
      if (src === 'program' || src === 'screen' || src === 'audio-stage') return;
      out[p.kind === 'audio' ? 'audio' : 'video'] = p.producerId;   // latest wins
    });
    return out;
  }

  // ── public API ────────────────────────────────────────────────────────────
  function start(roomId, by) {
    if (!SAFE_ID.test(roomId)) throw new Error('bad room id');
    if (sessions.has(roomId)) return sessions.get(roomId);
    var sess = { sessionId: new Date(now()).toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-' + crypto.randomBytes(3).toString('hex'), startedAt: now(), by: by || null, guests: new Map() };
    sessions.set(roomId, sess);
    return sess;
  }

  // (Re)start this participant's take if their camera/mic changed.
  // Debounced: a guest re-publishing makes several producers in a row.
  function ensureGuest(roomId, guestId, name) {
    var sess = sessions.get(roomId);
    if (!sess || !SAFE_ID.test(String(guestId))) return;
    var g = sess.guests.get(guestId);
    if (!g) { g = { guestId: guestId, name: name || guestId, take: 0, chunks: [], current: null, timer: null, busy: Promise.resolve() }; sess.guests.set(guestId, g); }
    if (name) g.name = name;
    clearTimeout(g.timer);
    g.timer = setTimeout(function() {
      g.busy = g.busy.then(async function() {
        if (sessions.get(roomId) !== sess) return;
        var want = currentProducers(roomId, guestId);
        var cur = g.current;
        if (cur && !cur.exited && g.producers && g.producers.audio === want.audio && g.producers.video === want.video) return;
        await stopTake(g);
        if (!want.audio && !want.video) return;
        g.producers = want;
        try { await startTake(roomId, sess, g); }
        catch (e) { logger.error('[iso] could not start take', { roomId: roomId, guestId: guestId, err: e.message }); }
      });
    }, 1500);
  }

  function stopGuest(roomId, guestId) {
    var sess = sessions.get(roomId);
    var g = sess && sess.guests.get(guestId);
    if (!g) return Promise.resolve();
    clearTimeout(g.timer);
    g.busy = g.busy.then(function() { return stopTake(g); });
    return g.busy;
  }

  function stop(roomId) {
    var sess = sessions.get(roomId);
    if (!sess) return Promise.resolve(null);
    sessions.delete(roomId);
    var all = [];
    sess.guests.forEach(function(g) { clearTimeout(g.timer); all.push(g.busy.then(function() { return stopTake(g); })); });
    return Promise.all(all).then(function() { return sess; });
  }

  function status(roomId) {
    var sess = sessions.get(roomId);
    if (!sess) return { active: false };
    var guests = [];
    sess.guests.forEach(function(g) {
      var up = 0, pend = 0, failed = 0, bytes = 0;
      g.chunks.forEach(function(c) { if (c.status === 'uploaded') up++; else if (c.status === 'failed') failed++; else pend++; bytes += c.bytes || 0; });
      guests.push({ guestId: g.guestId, name: g.name, recording: !!(g.current && !g.current.exited), takes: g.take, chunks: g.chunks.length, uploaded: up, pending: pend, failed: failed, bytes: bytes });
    });
    return { active: true, sessionId: sess.sessionId, startedAt: sess.startedAt, segmentSeconds: SEG, guests: guests };
  }

  function isActive(roomId) { return sessions.has(roomId); }

  // Who started the room's recording — lets that host read the files even when
  // they are publishing over RTMP (OBS) rather than WHIP, where no whip room
  // host is known.
  function owner(roomId) {
    var sess = sessions.get(roomId);
    return sess ? sess.by : null;
  }

  // Upload chunks a previous process left behind (crash or restart).
  function sweep() {
    var found = [];
    function walk(d, depth, parts) {
      var ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      ents.forEach(function(e) {
        if (e.isDirectory() && depth < 3 && SAFE_ID.test(e.name)) walk(path.join(d, e.name), depth + 1, parts.concat(e.name));
        else if (e.isFile() && depth === 3 && CHUNK_RE.test(e.name)) found.push({ dir: d, file: e.name, parts: parts });
      });
    }
    walk(dir, 0, []);
    found.forEach(function(f) {
      var m = CHUNK_RE.exec(f.file);
      uploadChunk({
        roomId: f.parts[0], sessionId: f.parts[1], guestId: f.parts[2], name: null,
        take: +m[1], seq: +m[2], key: chunkKey(f.parts[0], f.parts[1], f.parts[2], f.file),
        localPath: path.join(f.dir, f.file), status: 'pending', swept: true
      });
    });
    return found.length;
  }

  return {
    start: start, stop: stop, ensureGuest: ensureGuest, stopGuest: stopGuest,
    status: status, isActive: isActive, owner: owner, sweep: sweep,
    _sessions: sessions, _currentProducers: currentProducers
  };
}

module.exports = { create: create, CHUNK_RE: CHUNK_RE };