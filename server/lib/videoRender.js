'use strict';
/*
 * 🌙 Video maker, step 2: "make it while I sleep". Turns a saved video plan
 * (lib/videoPlan.js) into a rough-cut MP4 in the background:
 *   1. voice    — each line read by an AI voice (or "no voice": text and music)
 *   2. pictures — an AI picture for each ✨ AI shot (Pro and Studio, capped)
 *   3. render   — one segment per line (picture or card, the line as a caption),
 *                 joined, with one of the creator's own Music Studio songs
 *                 under it quietly if they pick one
 * Shots the creator films or brings ("film", "photo") become labelled
 * placeholder cards ("YOUR SHOT: …") to swap in their editor: an honest
 * rough cut, not a pretend finished film.
 *
 * Stop & adjust: pause between items, change the script, resume. Lines whose
 * text didn't change keep their voice and picture (files are keyed by a hash
 * of the line), so a resume only redoes what changed. One job runs at a time
 * on the server; a restart pauses running jobs instead of losing them.
 * Owner-only. Every paid step is checked against the plan before it runs.
 */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var MAX_PICTURES = 12;        // AI pictures per video
var VIDEOS_PER_DAY = 5;       // finished-or-started renders per creator per day
var VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
var SIZES = { vertical: [1080, 1920], wide: [1920, 1080] };
var QUALITY = { '1080': 1, '720': 2 / 3, '480': 4 / 9 };   // 1080×1920, 720×1280, 480×854
function frame(shape, quality) {
  var b = SIZES[shape] || SIZES.vertical, k = QUALITY[quality] || 1;
  return [Math.round(b[0] * k / 2) * 2, Math.round(b[1] * k / 2) * 2];
}
var MEDIA_PER_PLAN = 40;      // swapped-in photos and clips per video plan
var MAX_IMAGE = 15 * 1024 * 1024;
var MAX_CLIP = 48 * 1024 * 1024;   // under nginx's 50M client_max_body_size
var MEDIA_TYPES = { 'image/jpeg': ['image', 'jpg'], 'image/png': ['image', 'png'], 'image/webp': ['image', 'webp'],
  'video/mp4': ['video', 'mp4'], 'video/quicktime': ['video', 'mov'], 'video/webm': ['video', 'webm'] };
var STYLE = 'a clean, cinematic illustration with soft light and rich colour, no text or lettering';

function err(status, msg) { var e = new Error(msg); e.status = status; return e; }
function hash(s) { return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12); }
function wrap(text, width) {
  var words = String(text || '').split(/\s+/).filter(Boolean), lines = [], cur = '';
  words.forEach(function(w) { if ((cur + ' ' + w).trim().length > width) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
  if (cur) lines.push(cur);
  return lines.slice(0, 6).join('\n');
}
// Plain text only in captions (the font has no emoji; control characters out).
function plain(s) { return String(s || '').replace(/[^\x20-\x7E\u00A0-\u024F\u2018-\u201D\u2026\n]/g, '').trim(); }

function create(deps) {
  var db = deps.db, plans = deps.plans, now = deps.now || Date.now;
  var spawn = deps.spawn || require('child_process').spawn;
  var logger = deps.logger || { warn: function() {}, info: function() {} };
  var dir = deps.dir;
  var onChange = deps.onChange || function() {};
  db.exec('CREATE TABLE IF NOT EXISTS video_renders (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, user_id TEXT NOT NULL, status TEXT NOT NULL,' +
    ' step TEXT, done INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, opts TEXT, file TEXT, error TEXT, note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_video_renders_user ON video_renders(user_id, created_at);' +
    // Every start, kept even when the video is deleted, so the daily cap can't be dodged.
    'CREATE TABLE IF NOT EXISTS video_render_starts (user_id TEXT NOT NULL, at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_video_render_starts ON video_render_starts(user_id, at);' +
    // Photos and clips the creator swaps in for a line ("YOUR SHOT" cards become their own footage).
    'CREATE TABLE IF NOT EXISTS video_media (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, plan_id TEXT NOT NULL, kind TEXT NOT NULL, file TEXT NOT NULL, seconds REAL, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_video_media_plan ON video_media(user_id, plan_id);');
  // A restart mid-job: pause it so the creator can resume, instead of losing it.
  db.prepare("UPDATE video_renders SET status = 'paused', note = 'The server restarted. Tap Resume to carry on.' WHERE status IN ('running','queued')").run();

  var queue = [], running = null, pauseWanted = {};

  function row(id) { return db.prepare('SELECT * FROM video_renders WHERE id = ?').get(String(id)); }
  function view(r) {
    if (!r) return null;
    var o = {}; try { o = JSON.parse(r.opts || '{}'); } catch (e) {}
    return { id: r.id, planId: r.plan_id, status: r.status, step: r.step, done: r.done, total: r.total, error: r.error, note: r.note, hasVideo: !!r.file,
      voice: o.voice, songId: o.songId || null, shape: o.shape, pictures: !!o.pictures, quality: o.quality || '1080', pacing: o.pacing || 'normal', createdAt: r.created_at, updatedAt: r.updated_at };
  }
  function set(id, fields) {
    var keys = Object.keys(fields);
    var stmt = db.prepare('UPDATE video_renders SET ' + keys.map(function(k) { return k + ' = ?'; }).join(', ') + ', updated_at = ? WHERE id = ?');
    stmt.run.apply(stmt, keys.map(function(k) { return fields[k]; }).concat([now(), id]));
    var r = row(id); if (r) onChange(r.user_id, view(r));
  }
  function own(userId, id) { var r = row(id); if (!r || r.user_id !== String(userId)) throw err(404, 'Not found.'); return r; }
  function jobDir(id) { return path.join(dir, id); }

  function ffmpeg(args, ms) {
    return new Promise(function(resolve, reject) {
      var p; try { p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { return reject(e); }
      var errText = ''; p.stderr.on('data', function(d) { errText = (errText + d).slice(-400); });
      var t = setTimeout(function() { try { p.kill('SIGKILL'); } catch (e) {} }, ms || 120000);
      p.on('error', function(e) { clearTimeout(t); reject(e); });
      p.on('close', function(code) { clearTimeout(t); code === 0 ? resolve() : reject(new Error('ffmpeg ' + code + ': ' + errText.trim())); });
    });
  }
  function seconds(file) {
    return new Promise(function(resolve) {
      var p; try { p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return resolve(0); }
      var out = ''; p.stdout.on('data', function(d) { out += d; });
      p.on('error', function() { resolve(0); }); p.on('close', function() { resolve(parseFloat(out) || 0); });
    });
  }

  function startedToday(userId) {
    return db.prepare('SELECT COUNT(*) AS n FROM video_render_starts WHERE user_id = ? AND at > ?').get(String(userId), now() - 86400000).n;
  }

  function status(userId) {
    var perDay = deps.picturesPerDay ? deps.picturesPerDay(userId) : 0;
    return { voice: !!deps.tts, voices: VOICES, pictures: !!deps.draw && perDay > 0, picturesNote: !deps.draw ? 'AI pictures aren’t switched on for this server yet.' : perDay > 0 ? '' : 'AI pictures come with the Pro and Studio plans.',
      maxPictures: MAX_PICTURES, perDay: VIDEOS_PER_DAY, left: Math.max(0, VIDEOS_PER_DAY - startedToday(userId)) };
  }

  function start(userId, planId, input) {
    var b = input || {};
    plans.own(userId, planId);
    var busy = db.prepare("SELECT id FROM video_renders WHERE user_id = ? AND plan_id = ? AND status IN ('queued','running','paused')").get(String(userId), String(planId));
    if (busy) throw err(409, 'This video is already being made. Resume or stop it first.');
    if (startedToday(userId) >= VIDEOS_PER_DAY) throw err(429, 'You can make ' + VIDEOS_PER_DAY + ' videos a day. Try again tomorrow.');
    var voice = b.voice === 'none' ? 'none' : VOICES.indexOf(b.voice) >= 0 ? b.voice : 'nova';
    if (voice !== 'none' && !deps.tts) throw err(503, 'AI voices aren’t switched on for this server yet. Pick “No voice” to make it with text and music.');
    var st = status(userId);
    var pictures = !!b.pictures && st.pictures;
    var songId = null;
    if (b.songId) {
      var s = deps.remix.ownRemix(userId, String(b.songId));
      if (s.kind !== 'song' || !s.audio_file) throw err(400, 'Pick one of your songs that has audio.');
      songId = s.id;
    }
    var shape = SIZES[b.shape] ? b.shape : 'vertical';
    var quality = QUALITY[String(b.quality)] ? String(b.quality) : '1080';
    var pacing = b.pacing === 'snappy' ? 'snappy' : 'normal';
    var id = crypto.randomUUID();
    db.prepare('INSERT INTO video_renders (id, plan_id, user_id, status, step, opts, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, String(planId), String(userId), 'queued', 'voice', JSON.stringify({ voice: voice, pictures: pictures, songId: songId, shape: shape, quality: quality, pacing: pacing }), now(), now());
    db.prepare('INSERT INTO video_render_starts (user_id, at) VALUES (?, ?)').run(String(userId), now());
    db.prepare('DELETE FROM video_render_starts WHERE at < ?').run(now() - 2 * 86400000);
    queue.push(id); kick();
    return view(row(id));
  }

  function pause(userId, id) {
    var r = own(userId, id);
    if (r.status === 'queued') { queue = queue.filter(function(q) { return q !== id; }); set(id, { status: 'paused', note: null }); }
    else if (r.status === 'running') { pauseWanted[id] = true; set(id, { note: 'Pausing after this step…' }); }
    return view(row(id));
  }
  function resume(userId, id) {
    var r = own(userId, id);
    if (r.status !== 'paused' && r.status !== 'failed') throw err(400, 'Only a paused or failed video can be resumed.');
    set(id, { status: 'queued', error: null, note: null });
    if (queue.indexOf(id) < 0) queue.push(id);
    kick();
    return view(row(id));
  }
  function remove(userId, id) {
    var r = own(userId, id);
    if (r.status === 'running') { pauseWanted[id] = 'stop'; }
    queue = queue.filter(function(q) { return q !== id; });
    db.prepare('DELETE FROM video_renders WHERE id = ?').run(id);
    if (r.status !== 'running') fs.rm(jobDir(id), { recursive: true, force: true }, function() {});
  }
  function list(userId, planId) {
    var stmt = db.prepare('SELECT * FROM video_renders WHERE user_id = ?' + (planId ? ' AND plan_id = ?' : '') + ' ORDER BY created_at DESC LIMIT 20');
    return stmt.all.apply(stmt, [String(userId)].concat(planId ? [String(planId)] : [])).map(view);
  }
  function videoPath(userId, id) {
    var r = own(userId, id);
    if (!r.file) throw err(404, 'No video yet.');
    return path.join(jobDir(id), r.file);
  }

  // ── Swapped-in media ────────────────────────────────────────────────────
  function mediaDir(userId) { return path.join(dir, 'media', hash('u|' + userId)); }
  function mediaView(m) { return { id: m.id, planId: m.plan_id, kind: m.kind, seconds: m.seconds || null, createdAt: m.created_at }; }
  function ownMedia(userId, mid) {
    var m = db.prepare('SELECT * FROM video_media WHERE id = ?').get(String(mid));
    if (!m || m.user_id !== String(userId)) throw err(404, 'Not found.');
    return m;
  }
  // Checks before an upload is read: owner of the plan, type, size, room left.
  function mediaCheck(userId, planId, type, bytes) {
    plans.own(userId, planId);
    var t = MEDIA_TYPES[String(type || '').split(';')[0].trim().toLowerCase()];
    if (!t) throw err(415, 'Use a JPG, PNG or WebP photo, or an MP4, MOV or WebM clip.');
    var max = t[0] === 'image' ? MAX_IMAGE : MAX_CLIP;
    if (bytes && bytes > max) throw err(413, t[0] === 'image' ? 'Photos can be up to 15 MB.' : 'Clips can be up to 48 MB. Trim it first.');
    var n = db.prepare('SELECT COUNT(*) AS n FROM video_media WHERE user_id = ? AND plan_id = ?').get(String(userId), String(planId)).n;
    if (n >= MEDIA_PER_PLAN) throw err(429, 'This video has ' + MEDIA_PER_PLAN + ' photos and clips already. Remove some first.');
    return { kind: t[0], ext: t[1], max: max };
  }
  // tmpFile: the upload, already on disk and within `max`. Checks it really is
  // a picture or clip (magic bytes, then ffprobe) and makes a small preview.
  async function mediaAdd(userId, planId, info, tmpFile) {
    var head = Buffer.alloc(16); var fd = fs.openSync(tmpFile, 'r'); fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
    var ok = info.kind === 'image'
      ? (head[0] === 0xFF && head[1] === 0xD8) || head.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) || (head.slice(0, 4).toString() === 'RIFF' && head.slice(8, 12).toString() === 'WEBP')
      : head.slice(4, 8).toString() === 'ftyp' || head.slice(0, 4).equals(Buffer.from([0x1A, 0x45, 0xDF, 0xA3]));
    if (!ok) { fs.rm(tmpFile, { force: true }, function() {}); throw err(415, 'That file isn’t a photo or clip we can use.'); }
    var id = crypto.randomUUID(), md = mediaDir(userId);
    fs.mkdirSync(md, { recursive: true });
    var file = path.join(md, id + '.' + info.ext);
    fs.renameSync(tmpFile, file);
    var secs = null;
    try {
      if (info.kind === 'video') {
        secs = await seconds(file);
        if (!secs) throw new Error('no duration');
        await ffmpeg(['-ss', String(Math.min(1, secs / 2)), '-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', path.join(md, id + '.thumb.jpg')], 30000);
      } else {
        await ffmpeg(['-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', path.join(md, id + '.thumb.jpg')], 30000);
      }
    } catch (e) {
      fs.rm(file, { force: true }, function() {}); fs.rm(path.join(md, id + '.thumb.jpg'), { force: true }, function() {});
      throw err(415, 'We couldn’t read that ' + (info.kind === 'image' ? 'photo' : 'clip') + '. Try another file.');
    }
    db.prepare('INSERT INTO video_media (id, user_id, plan_id, kind, file, seconds, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, String(userId), String(planId), info.kind, path.basename(file), secs, now());
    return mediaView(ownMedia(userId, id));
  }
  function mediaList(userId, planId) {
    return db.prepare('SELECT * FROM video_media WHERE user_id = ? AND plan_id = ? ORDER BY created_at').all(String(userId), String(planId)).map(mediaView);
  }
  function mediaPath(userId, mid, thumb) {
    var m = ownMedia(userId, mid);
    return { file: path.join(mediaDir(userId), thumb ? m.id + '.thumb.jpg' : m.file), kind: thumb ? 'image' : m.kind, ext: thumb ? 'jpg' : path.extname(m.file).slice(1) };
  }
  function mediaRemove(userId, mid) {
    var m = ownMedia(userId, mid);
    [m.file, m.id + '.thumb.jpg'].forEach(function(f) { fs.rm(path.join(mediaDir(userId), f), { force: true }, function() {}); });
    db.prepare('DELETE FROM video_media WHERE id = ?').run(m.id);
  }
  function purgePlan(userId, planId) {
    db.prepare('SELECT id FROM video_media WHERE user_id = ? AND plan_id = ?').all(String(userId), String(planId)).forEach(function(m) { mediaRemove(userId, m.id); });
    Object.keys(POSTER_SIZES).forEach(function(sh) { fs.rm(path.join(posterDir(userId), hash(planId + '|' + sh) + '.png'), { force: true }, function() {}); });
    fs.rm(slideDir(userId, planId), { recursive: true, force: true }, function() {});
  }
  // The file for a line, only if it's this creator's and from this plan.
  function lineMedia(userId, planId, mid) {
    if (!mid) return null;
    var m = db.prepare('SELECT * FROM video_media WHERE id = ? AND user_id = ? AND plan_id = ?').get(String(mid), String(userId), String(planId));
    if (!m) return null;
    var f = path.join(mediaDir(userId), m.file);
    return fs.existsSync(f) ? { kind: m.kind, file: f } : null;
  }

  function kick() {
    if (running || !queue.length) return;
    var id = queue.shift();
    running = id;
    run(id).catch(function(e) {
      if (row(id)) set(id, { status: 'failed', error: e.status ? e.message : 'Something went wrong while making the video. Tap Resume to try again.' });
      logger.warn('[videoRender] ' + id.slice(0, 8) + ': ' + e.message);
    }).then(function() {
      if (pauseWanted[id] === 'stop') fs.rm(jobDir(id), { recursive: true, force: true }, function() {});
      delete pauseWanted[id]; running = null; kick();
    });
  }

  function stopHere(id) {
    if (!row(id)) return true; // deleted
    if (pauseWanted[id]) { if (pauseWanted[id] !== 'stop') set(id, { status: 'paused', note: null }); return true; }
    return false;
  }

  async function run(id) {
    var r = row(id); if (!r) return;
    var o = JSON.parse(r.opts || '{}');
    var plan = plans.own(r.user_id, r.plan_id);
    var p = JSON.parse(plan.output);
    var lines = p.lines || [];
    var d = jobDir(id); fs.mkdirSync(d, { recursive: true });
    set(id, { status: 'running', error: null, note: null });
    var size = frame(o.shape, o.quality);
    var snappy = o.pacing === 'snappy';

    // 1. Voice: one MP3 per line (kept per line text, so a resume skips done lines).
    var audio = [];
    set(id, { step: 'voice', done: 0, total: lines.length });
    for (var i = 0; i < lines.length; i++) {
      if (stopHere(id)) return;
      var af = path.join(d, 'v-' + hash(o.voice + '|' + lines[i].text) + '.mp3');
      if (o.voice !== 'none' && !fs.existsSync(af)) {
        if (!deps.tts) throw err(503, 'AI voices were switched off. Pick “No voice”, or ask the server owner to switch them back on.');
        fs.writeFileSync(af, await deps.tts(lines[i].text.slice(0, 1000), o.voice));
      }
      if (af && o.voice !== 'none' && snappy) {
        // Snappy pacing: cut the silence before and after each line, so lines run together.
        var tf = af.replace(/\.mp3$/, '-tight.mp3');
        if (!fs.existsSync(tf)) {
          try { await ffmpeg(['-i', af, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse', tf], 60000); }
          catch (e) { tf = af; }
        }
        af = tf;
      }
      audio.push(o.voice === 'none' ? null : af);
      set(id, { done: i + 1 });
    }

    // 2. Pictures for ✨ AI shots, if the plan allows and the server has the service.
    var pics = lines.map(function() { return null; });
    var aiIdx = lines.map(function(l, k) { return l.shot === 'ai' ? k : -1; }).filter(function(k) { return k >= 0; }).slice(0, MAX_PICTURES);
    if (o.pictures && aiIdx.length) {
      set(id, { step: 'pictures', done: 0, total: aiIdx.length });
      for (var j = 0; j < aiIdx.length; j++) {
        if (stopHere(id)) return;
        var k = aiIdx[j], l = lines[k];
        var pf = path.join(d, 'p-' + hash(l.what + '|' + l.text) + '.png');
        if (!fs.existsSync(pf)) {
          if (!deps.draw || !(deps.picturesPerDay && deps.picturesPerDay(r.user_id) > 0)) throw err(402, 'AI pictures come with the Pro and Studio plans.');
          fs.writeFileSync(pf, await deps.draw('Picture for a short video, ' + STYLE + '. Scene: ' + (l.what || l.text).slice(0, 400) + '. People are described by role and look only, never real named people.'));
        }
        pics[k] = pf;
        set(id, { done: j + 1 });
      }
    }

    // 3. Render: one segment per line, then join, then the song underneath.
    set(id, { step: 'render', done: 0, total: lines.length + 1 });
    var segs = [];
    for (var n = 0; n < lines.length; n++) {
      if (stopHere(id)) return;
      var L = lines[n];
      var dur = audio[n] ? Math.max(snappy ? 0.8 : 1.2, (await seconds(audio[n])) + (snappy ? 0.06 : 0.25))
        : snappy ? Math.max(1.6, L.text.split(/\s+/).length / 3.2 + 0.4) : Math.max(2.5, L.text.split(/\s+/).length / 2.6 + 1);
      var seg = path.join(d, 's-' + n + '.mp4');
      var cap = path.join(d, 'c-' + n + '.txt'), tag = path.join(d, 't-' + n + '.txt');
      fs.writeFileSync(cap, plain(wrap(L.text, size[0] > size[1] ? 52 : 26)));
      var mine = lineMedia(r.user_id, r.plan_id, L.media);
      var label = mine ? '' : L.shot === 'film' ? 'YOUR SHOT: ' + L.what : L.shot === 'photo' ? 'YOUR PHOTO: ' + L.what : (!pics[n] && L.shot === 'ai') ? 'PICTURE: ' + L.what : '';
      fs.writeFileSync(tag, plain(wrap(label, size[0] > size[1] ? 60 : 32)));
      // The creator's own photo or clip wins over an AI picture or a card. A clip
      // loops if it's shorter than the line; its own sound is left out (the voice plays).
      var still = mine && mine.kind === 'image' ? mine.file : !mine ? pics[n] : null;
      var inputs = mine && mine.kind === 'video' ? ['-stream_loop', '-1', '-t', dur.toFixed(2), '-i', mine.file]
        : still ? ['-loop', '1', '-t', dur.toFixed(2), '-i', still] : ['-f', 'lavfi', '-t', dur.toFixed(2), '-i', 'color=c=0x15151f:s=' + size[0] + 'x' + size[1] + ':r=30'];
      inputs = inputs.concat(audio[n] ? ['-i', audio[n]] : ['-f', 'lavfi', '-t', dur.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo']);
      var base = (mine || pics[n]) ? 'scale=' + size[0] + ':' + size[1] + ':force_original_aspect_ratio=increase,crop=' + size[0] + ':' + size[1] + ',fps=30,setsar=1' : 'fps=30,setsar=1';
      var font = 'font=DejaVu Sans:fontcolor=white:borderw=3:bordercolor=black@0.7:x=(w-text_w)/2';
      var text = base + ',drawtext=textfile=' + cap + ':' + font + ':fontsize=' + Math.round(size[0] / 17) + ':line_spacing=12:y=h*0.70' +
        (label ? ',drawtext=textfile=' + tag + ':' + font + ':fontsize=' + Math.round(size[0] / 30) + ':fontcolor=0xF3D27A:y=h*0.12' : '');
      var out = ['-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-shortest', '-t', dur.toFixed(2), seg];
      try { await ffmpeg(inputs.concat(['-vf', text]).concat(out)); }
      catch (e) { logger.warn('[videoRender] captions skipped: ' + e.message); await ffmpeg(inputs.concat(['-vf', base]).concat(out)); } // no font: picture and voice only
      segs.push(seg);
      set(id, { done: n + 1 });
    }
    if (stopHere(id)) return;
    var listFile = path.join(d, 'list.txt');
    fs.writeFileSync(listFile, segs.map(function(s) { return "file '" + s.replace(/'/g, "'\\''") + "'"; }).join('\n'));
    var joined = path.join(d, 'joined.mp4');
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', joined], 300000);
    var file = 'video-' + hash(now()) + '.mp4';
    var song = o.songId ? deps.songPath(r.user_id, o.songId) : null;
    if (song && fs.existsSync(song)) {
      await ffmpeg(['-i', joined, '-stream_loop', '-1', '-i', song, '-filter_complex', '[1:a]volume=' + (o.voice === 'none' ? '0.9' : '0.15') + '[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=0[a]',
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', path.join(d, file)], 300000);
    } else {
      await ffmpeg(['-i', joined, '-c', 'copy', '-movflags', '+faststart', path.join(d, file)], 300000);
    }
    segs.concat([joined, listFile]).forEach(function(f) { try { fs.unlinkSync(f); } catch (e) {} });
    fs.readdirSync(d).filter(function(f) { return /^[ct]-\d+\.txt$/.test(f) || (/^video-.*\.mp4$/.test(f) && f !== file); }).forEach(function(f) { try { fs.unlinkSync(path.join(d, f)); } catch (e) {} });
    set(id, { status: 'done', step: 'done', done: lines.length + 1, file: file, note: null });
    logger.info('[videoRender] made ' + id.slice(0, 8) + ' (' + lines.length + ' shots)');
  }

  function purgeUser(userId) {
    db.prepare('SELECT id FROM video_renders WHERE user_id = ?').all(String(userId)).forEach(function(r) { fs.rm(jobDir(r.id), { recursive: true, force: true }, function() {}); });
    db.prepare('DELETE FROM video_renders WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM video_render_starts WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM video_media WHERE user_id = ?').run(String(userId));
    fs.rm(mediaDir(userId), { recursive: true, force: true }, function() {});
    fs.rm(posterDir(userId), { recursive: true, force: true }, function() {});
  }

  // 🖼 Still ad: one picture for feeds and stories from a plan. Hook on top,
  // call to action at the bottom, over the creator's own photo or a frame of
  // their clip (the first line that has one), else a plain dark card. No AI,
  // no daily cap: it's a quick ffmpeg frame, made fresh each time.
  var POSTER_SIZES = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] };
  function posterDir(userId) { return path.join(dir, 'posters', hash('u|' + userId)); }
  async function poster(userId, planId, shape) {
    var r = plans.own(userId, planId);
    var plan = JSON.parse(r.output);
    var size = POSTER_SIZES[shape] || POSTER_SIZES.square;
    var lines = plan.lines || [];
    var hook = plain(plan.hook || (lines[0] || {}).text || plan.title);
    var cta = lines.length > 1 ? plain(lines[lines.length - 1].text) : '';
    var mine = null;
    for (var i = 0; i < lines.length && !mine; i++) if (lines[i].media) mine = lineMedia(userId, planId, lines[i].media);
    var d = posterDir(userId);
    fs.mkdirSync(d, { recursive: true });
    var out = path.join(d, hash(planId + '|' + (shape || 'square')) + '.png');
    var hf = out + '.hook.txt', cf = out + '.cta.txt';
    fs.writeFileSync(hf, plain(wrap(hook, size[1] > size[0] * 1.4 ? 20 : 22)));
    fs.writeFileSync(cf, plain(wrap(cta, 34)));
    var input = mine ? (mine.kind === 'video' ? ['-ss', '1', '-i', mine.file] : ['-i', mine.file]) : ['-f', 'lavfi', '-i', 'color=c=0x15151f:s=' + size[0] + 'x' + size[1]];
    var base = 'scale=' + size[0] + ':' + size[1] + ':force_original_aspect_ratio=increase,crop=' + size[0] + ':' + size[1] + ',setsar=1' +
      (mine ? ',drawbox=x=0:y=0:w=iw:h=ih*0.42:color=black@0.45:t=fill,drawbox=x=0:y=ih*0.78:w=iw:h=ih*0.22:color=black@0.55:t=fill' : '');
    var font = 'font=DejaVu Sans:fontcolor=white:borderw=3:bordercolor=black@0.6:x=(w-text_w)/2';
    var vf = base + ',drawtext=textfile=' + hf + ':' + font + ':fontsize=' + Math.round(size[0] / 13) + ':line_spacing=14:y=h*0.08' +
      (cta ? ',drawtext=textfile=' + cf + ':font=DejaVu Sans:x=(w-text_w)/2:fontsize=' + Math.round(size[0] / 22) + ':fontcolor=0x1a1408:box=1:boxcolor=0xF3D27A:boxborderw=' + Math.round(size[0] / 36) + ':line_spacing=10:y=h*0.84' : '');
    // Nicer when this ffmpeg has them (6.1+): a warm gradient card and centred lines.
    var fancyIn = mine ? input : ['-f', 'lavfi', '-i', 'gradients=s=' + size[0] + 'x' + size[1] + ':c0=0x15151f:c1=0x3b2a12:x0=0:y0=0:x1=' + size[0] + ':y1=' + size[1] + ':d=1'];
    var fancyVf = vf.replace(/:x=\(w-text_w\)\/2/g, ':x=(w-text_w)/2:text_align=C');
    try { await ffmpeg(fancyIn.concat(['-frames:v', '1', '-vf', fancyVf, '-y', out]), 60000); }
    catch (e0) {
      try { await ffmpeg(input.concat(['-frames:v', '1', '-vf', vf, '-y', out]), 60000); }
      catch (e) { throw err(500, 'Couldn’t make the picture. Try again.'); }
    }
    finally { try { fs.unlinkSync(hf); fs.unlinkSync(cf); } catch (e2) {} }
    return out;
  }

  // 🎠 Carousel: a swipeable set of pictures from a plan (cover with the hook,
  // one slide per point, the call to action last), up to 10, for feeds that
  // take several pictures in one post. Each slide uses that line's own photo
  // or clip when it has one. Made on the server with ffmpeg (no AI cost).
  var MAX_SLIDES = 10;
  function slideDir(userId, planId) { return path.join(posterDir(userId), 'c-' + hash(planId)); }
  function slidePlan(plan) {
    var lines = (plan.lines || []).filter(function(l) { return plain(l.text); });
    var hook = plain(plan.hook || (lines[0] || {}).text || plan.title);
    var mid = lines.slice(0, lines.length > 1 ? -1 : lines.length);
    if (mid.length && plain(mid[0].text).toLowerCase() === hook.toLowerCase()) mid = mid.slice(1);
    var cta = lines.length > 1 ? lines[lines.length - 1] : null;
    var list = [{ kind: 'cover', text: hook, media: (lines.filter(function(l) { return l.media; })[0] || {}).media }];
    mid.slice(0, MAX_SLIDES - (cta ? 2 : 1)).forEach(function(l) { list.push({ kind: 'point', text: plain(l.text), media: l.media }); });
    if (cta) list.push({ kind: 'cta', text: plain(cta.text), media: cta.media });
    return list;
  }
  async function carousel(userId, planId, shape) {
    var r = plans.own(userId, planId);
    var plan = JSON.parse(r.output);
    var size = shape === 'portrait' ? POSTER_SIZES.portrait : POSTER_SIZES.square;
    var list = slidePlan(plan);
    var d = slideDir(userId, planId);
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
    var w = size[0], h = size[1];
    for (var i = 0; i < list.length; i++) {
      var sl = list[i], out = path.join(d, (i + 1) + '.png');
      var mine = lineMedia(userId, planId, sl.media);
      var tf = out + '.t.txt', nf = out + '.n.txt';
      fs.writeFileSync(tf, plain(wrap(sl.text, sl.kind === 'cover' ? 18 : sl.kind === 'cta' ? 26 : 24)));
      fs.writeFileSync(nf, sl.kind === 'cover' ? 'Swipe >' : (i + 1) + ' / ' + list.length);
      var input = mine ? (mine.kind === 'video' ? ['-ss', '1', '-i', mine.file] : ['-i', mine.file]) : ['-f', 'lavfi', '-i', 'color=c=0x15151f:s=' + w + 'x' + h];
      var base = 'scale=' + w + ':' + h + ':force_original_aspect_ratio=increase,crop=' + w + ':' + h + ',setsar=1' + (mine ? ',drawbox=x=0:y=0:w=iw:h=ih:color=black@0.5:t=fill' : '');
      var size1 = Math.round(w / (sl.kind === 'cover' ? 12 : 17));
      var main = sl.kind === 'cta'
        ? 'drawtext=textfile=' + tf + ':font=DejaVu Sans:x=(w-text_w)/2:y=(h-text_h)/2:fontsize=' + size1 + ':fontcolor=0x1a1408:box=1:boxcolor=0xF3D27A:boxborderw=' + Math.round(w / 30) + ':line_spacing=12'
        : 'drawtext=textfile=' + tf + ':font=DejaVu Sans:fontcolor=white:borderw=3:bordercolor=black@0.6:x=(w-text_w)/2:y=(h-text_h)/2:fontsize=' + size1 + ':line_spacing=16';
      var num = 'drawtext=textfile=' + nf + ':font=DejaVu Sans:fontcolor=0xF3D27A:fontsize=' + Math.round(w / 28) + (sl.kind === 'cover' ? ':x=(w-text_w)/2:y=h*0.88' : ':x=w-text_w-w*0.05:y=h*0.05');
      var vf = base + ',' + main + ',' + num;
      var fancyIn = mine ? input : ['-f', 'lavfi', '-i', 'gradients=s=' + w + 'x' + h + ':c0=0x15151f:c1=0x3b2a12:x0=0:y0=0:x1=' + w + ':y1=' + h + ':d=1'];
      var fancyVf = vf.replace(/:x=\(w-text_w\)\/2:y=\(h-text_h\)\/2/g, ':x=(w-text_w)/2:y=(h-text_h)/2:text_align=C');
      try { await ffmpeg(fancyIn.concat(['-frames:v', '1', '-vf', fancyVf, '-y', out]), 60000); }
      catch (e0) {
        try { await ffmpeg(input.concat(['-frames:v', '1', '-vf', vf, '-y', out]), 60000); }
        catch (e) { fs.rmSync(d, { recursive: true, force: true }); throw err(500, 'Couldn’t make the slides. Try again.'); }
      }
      finally { try { fs.unlinkSync(tf); fs.unlinkSync(nf); } catch (e2) {} }
    }
    return { count: list.length, shape: shape === 'portrait' ? 'portrait' : 'square', caption: plain(plan.description || '').slice(0, 2000) };
  }
  // A slide already made (owner only).
  function slidePath(userId, planId, n) {
    plans.own(userId, planId);
    var k = Math.round(Number(n));
    if (!(k >= 1 && k <= MAX_SLIDES)) throw err(404, 'Not found');
    var f = path.join(slideDir(userId, planId), k + '.png');
    if (!fs.existsSync(f)) throw err(404, 'Make the slides first');
    return f;
  }

  return { carousel: carousel, slidePath: slidePath, MAX_SLIDES: MAX_SLIDES, poster: poster, POSTER_SIZES: POSTER_SIZES, mediaCheck: mediaCheck, mediaAdd: mediaAdd, mediaList: mediaList, mediaPath: mediaPath, mediaRemove: mediaRemove, purgePlan: purgePlan,
    status: status, start: start, pause: pause, resume: resume, remove: remove, list: list, videoPath: videoPath, purgeUser: purgeUser,
    idle: function() { return new Promise(function(res) { (function w() { if (!running && !queue.length) return res(); setTimeout(w, 50); })(); }); } };
}

module.exports = { frame: frame, MEDIA_TYPES: MEDIA_TYPES, create: create, wrap: wrap, plain: plain, VOICES: VOICES, MAX_PICTURES: MAX_PICTURES, VIDEOS_PER_DAY: VIDEOS_PER_DAY };
