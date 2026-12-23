'use strict';
// AI clip styles: a rendered clip restyled by a video AI (anime, claymation,
// watercolour, ...). Three engines, each switched on by its own key in the
// server's .env:
//   runway  RUNWAYML_API_SECRET  Runway Aleph 2 (best quality, up to 30 s)
//   fal     FAL_KEY              Wan 2.7 Edit on fal.ai (lowest cost, up to 10 s)
//   luma    LUMA_API_KEY         Luma Ray 2 Modify (up to 10 s)
// Platform options (.env): AI_CLIP_DEFAULT_ENGINE, AI_CLIP_DAILY_LIMIT.
// Creator options: a style or their own description, and an engine.
//
// The clip is trimmed to the engine's limit (720p) and offered to the engine
// at a one-hour link with a random token; the link and the trimmed copy are
// removed when the job ends. The result is downloaded to our server (provider
// links expire) and becomes the creator's own clip. Keys never leave the server.

var crypto = require('crypto');
var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var STYLES = [
  { id: 'anime', label: 'Anime', prompt: 'Restyle this video as hand-drawn 2D anime: clean ink outlines, cel shading, vivid colours. Keep the people, poses, motion and camera exactly the same.' },
  { id: 'clay', label: 'Claymation', prompt: 'Restyle this video as stop-motion claymation: everything sculpted from soft modelling clay with fingerprints and matte texture. Keep the people, poses, motion and camera the same.' },
  { id: 'cartoon3d', label: '3D cartoon', prompt: 'Restyle this video as a polished 3D animated family film: soft lighting, rounded stylised characters, rich colour. Keep the people, poses, motion and camera the same.' },
  { id: 'watercolor', label: 'Watercolour', prompt: 'Restyle this video as a loose watercolour painting on textured paper with soft bleeding edges. Keep the composition and motion the same.' },
  { id: 'comicbook', label: 'Comic book', prompt: 'Restyle this video as a printed comic book: bold black ink lines, halftone dots, flat bright colours. Keep the composition and motion the same.' },
  { id: 'cyberpunk', label: 'Cyberpunk', prompt: 'Restyle this video as a neon cyberpunk night scene: glowing magenta and cyan lights, rain-slick reflections. Keep the people, poses and motion the same.' },
  { id: 'oil', label: 'Oil painting', prompt: 'Restyle this video as a classical oil painting with visible brush strokes and warm canvas texture. Keep the composition and motion the same.' },
  { id: 'pixel', label: 'Pixel art', prompt: 'Restyle this video as 16-bit pixel art with a limited colour palette and crisp pixels. Keep the composition and motion the same.' },
];

var ENGINES = {
  runway: { label: 'Runway Aleph 2', env: 'RUNWAYML_API_SECRET', maxSeconds: 30, note: 'Best quality, up to 30 seconds', base: 'https://api.dev.runwayml.com' },
  fal: { label: 'Wan 2.7 (fal.ai)', env: 'FAL_KEY', maxSeconds: 10, note: 'Lowest cost, up to 10 seconds', base: 'https://queue.fal.run' },
  luma: { label: 'Luma Ray 2', env: 'LUMA_API_KEY', maxSeconds: 10, note: 'Up to 10 seconds', base: 'https://api.lumalabs.ai' },
};
var ORDER = ['runway', 'fal', 'luma'];
var JOB_TIMEOUT_MS = 20 * 60 * 1000;
var LINK_TTL_MS = 60 * 60 * 1000;
var MAX_RESULT_BYTES = 300 * 1024 * 1024;
var ID_RE = /^[0-9a-f-]{36}$/;
var TOKEN_RE = /^[0-9a-f]{48}$/;

function err(status, msg) { var e = new Error(msg); e.status = status; return e; }

// ── Engine adapters: submit(key, base, inputUrl, prompt) → providerJob; poll(...) → { state, url, error } ──
async function json(fetchFn, url, opts) {
  var r = await fetchFn(url, opts);
  var text = await r.text();
  var body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!r.ok) {
    var m = (body && (body.error || body.detail || body.message || body.failure)) || ('HTTP ' + r.status);
    throw err(r.status === 401 || r.status === 403 ? 502 : r.status === 429 ? 429 : 502, 'The video engine refused: ' + String(typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 200));
  }
  return body || {};
}

var ADAPTERS = {
  runway: {
    submit: async function(f, key, base, inputUrl, prompt) {
      var b = await json(f, base + '/v1/video_to_video', { method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'X-Runway-Version': '2024-11-06' },
        body: JSON.stringify({ model: 'aleph2', videoUri: inputUrl, promptText: prompt.slice(0, 1000) }) });
      if (!b.id) throw err(502, 'The video engine gave no job id.');
      return String(b.id);
    },
    poll: async function(f, key, base, job) {
      var b = await json(f, base + '/v1/tasks/' + encodeURIComponent(job), { headers: { Authorization: 'Bearer ' + key, 'X-Runway-Version': '2024-11-06' } });
      if (b.status === 'SUCCEEDED') return { state: 'done', url: Array.isArray(b.output) ? b.output[0] : null };
      if (b.status === 'FAILED' || b.status === 'CANCELLED') return { state: 'failed', error: String(b.failure || b.failureCode || 'The engine could not make it.') };
      return { state: 'running', progress: typeof b.progress === 'number' ? b.progress : null };
    },
  },
  fal: {
    submit: async function(f, key, base, inputUrl, prompt) {
      var b = await json(f, base + '/fal-ai/wan/v2.7/edit-video', { method: 'POST',
        headers: { Authorization: 'Key ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt, video_url: inputUrl, resolution: '720p', audio_setting: 'origin' }) });
      if (!b.status_url || !b.response_url) throw err(502, 'The video engine gave no job links.');
      return JSON.stringify({ s: b.status_url, r: b.response_url });
    },
    poll: async function(f, key, base, job) {
      var j = JSON.parse(job);
      var ok = function(u) { return /^https:\/\/([a-z0-9-]+\.)*fal\.(run|ai)\//.test(u) || u.indexOf(base) === 0; };
      if (!ok(j.s) || !ok(j.r)) return { state: 'failed', error: 'Unexpected job link.' };
      var h = { Authorization: 'Key ' + key };
      var s = await json(f, j.s, { headers: h });
      if (s.status !== 'COMPLETED') return { state: 'running' };
      if (s.error) return { state: 'failed', error: String(s.error).slice(0, 200) };
      var out = await json(f, j.r, { headers: h });
      return out.video && out.video.url ? { state: 'done', url: out.video.url } : { state: 'failed', error: 'No video came back.' };
    },
  },
  luma: {
    submit: async function(f, key, base, inputUrl, prompt) {
      var b = await json(f, base + '/dream-machine/v1/generations/video/modify', { method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ generation_type: 'modify_video', model: 'ray-2', mode: 'flex_2', prompt: prompt, media: { url: inputUrl } }) });
      if (!b.id) throw err(502, 'The video engine gave no job id.');
      return String(b.id);
    },
    poll: async function(f, key, base, job) {
      var b = await json(f, base + '/dream-machine/v1/generations/' + encodeURIComponent(job), { headers: { Authorization: 'Bearer ' + key } });
      if (b.state === 'completed') return { state: 'done', url: b.assets && b.assets.video };
      if (b.state === 'failed') return { state: 'failed', error: String(b.failure_reason || 'The engine could not make it.') };
      return { state: 'running' };
    },
  },
};

// FFmpeg: the first N seconds at 720p (30 fps max), H.264 + AAC.
function trim(src, out, seconds, spawn) {
  return new Promise(function(resolve, reject) {
    var c = (spawn || childProcess.spawn)('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-t', String(seconds),
      '-vf', "scale='-2':'min(720,ih)',fps='min(30,source_fps)',format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], { stdio: ['ignore', 'ignore', 'pipe'] });
    var e = '';
    if (c.stderr) c.stderr.on('data', function(d) { e = (e + d).slice(-300); });
    c.on('error', reject);
    c.on('close', function(code) { code === 0 ? resolve(out) : reject(new Error('trim failed: ' + e.trim())); });
  });
}

function create(o) {
  var db = o.db;
  var env = o.env || process.env;
  var fetchFn = o.fetch || fetch;
  var now = o.now || Date.now;
  var clipDir = o.clipDir;
  var srcDir = path.join(clipDir, 'ai-src');
  var publicBase = String(o.publicBase || '').replace(/\/+$/, '');
  var logger = o.logger || { info: function() {}, warn: function() {} };
  var canUse = o.canUse || function() { return true; };   // plan check (billing)
  var trimFn = o.trim || trim;
  // Test/local only: point an engine at a stand-in server.
  var baseOf = function(id) { return (env.NODE_ENV !== 'production' && env['AI_CLIP_' + id.toUpperCase() + '_BASE']) || ENGINES[id].base; };

  db.exec('CREATE TABLE IF NOT EXISTS ai_clip_jobs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, room_id TEXT, clip_id TEXT NOT NULL,' +
    " engine TEXT NOT NULL, style TEXT NOT NULL, prompt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', provider_job TEXT," +
    ' src_token TEXT, src_expires INTEGER, result_clip_id TEXT, error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS ai_clip_jobs_user ON ai_clip_jobs (user_id, created_at)');

  function enabled() { return ORDER.filter(function(id) { return !!String(env[ENGINES[id].env] || '').trim(); }); }
  function defaultEngine() {
    var on = enabled();
    var want = String(env.AI_CLIP_DEFAULT_ENGINE || '').trim();
    return on.indexOf(want) >= 0 ? want : on[0] || null;
  }
  function dailyLimit() { var n = parseInt(env.AI_CLIP_DAILY_LIMIT, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 100) : 3; }
  function usedToday(userId) {
    return db.prepare("SELECT COUNT(*) AS n FROM ai_clip_jobs WHERE user_id = ? AND created_at > ? AND status != 'failed'").get(String(userId), now() - 86400000).n;
  }

  // What the creator can choose from, and what the platform has switched on.
  function options(userId) {
    var on = enabled(), def = defaultEngine();
    return {
      engines: on.map(function(id) { return { id: id, label: ENGINES[id].label, maxSeconds: ENGINES[id].maxSeconds, note: ENGINES[id].note, default: id === def }; }),
      styles: STYLES.map(function(s) { return { id: s.id, label: s.label }; }),
      dailyLimit: dailyLimit(), usedToday: userId ? usedToday(userId) : 0, planOk: userId ? !!canUse(userId) : false,
    };
  }

  function view(j) {
    return { id: j.id, clipId: j.clip_id, engine: j.engine, engineLabel: (ENGINES[j.engine] || {}).label || j.engine, style: j.style,
      styleLabel: (STYLES.filter(function(s) { return s.id === j.style; })[0] || { label: 'Your style' }).label,
      status: j.status, resultClipId: j.result_clip_id || null, error: j.error || null, createdAt: j.created_at };
  }

  function cleanupSource(j) {
    if (j.src_token) { try { fs.unlinkSync(path.join(srcDir, j.src_token + '.mp4')); } catch (e) { /* gone */ } }
    db.prepare('UPDATE ai_clip_jobs SET src_token = NULL WHERE id = ?').run(j.id);
  }
  function fail(j, msg) {
    db.prepare("UPDATE ai_clip_jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(String(msg).slice(0, 300), now(), j.id);
    cleanupSource(j);
  }

  // Start a job. `clip` is { clipId, roomId, file } after the caller's permission check.
  async function start(userId, clip, b) {
    userId = String(userId);
    if (!canUse(userId)) throw err(402, 'AI clip styles come with the Creator plan and up.');
    var on = enabled();
    if (!on.length) throw err(503, 'AI styles aren\u2019t switched on for this site yet.');
    var engine = b.engine ? String(b.engine) : defaultEngine();
    if (on.indexOf(engine) < 0) throw err(400, 'Pick one of the engines offered.');
    var custom = String(b.prompt || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
    var style = custom ? 'custom' : String(b.style || '');
    var preset = STYLES.filter(function(s) { return s.id === style; })[0];
    if (!custom && !preset) throw err(400, 'Pick a style or describe your own.');
    var prompt = custom ? 'Restyle this video: ' + custom + '. Keep the people, poses, motion and camera the same.' : preset.prompt;
    if (usedToday(userId) >= dailyLimit()) throw err(429, 'That\u2019s ' + dailyLimit() + ' AI styles today. Try again tomorrow.');
    if (db.prepare("SELECT 1 FROM ai_clip_jobs WHERE user_id = ? AND status IN ('queued','running')").get(userId)) throw err(429, 'One AI style at a time. Wait for the last one to finish.');

    var id = crypto.randomUUID();
    var token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO ai_clip_jobs (id, user_id, room_id, clip_id, engine, style, prompt, src_token, src_expires, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, userId, clip.roomId || null, clip.clipId, engine, style, prompt, token, now() + LINK_TTL_MS, now(), now());
    var j = db.prepare('SELECT * FROM ai_clip_jobs WHERE id = ?').get(id);
    try {
      fs.mkdirSync(srcDir, { recursive: true });
      await trimFn(clip.file, path.join(srcDir, token + '.mp4'), ENGINES[engine].maxSeconds);
      var job = await ADAPTERS[engine].submit(fetchFn, String(env[ENGINES[engine].env]).trim(), baseOf(engine), publicBase + '/api/clips/ai-src/' + token, prompt);
      db.prepare("UPDATE ai_clip_jobs SET status = 'running', provider_job = ?, updated_at = ? WHERE id = ?").run(job, now(), id);
      logger.info('[ai-clip] started ' + engine + ' ' + style + ' job=' + id.slice(0, 8));
    } catch (e) {
      logger.warn('[ai-clip] start failed (' + engine + '): ' + String(e.message).slice(0, 200));
      fail(j, e.status ? e.message : 'Could not start the AI style. Nothing was used up.');
      throw err(e.status && e.status !== 500 ? e.status : 502, e.status ? e.message : 'Could not start the AI style. Try again.');
    }
    return view(db.prepare('SELECT * FROM ai_clip_jobs WHERE id = ?').get(id));
  }

  function get(userId, id) {
    if (!ID_RE.test(String(id || ''))) return null;
    var j = db.prepare('SELECT * FROM ai_clip_jobs WHERE id = ? AND user_id = ?').get(String(id), String(userId));
    return j ? view(j) : null;
  }
  function forClip(userId, clipId) {
    return db.prepare('SELECT * FROM ai_clip_jobs WHERE user_id = ? AND clip_id = ? ORDER BY created_at DESC LIMIT 20').all(String(userId), String(clipId)).map(view);
  }

  // The trimmed source for the engine to fetch: by token, until the job ends or an hour passes.
  function sourceFile(token) {
    if (!TOKEN_RE.test(String(token || ''))) return null;
    var j = db.prepare("SELECT * FROM ai_clip_jobs WHERE src_token = ? AND status IN ('queued','running')").get(String(token));
    if (!j || j.src_expires < now()) return null;
    var f = path.join(srcDir, token + '.mp4');
    return fs.existsSync(f) ? f : null;
  }

  async function download(url, out) {
    if (!/^https:\/\//.test(String(url || '')) && !(env.NODE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1[:/]/.test(String(url || '')))) throw new Error('bad result link');
    var r = await fetchFn(url);
    if (!r.ok) throw new Error('result HTTP ' + r.status);
    var buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_RESULT_BYTES) throw new Error('result too large');
    if (buf.length < 1000) throw new Error('result too small');
    fs.writeFileSync(out, buf);
  }

  // One pass over running jobs (called every few seconds).
  var ticking = false;
  async function tick() {
    if (ticking) return; ticking = true;
    try {
      var jobs = db.prepare("SELECT * FROM ai_clip_jobs WHERE status = 'running' ORDER BY updated_at LIMIT 10").all();
      for (var i = 0; i < jobs.length; i++) {
        var j = jobs[i];
        if (now() - j.created_at > JOB_TIMEOUT_MS) { fail(j, 'The engine took too long. Nothing was used up.'); continue; }
        var key = String(env[(ENGINES[j.engine] || {}).env] || '').trim();
        if (!key) { fail(j, 'This engine was switched off.'); continue; }
        var r;
        try { r = await ADAPTERS[j.engine].poll(fetchFn, key, baseOf(j.engine), j.provider_job); }
        catch (e) { logger.warn('[ai-clip] poll: ' + String(e.message).slice(0, 160)); db.prepare('UPDATE ai_clip_jobs SET updated_at = ? WHERE id = ?').run(now(), j.id); continue; }
        if (r.state === 'running') { db.prepare('UPDATE ai_clip_jobs SET updated_at = ? WHERE id = ?').run(now(), j.id); continue; }
        if (r.state === 'failed') { fail(j, r.error || 'The engine could not make it.'); continue; }
        var newId = crypto.randomUUID();
        try {
          await download(r.url, path.join(clipDir, newId + '.mp4'));
          if (o.onClip) o.onClip({ clipId: newId, roomId: j.room_id, userId: j.user_id });
          db.prepare("UPDATE ai_clip_jobs SET status = 'done', result_clip_id = ?, updated_at = ? WHERE id = ?").run(newId, now(), j.id);
          cleanupSource(j);
          logger.info('[ai-clip] done job=' + j.id.slice(0, 8) + ' clip=' + newId.slice(0, 8));
        } catch (e) {
          try { fs.unlinkSync(path.join(clipDir, newId + '.mp4')); } catch (e2) { /* none */ }
          fail(j, 'Could not save the styled clip.');
          logger.warn('[ai-clip] save: ' + e.message);
        }
      }
      // Stray sources (server restarted mid-job, or expired links).
      db.prepare("SELECT * FROM ai_clip_jobs WHERE src_token IS NOT NULL AND (status NOT IN ('queued','running') OR src_expires < ?)").all(now()).forEach(cleanupSource);
    } finally { ticking = false; }
  }

  function purgeUser(userId) {
    db.prepare('SELECT * FROM ai_clip_jobs WHERE user_id = ?').all(String(userId)).forEach(cleanupSource);
    db.prepare('DELETE FROM ai_clip_jobs WHERE user_id = ?').run(String(userId));
  }

  return { options: options, start: start, get: get, forClip: forClip, sourceFile: sourceFile, tick: tick, purgeUser: purgeUser, enabled: enabled };
}

module.exports = { create: create, STYLES: STYLES, ENGINES: ENGINES, ADAPTERS: ADAPTERS, trim: trim };
