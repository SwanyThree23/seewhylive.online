'use strict';
/*
 * Notebook voices and videos: turn a notebook's Podcast overview or Panel
 * discussion into audio or a video, with the creator's choice of service.
 *
 * Voices (one voice per speaker):
 *   - elevenlabs  ElevenLabs voices (the creator's own key, a key a co-host or
 *                 crew member lent to their live show, or the server's key)
 *   - openai      the server's built-in voices (when the server has them)
 *   - selfhosted  FREE / OPEN SOURCE: the creator's own voice server, any
 *                 open-source text-to-speech that speaks the common
 *                 "/v1/audio/speech" API (e.g. Kokoro or Piper behind an
 *                 OpenAI-compatible wrapper). Nothing goes to a paid service.
 *   - (browser)   FREE: the device's own voices, in the app only (nothing sent)
 *
 * Videos:
 *   - heygen      HeyGen talking avatars, one avatar per speaker, voiced by
 *                 HeyGen's own voices, or by the ElevenLabs / self-hosted /
 *                 built-in voices above (HeyGen then lip-syncs that audio)
 *   - cards       FREE / OPEN SOURCE: made on this server with ffmpeg: a
 *                 speaker card per line (name, colour, the line as a caption)
 *                 over the chosen voice. No account or key.
 *
 * Keys follow lib/aiKeyLend.js: the key stays sealed in its owner's vault;
 * lent keys are only those lent to a show this creator is hosting live right
 * now, and only when the lender allowed "Notebook voices" / "Avatar videos".
 * Finished files are private to the creator. "Play in the panel" makes a
 * short-lived link for the room's watch party; it's never listed anywhere.
 *
 * create({ db, notebook, remix, aiKeys, vault, liveRoomsOf(userId) -> [roomId],
 *          fetch, dir, publicBase, logger, now, resolveHost(host) -> Promise<[ip]> })
 */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var spawn = require('child_process').spawn;

var MAX_LINES = 60;            // speaker lines voiced per file
var MAX_CHARS = 7000;          // characters voiced per file
var HEYGEN_MAX_SCENES = 30;    // HeyGen scenes per video (each costs credits)
var HEYGEN_MAX_CHARS = 4500;
var JOBS_PER_DAY = 8;          // voice + video jobs per creator per day
var SHARE_HOURS = 6;           // "Play in the panel" link lifetime
var MAX_VIDEO_BYTES = 400 * 1024 * 1024;
var POLL_MS = 20000;
var PRIVATE_RE = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|\d+$|0x)/i;
var OPENAI_VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
var CARD_COLOURS = ['0x7a4bd6', '0x1f8a70', '0xc2552b', '0x2b6cc2'];
var STILL_TYPES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
var STILL_MAX_BYTES = 10 * 1024 * 1024;
var STILLS_PER_USER = 30;

function err(status, msg) { var e = new Error(msg); e.status = status; return e; }
function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
function sha(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

// "Ava: hi" / "Host: welcome" → [{ speaker, text }], only the script's own speakers.
function turnsOf(kind, script) {
  var names = kind === 'panel' ? ['Host', 'Ana', 'Raj', 'Lea'] : ['Ava', 'Ben'];
  var out = [];
  String(script || '').split('\n').forEach(function (l) {
    var m = /^\s*\**\s*([A-Za-z]{2,8})\s*\**\s*:\s*(.+)$/.exec(l);
    if (!m) return;
    var who = names.filter(function (n) { return n.toLowerCase() === m[1].toLowerCase(); })[0];
    var text = m[2].replace(/\*+/g, '').trim();
    if (who && text) out.push({ speaker: who, text: text });
  });
  return out;
}
function capTurns(turns, maxLines, maxChars) {
  var total = 0, out = [];
  for (var i = 0; i < turns.length && out.length < maxLines; i++) {
    var t = turns[i].text.slice(0, 1000);
    if (total + t.length > maxChars) break;
    total += t.length; out.push({ speaker: turns[i].speaker, text: t });
  }
  return out;
}
// A self-hosted voice server: https only, a real public host (checked again by DNS before each use).
function checkVoiceUrl(raw) {
  var u;
  try { u = new URL(String(raw || '').trim()); } catch (e) { throw err(400, 'That voice server address is not a web address.'); }
  if (u.protocol !== 'https:') throw err(400, 'Use an https:// address for your voice server.');
  if (u.username || u.password) throw err(400, 'Leave the user name and password out of the address.');
  var host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host.indexOf(':') !== -1 || PRIVATE_RE.test(host) || /\.(local|internal|lan|home)$/i.test(host)) throw err(400, 'Use your voice server\u2019s public address.');
  return u.origin + u.pathname.replace(/\/+$/, '');
}

function create(deps) {
  var db = deps.db;
  var now = deps.now || function () { return Date.now(); };
  var logger = deps.logger || { info: function () {}, warn: function () {} };
  var doFetch = deps.fetch || (typeof fetch === 'function' ? fetch : null);
  var dir = deps.dir;
  var aiKeys = deps.aiKeys;
  var vault = deps.vault;
  db.exec(
    'CREATE TABLE IF NOT EXISTS notebook_media_jobs (id TEXT PRIMARY KEY, output_id TEXT NOT NULL, user_id TEXT NOT NULL, what TEXT NOT NULL, voice TEXT NOT NULL, video TEXT,' +
    ' cast_json TEXT NOT NULL, status TEXT NOT NULL, step TEXT, error TEXT, ref TEXT, key_src TEXT, file TEXT, share_token TEXT, share_until INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_nbmedia_user ON notebook_media_jobs(user_id, created_at);' +
    'CREATE INDEX IF NOT EXISTS idx_nbmedia_output ON notebook_media_jobs(output_id, created_at);' +
    'CREATE TABLE IF NOT EXISTS notebook_stills (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS notebook_voice_servers (user_id TEXT PRIMARY KEY, url TEXT NOT NULL, model TEXT, voices TEXT, updated_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS notebook_casts (user_id TEXT NOT NULL, grp TEXT NOT NULL, cast_json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, grp));'
  );
  // A restart: voice / cards jobs that were running are lost; HeyGen ones keep polling.
  db.prepare("UPDATE notebook_media_jobs SET status = 'failed', error = 'The server restarted. Try again.' WHERE status = 'running'").run();

  function fetchIt(url, opts, ms) {
    if (!doFetch) return Promise.reject(err(503, 'Not available on this server.'));
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 60000) : null;
    return doFetch(url, Object.assign({ redirect: 'error' }, opts || {}, ctl ? { signal: ctl.signal } : {}))
      .finally(function () { if (t) clearTimeout(t); });
  }

  // ── Keys ──────────────────────────────────────────────────────────────────
  // { key, src } for provider: own → lent to a live show this creator hosts → server.
  function keyFor(userId, provider) {
    var feature = provider === 'heygen' ? 'avatars' : 'notebook';
    var own = aiKeys.own(userId, provider);
    if (own) return { key: own, src: { type: 'own' } };
    var rooms = (deps.liveRoomsOf && deps.liveRoomsOf(String(userId))) || [];
    for (var i = 0; i < rooms.length; i++) {
      var k = aiKeys.keyFor(rooms[i], provider, feature);
      if (k && k.loanId) {
        var l = aiKeys.get(k.loanId);
        return { key: k.key, src: { type: 'loan', loanId: k.loanId, lenderId: l && l.lender_id, lenderName: (l && l.lender_name) || 'a crew member', roomId: rooms[i] } };
      }
    }
    var env = aiKeys.PROVIDERS[provider] && process.env[aiKeys.PROVIDERS[provider].env];
    return env ? { key: env, src: { type: 'server' } } : null;
  }
  function used(k, ok, status, provider) {
    if (k && k.src.type === 'loan') aiKeys.used(k.src.loanId, ok, status, provider === 'heygen' ? 'avatars' : 'notebook');
  }
  function srcLabel(k, label) {
    if (!k) return null;
    return k.src.type === 'own' ? 'your ' + label + ' key' : k.src.type === 'loan' ? k.src.lenderName + '\u2019s ' + label + ' key (lent to your show)' : 'the server\u2019s ' + label + ' key';
  }

  // ── Self-hosted (free, open source) voice server ──────────────────────────
  function voiceServer(userId) {
    var r = db.prepare('SELECT * FROM notebook_voice_servers WHERE user_id = ?').get(String(userId));
    if (!r) return null;
    var voices = []; try { voices = JSON.parse(r.voices || '[]'); } catch (e) { voices = []; }
    return { url: r.url, model: r.model || '', voices: voices, hasKey: !!(vault && safeHas(userId)) };
  }
  function safeHas(userId) { try { return vault.hasKey(String(userId), 'selfhosted:voice'); } catch (e) { return false; } }
  function setVoiceServer(userId, o) {
    o = o || {};
    if (o.remove) {
      db.prepare('DELETE FROM notebook_voice_servers WHERE user_id = ?').run(String(userId));
      try { vault && vault.deleteKey(String(userId), 'selfhosted:voice'); } catch (e) { /* none */ }
      return null;
    }
    var url = checkVoiceUrl(o.url);
    var voices = String(o.voices || '').split(',').map(function (v) { return clean(v, 40).replace(/[^A-Za-z0-9_.-]/g, ''); }).filter(Boolean).slice(0, 12);
    if (!voices.length) voices = ['default'];
    db.prepare('INSERT INTO notebook_voice_servers (user_id, url, model, voices, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET url = excluded.url, model = excluded.model, voices = excluded.voices, updated_at = excluded.updated_at')
      .run(String(userId), url, clean(o.model, 60).replace(/[^A-Za-z0-9_.:\/-]/g, ''), JSON.stringify(voices), now());
    if (vault && o.key) {
      var key = String(o.key).trim();
      if (!/^[\x21-\x7e]{8,300}$/.test(key)) throw err(400, 'That key has spaces or odd characters in it.');
      vault.saveKey(String(userId), 'selfhosted:voice', key);
    }
    return voiceServer(userId);
  }
  async function guardHost(url) {
    if (!deps.resolveHost) return;
    var host = new URL(url).hostname;
    var ips = await deps.resolveHost(host);
    if (!ips.length || ips.some(function (ip) { return PRIVATE_RE.test(ip); })) throw err(400, 'Your voice server\u2019s address points to a private network.');
  }

  // ── Voices ────────────────────────────────────────────────────────────────
  async function speak(engine, userId, text, voice, ctx) {
    if (engine === 'openai') {
      if (!deps.remix.tts) throw err(503, 'The built-in voices are not switched on for this server.');
      return deps.remix.tts(text, OPENAI_VOICES.indexOf(voice) !== -1 ? voice : 'nova');
    }
    if (engine === 'elevenlabs') {
      var k = ctx.eleven || (ctx.eleven = keyFor(userId, 'elevenlabs'));
      if (!k) throw err(400, 'Connect ElevenLabs first (Settings \u2192 AI keys), or ask a co-host to lend theirs to your live show.');
      var r = await fetchIt('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voice) + '?output_format=mp3_44100_128', {
        method: 'POST', headers: { 'xi-api-key': k.key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text: text, model_id: process.env.ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2' }) }, 90000);
      used(k, r.ok, r.status, 'elevenlabs');
      if (!r.ok) throw err(r.status === 401 ? 400 : 502, r.status === 401 ? 'ElevenLabs refused the key.' : 'ElevenLabs could not read a line (' + r.status + ').');
      return Buffer.from(await r.arrayBuffer());
    }
    if (engine === 'selfhosted') {
      var vs = voiceServer(userId);
      if (!vs) throw err(400, 'Add your voice server first.');
      if (!ctx.hostChecked) { await guardHost(vs.url); ctx.hostChecked = true; }
      var headers = { 'Content-Type': 'application/json' };
      var sk = null; try { sk = vault && vault.getDecryptedKey(String(userId), 'selfhosted:voice'); } catch (e) { sk = null; }
      if (sk) headers.Authorization = 'Bearer ' + sk;
      var url = /\/audio\/speech$/.test(vs.url) ? vs.url : vs.url + '/v1/audio/speech';
      var sr = await fetchIt(url, { method: 'POST', headers: headers, body: JSON.stringify({ model: vs.model || 'tts-1', input: text, voice: voice || vs.voices[0], response_format: 'mp3' }) }, 120000);
      if (!sr.ok) throw err(502, 'Your voice server answered ' + sr.status + '.');
      var buf = Buffer.from(await sr.arrayBuffer());
      if (buf.length < 100) throw err(502, 'Your voice server sent back no audio.');
      return buf;
    }
    throw err(400, 'Pick a voice.');
  }
  function engines(userId) {
    var el = keyFor(userId, 'elevenlabs'), hg = keyFor(userId, 'heygen'), vs = voiceServer(userId);
    return {
      voices: [
        { id: 'elevenlabs', label: 'ElevenLabs', ready: !!el, via: srcLabel(el, 'ElevenLabs'), paid: true },
        { id: 'openai', label: 'Built-in voices', ready: !!deps.remix.tts, via: deps.remix.tts ? 'this server' : null, paid: true, voices: OPENAI_VOICES },
        { id: 'selfhosted', label: 'My open-source voice server', ready: !!vs, via: vs ? new URL(vs.url).host : null, free: true, voices: vs ? vs.voices : [] },
        { id: 'browser', label: 'This device\u2019s voices', ready: true, free: true, appOnly: true },
      ],
      videos: [
        { id: 'heygen', label: 'HeyGen avatars', ready: !!hg, via: srcLabel(hg, 'HeyGen'), paid: true },
        { id: 'cards', label: 'Speaker cards (free)', ready: true, free: true },
      ],
      voiceServer: vs,
      canMixVoices: !!deps.publicBase,
    };
  }

  // ElevenLabs voices / HeyGen avatars and voices on the key the creator would use (cached 10 min).
  var cache = new Map();
  async function cached(id, fn) {
    var c = cache.get(id);
    if (c && c.at > now() - 600000) return c.v;
    var v = await fn();
    cache.set(id, { at: now(), v: v });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return v;
  }
  async function catalog(userId, provider) {
    var k = keyFor(userId, provider);
    if (!k) throw err(400, provider === 'heygen' ? 'Connect HeyGen first.' : 'Connect ElevenLabs first.');
    return cached(provider + ':' + sha(k.key).slice(0, 16), async function () {
      if (provider === 'elevenlabs') {
        var r = await fetchIt('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': k.key } }, 20000);
        if (!r.ok) throw err(502, 'ElevenLabs answered ' + r.status + '.');
        var j = await r.json();
        return { voices: (j.voices || []).slice(0, 80).map(function (v) { return { id: String(v.voice_id), name: clean(v.name, 60) }; }) };
      }
      var hdr = { 'X-Api-Key': k.key, Accept: 'application/json' };
      var a = await fetchIt('https://api.heygen.com/v2/avatars', { headers: hdr }, 30000);
      var v = await fetchIt('https://api.heygen.com/v2/voices', { headers: hdr }, 30000);
      if (!a.ok || !v.ok) throw err(502, 'HeyGen answered ' + (a.ok ? v.status : a.status) + '.');
      var aj = await a.json(), vj = await v.json();
      return {
        avatars: (((aj.data || {}).avatars) || []).slice(0, 120).map(function (x) { return { id: String(x.avatar_id), name: clean(x.avatar_name, 60), preview: /^https:\/\//.test(x.preview_image_url || '') ? x.preview_image_url : null }; }),
        voices: (((vj.data || {}).voices) || []).slice(0, 200).map(function (x) { return { id: String(x.voice_id), name: clean(x.name, 60), lang: clean(x.language, 30) }; }),
      };
    });
  }

  // ── Jobs ──────────────────────────────────────────────────────────────────
  function view(j) {
    return { id: j.id, outputId: j.output_id, what: j.what, voice: j.voice, video: j.video, status: j.status, step: j.step || null, error: j.error || null,
      ready: j.status === 'done' && !!j.file, createdAt: j.created_at, updatedAt: j.updated_at,
      sharedUntil: j.share_until && j.share_until > now() ? j.share_until : null };
  }
  function set(id, o) {
    var keys = Object.keys(o);
    var st = db.prepare('UPDATE notebook_media_jobs SET ' + keys.map(function (k) { return k + ' = ?'; }).join(', ') + ', updated_at = ? WHERE id = ?');
    st.run.apply(st, [].concat(keys.map(function (k) { return o[k]; }), [now(), id]));
  }
  function get(id) { return db.prepare('SELECT * FROM notebook_media_jobs WHERE id = ?').get(String(id)); }
  function ownJob(userId, id) { var j = get(id); if (!j || j.user_id !== String(userId)) throw err(404, 'Not found.'); return j; }
  function list(userId, outputId) {
    deps.notebook.ownOutput(userId, outputId);
    return db.prepare('SELECT * FROM notebook_media_jobs WHERE output_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10').all(String(outputId), String(userId)).map(view);
  }
  function jobDir(id) { var d = path.join(dir, 'nbm-' + id); fs.mkdirSync(d, { recursive: true }); return d; }
  function filePath(userId, id) {
    var j = ownJob(userId, id);
    if (j.status !== 'done' || !j.file) throw err(404, 'Not ready yet.');
    return path.join(dir, j.file);
  }

  // cast: { Speaker: { voice, avatar } } → clean copy for these speakers.
  function castOf(speakers, raw, voiceEngine, videoEngine, userId) {
    var out = {};
    speakers.forEach(function (s, i) {
      var c = (raw && raw[s]) || {};
      var voice = clean(c.voice, 80).replace(/[^A-Za-z0-9_.:-]/g, '');
      if (voiceEngine === 'openai' && OPENAI_VOICES.indexOf(voice) === -1) voice = OPENAI_VOICES[[5, 6, 8, 3][i] || 0];
      var avatar = clean(c.avatar, 80).replace(/[^A-Za-z0-9_.:-]/g, '');
      if (!voice && voiceEngine !== 'none') throw err(400, 'Pick a voice for ' + s + '.');
      if (videoEngine === 'heygen' && !avatar) throw err(400, 'Pick an avatar for ' + s + '.');
      var still = videoEngine === 'cards' ? clean(c.still, 40) : '';
      if (still && !ownStill(userId, still)) still = '';
      out[s] = still ? { voice: voice, avatar: avatar, still: still } : { voice: voice, avatar: avatar };
    });
    return out;
  }

  // o: { what: 'audio'|'video', voice: engine ('heygen' = HeyGen's own voices), video: 'heygen'|'cards', cast }
  // Checks the choices against one script; returns what to store for it.
  function plan(userId, out, o) {
    if (out.kind !== 'podcast' && out.kind !== 'panel') throw err(400, 'Only a Podcast overview or a Panel discussion can be voiced.');
    var what = o.what === 'video' ? 'video' : 'audio';
    var video = what === 'video' ? (o.video === 'heygen' ? 'heygen' : 'cards') : null;
    var voice = String(o.voice || '');
    var okVoices = ['elevenlabs', 'openai', 'selfhosted'].concat(video === 'heygen' ? ['heygen'] : []).concat(video === 'cards' ? ['none'] : []);
    if (okVoices.indexOf(voice) === -1) throw err(400, voice === 'browser' ? 'This device\u2019s voices play in the app only. Pick another voice to make a file.' : 'Pick a voice.');
    if (video === 'heygen' && voice !== 'heygen' && !deps.publicBase) throw err(400, 'HeyGen can only use its own voices on this server.');
    var turns = turnsOf(out.kind, out.output);
    if (!turns.length) throw err(400, 'This script has no speaker lines to read.');
    var speakers = turns.map(function (t) { return t.speaker; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    var cast = castOf(speakers, o.cast, voice, video, userId);
    if (video === 'heygen' && !keyFor(userId, 'heygen')) throw err(400, 'Connect HeyGen first (Settings \u2192 AI keys), or ask a co-host to lend theirs to your live show.');
    if (voice === 'elevenlabs' && !keyFor(userId, 'elevenlabs')) throw err(400, 'Connect ElevenLabs first (Settings \u2192 AI keys), or ask a co-host to lend theirs to your live show.');
    if (voice === 'selfhosted' && !voiceServer(userId)) throw err(400, 'Add your voice server first.');
    return { what: what, video: video, voice: voice, cast: cast };
  }
  // How many more jobs this creator may start now (none while one is being made).
  function room(userId) {
    var busy = db.prepare("SELECT COUNT(*) AS n FROM notebook_media_jobs WHERE user_id = ? AND status IN ('queued','running','processing')").get(String(userId)).n;
    if (busy) throw err(409, 'One is already being made. It\u2019ll be ready in a few minutes.');
    var n = db.prepare('SELECT COUNT(*) AS n FROM notebook_media_jobs WHERE user_id = ? AND created_at > ?').get(String(userId), now() - 86400000).n;
    if (n >= JOBS_PER_DAY) throw err(429, 'You can make ' + JOBS_PER_DAY + ' voices or videos a day. Try again tomorrow.');
    return JOBS_PER_DAY - n;
  }
  function enqueue(userId, out, p) {
    var id = crypto.randomUUID();
    db.prepare('INSERT INTO notebook_media_jobs (id, output_id, user_id, what, voice, video, cast_json, status, step, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, out.id, String(userId), p.what, p.voice, p.video, JSON.stringify(p.cast), 'queued', 'Waiting to start', now(), now());
    queue = queue.then(function () { return run(id); }).catch(function () {});
    return view(get(id));
  }
  function start(userId, outputId, o) {
    o = o || {};
    var out = deps.notebook.ownOutput(userId, outputId);
    var p = plan(userId, out, o);
    room(userId);
    return enqueue(userId, out, p);
  }
  // The same audio or video for every Panel discussion (or Podcast overview)
  // in one notebook, oldest first, as many as today's allowance lets.
  // Each script is checked first, so nothing starts if any choice is missing.
  function startAll(userId, notebookId, o) {
    o = o || {};
    var kind = o.kind === 'podcast' ? 'podcast' : 'panel';
    var outs = db.prepare('SELECT * FROM notebook_outputs WHERE notebook_id = ? AND host_user_id = ? AND kind = ? ORDER BY created_at ASC LIMIT 20').all(String(notebookId), String(userId), kind);
    if (!outs.length) throw err(404, kind === 'panel' ? 'This notebook has no panel discussions.' : 'This notebook has no podcast overviews.');
    var plans = outs.map(function (out) { return plan(userId, out, o); });
    var left = room(userId);
    var jobs = [];
    for (var i = 0; i < outs.length && i < left; i++) jobs.push(enqueue(userId, outs[i], plans[i]));
    return { jobs: jobs, total: outs.length, skipped: outs.length - jobs.length };
  }

  // A saved cast: the voice, avatar and picture per speaker, for panels or for
  // podcasts, used again next time (on any device).
  var CAST_NAMES = { panel: ['Host', 'Ana', 'Raj', 'Lea'], podcast: ['Ava', 'Ben'] };
  function castGroup(g) { if (!CAST_NAMES[g]) throw err(400, 'Unknown cast.'); return g; }
  function savedCast(userId, g) {
    var r = db.prepare('SELECT cast_json, updated_at FROM notebook_casts WHERE user_id = ? AND grp = ?').get(String(userId), castGroup(g));
    if (!r) return null;
    var c; try { c = JSON.parse(r.cast_json); } catch (e) { return null; }
    Object.keys(c.cast || {}).forEach(function (s) { if (c.cast[s].still && !ownStill(userId, c.cast[s].still)) delete c.cast[s].still; });
    c.savedAt = r.updated_at;
    return c;
  }
  function saveCast(userId, g, o) {
    castGroup(g); o = o || {};
    var idOf = function (v) { return clean(v, 80).replace(/[^A-Za-z0-9_.:-]/g, ''); };
    var cast = {};
    CAST_NAMES[g].forEach(function (s) {
      var c = (o.cast && o.cast[s]) || null;
      if (!c) return;
      var e = {};
      if (idOf(c.voice)) e.voice = idOf(c.voice);
      if (idOf(c.avatar)) e.avatar = idOf(c.avatar);
      var st = clean(c.still, 40);
      if (st && ownStill(userId, st)) e.still = st;
      if (Object.keys(e).length) cast[s] = e;
    });
    var v = {
      what: o.what === 'video' ? 'video' : 'audio',
      video: o.video === 'heygen' ? 'heygen' : 'cards',
      voice: ['elevenlabs', 'openai', 'selfhosted', 'browser', 'heygen', 'none'].indexOf(String(o.voice)) === -1 ? '' : String(o.voice),
      cast: cast,
    };
    db.prepare('INSERT INTO notebook_casts (user_id, grp, cast_json, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, grp) DO UPDATE SET cast_json = excluded.cast_json, updated_at = excluded.updated_at')
      .run(String(userId), g, JSON.stringify(v), now());
    return savedCast(userId, g);
  }
  function forgetCast(userId, g) { db.prepare('DELETE FROM notebook_casts WHERE user_id = ? AND grp = ?').run(String(userId), castGroup(g)); }
  var queue = Promise.resolve();

  async function run(id) {
    var j = get(id);
    if (!j || j.status !== 'queued') return;
    set(id, { status: 'running', step: 'Starting' });
    try {
      var out = db.prepare('SELECT * FROM notebook_outputs WHERE id = ?').get(j.output_id);
      if (!out) throw err(404, 'The script was deleted.');
      var cast = JSON.parse(j.cast_json);
      var heygen = j.video === 'heygen';
      var turns = capTurns(turnsOf(out.kind, out.output), heygen ? HEYGEN_MAX_SCENES : MAX_LINES, heygen ? HEYGEN_MAX_CHARS : MAX_CHARS);
      var d = jobDir(id);
      var ctx = {};
      var audio = [];
      if (j.voice !== 'heygen' && j.voice !== 'none') {
        for (var i = 0; i < turns.length; i++) {
          set(id, { step: 'Voicing line ' + (i + 1) + ' of ' + turns.length });
          var f = path.join(d, 'l-' + i + '.mp3');
          fs.writeFileSync(f, await speak(j.voice, j.user_id, turns[i].text, cast[turns[i].speaker].voice, ctx));
          audio.push(f);
        }
      }
      if (j.what === 'audio') {
        var file = 'nbm-' + id + '/voice.mp3';
        fs.writeFileSync(path.join(dir, file), Buffer.concat(audio.map(function (a) { return fs.readFileSync(a); })));
        set(id, { status: 'done', step: null, file: file });
      } else if (heygen) {
        await startHeygen(j, turns, cast, audio);
      } else {
        await cards(j, turns, cast, audio, d);
      }
      logger.info('[nbmedia] ' + j.what + ' ' + (j.video || j.voice) + ' ' + id.slice(0, 8) + ': ' + turns.length + ' lines');
    } catch (e) {
      logger.warn('[nbmedia] ' + id.slice(0, 8) + ' failed: ' + e.message);
      set(id, { status: 'failed', step: null, error: e.status ? e.message : 'Something went wrong. Try again.' });
    }
  }

  // ── Free video: speaker cards with ffmpeg ─────────────────────────────────
  function ffmpeg(args, ms) {
    return new Promise(function (resolve, reject) {
      var p; try { p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { return reject(e); }
      var e2 = ''; p.stderr.on('data', function (b) { e2 = (e2 + b).slice(-400); });
      var t = setTimeout(function () { try { p.kill('SIGKILL'); } catch (x) { /* gone */ } }, ms || 120000);
      p.on('error', function (e) { clearTimeout(t); reject(e); });
      p.on('close', function (code) { clearTimeout(t); code === 0 ? resolve() : reject(new Error('ffmpeg ' + code + ': ' + e2.trim())); });
    });
  }
  function wrap(s, n) {
    var words = String(s).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { if ((cur + ' ' + w).trim().length > n) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
    if (cur) lines.push(cur);
    return lines.slice(0, 7).join('\n');
  }
  function probe(file) {
    return new Promise(function (resolve) {
      var p; try { p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]); } catch (e) { return resolve(0); }
      var o = ''; p.stdout.on('data', function (b) { o += b; }); p.on('error', function () { resolve(0); }); p.on('close', function () { resolve(parseFloat(o) || 0); });
    });
  }
  async function cards(j, turns, cast, audio, d) {
    var speakers = Object.keys(cast);
    var segs = [];
    for (var n = 0; n < turns.length; n++) {
      set(j.id, { step: 'Making card ' + (n + 1) + ' of ' + turns.length });
      var T = turns[n];
      var dur = audio[n] ? (await probe(audio[n])) + 0.3 : Math.max(2.5, T.text.split(/\s+/).length / 2.6 + 1);
      dur = Math.max(1.2, dur);
      var cap = path.join(d, 'c-' + n + '.txt'), who = path.join(d, 'w-' + n + '.txt');
      fs.writeFileSync(cap, wrap(T.text, 44).replace(/%/g, '%%'));
      fs.writeFileSync(who, T.speaker);
      var colour = CARD_COLOURS[speakers.indexOf(T.speaker) % CARD_COLOURS.length];
      var seg = path.join(d, 's-' + n + '.mp4');
      var inputs = ['-f', 'lavfi', '-t', dur.toFixed(2), '-i', 'color=c=0x15151f:s=1280x720:r=30'].concat(audio[n] ? ['-i', audio[n]] : ['-f', 'lavfi', '-t', dur.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo']);
      var font = 'font=DejaVu Sans:fontcolor=white';
      var vf = 'drawbox=x=80:y=90:w=240:h=240:color=' + colour + ':t=fill,drawtext=textfile=' + who + ':' + font + ':fontsize=54:x=80+(240-text_w)/2:y=90+(240-text_h)/2,' +
        'drawtext=textfile=' + who + ':' + font + ':fontsize=40:x=360:y=130,drawtext=textfile=' + cap + ':' + font + ':fontsize=36:line_spacing=14:x=80:y=380';
      var outArgs = ['-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-shortest', '-t', dur.toFixed(2), seg];
      var stillId = cast[T.speaker] && cast[T.speaker].still;
      var stillFile = stillId && ownStill(j.user_id, stillId) ? stillPath(j.user_id, stillId) : null;
      if (stillFile) {
        // Their picture in the square, with the name beside it (no initial on top).
        var sIn = inputs.concat(['-loop', '1', '-t', dur.toFixed(2), '-i', stillFile]);
        var sOut = ['-map', '[v]'].concat(outArgs.slice(2));
        var words = 'drawtext=textfile=' + who + ':' + font + ':fontsize=40:x=360:y=130,drawtext=textfile=' + cap + ':' + font + ':fontsize=36:line_spacing=14:x=80:y=380';
        try { await ffmpeg(sIn.concat(['-filter_complex', '[2:v]scale=240:240,format=yuv420p[p];[0:v][p]overlay=80:90,' + words + '[v]']).concat(sOut)); }
        catch (e) { logger.warn('[nbmedia] captions skipped: ' + e.message); await ffmpeg(sIn.concat(['-filter_complex', '[2:v]scale=240:240,format=yuv420p[p];[0:v][p]overlay=80:90[v]']).concat(sOut)); }
      } else {
        try { await ffmpeg(inputs.concat(['-vf', vf]).concat(outArgs)); }
        catch (e) { logger.warn('[nbmedia] captions skipped: ' + e.message); await ffmpeg(inputs.concat(['-vf', 'drawbox=x=80:y=90:w=240:h=240:color=' + colour + ':t=fill']).concat(outArgs)); }
      }
      segs.push(seg);
    }
    set(j.id, { step: 'Joining' });
    var listFile = path.join(d, 'list.txt');
    fs.writeFileSync(listFile, segs.map(function (s) { return "file '" + s.replace(/'/g, "'\\''") + "'"; }).join('\n'));
    var file = 'nbm-' + j.id + '/video.mp4';
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', path.join(dir, file)], 300000);
    set(j.id, { status: 'done', step: null, file: file });
  }

  // ── HeyGen avatars ────────────────────────────────────────────────────────
  // Our own voices reach HeyGen as short-lived links to each line's audio.
  var lineLinks = new Map(); // token -> { file, until }
  function lineLink(file) {
    var t = crypto.randomBytes(24).toString('hex');
    lineLinks.set(t, { file: file, until: now() + 3 * 3600000 });
    return deps.publicBase.replace(/\/+$/, '') + '/api/nbmedia/line/' + t + '.mp3';
  }
  function lineFile(token) {
    var l = lineLinks.get(String(token));
    if (!l || l.until < now()) { lineLinks.delete(String(token)); return null; }
    return l.file;
  }
  async function startHeygen(j, turns, cast, audio) {
    var k = keyFor(j.user_id, 'heygen');
    if (!k) throw err(400, 'Connect HeyGen first.');
    set(j.id, { step: 'Sending to HeyGen', key_src: JSON.stringify(k.src) });
    var inputs = turns.map(function (t, i) {
      var c = cast[t.speaker];
      return { character: { type: 'avatar', avatar_id: c.avatar, avatar_style: 'normal' },
        voice: audio[i] ? { type: 'audio', audio_url: lineLink(audio[i]) } : { type: 'text', input_text: t.text, voice_id: c.voice },
        background: { type: 'color', value: '#15151f' } };
    });
    var r = await fetchIt('https://api.heygen.com/v2/video/generate', { method: 'POST', headers: { 'X-Api-Key': k.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_inputs: inputs, dimension: { width: 1280, height: 720 }, title: 'Notebook ' + j.output_id.slice(0, 8) }) }, 60000);
    used(k, r.ok, r.status, 'heygen');
    var body = null; try { body = await r.json(); } catch (e) { body = null; }
    var vid = body && body.data && body.data.video_id;
    if (!r.ok || !vid) throw err(r.status === 401 ? 400 : 502, r.status === 401 ? 'HeyGen refused the key.' : 'HeyGen could not start the video' + (body && body.error && body.error.message ? ': ' + clean(body.error.message, 160) : '.'));
    set(j.id, { status: 'processing', step: 'HeyGen is making the video (a few minutes)', ref: String(vid) });
  }
  function pollKey(j) {
    var src = {}; try { src = JSON.parse(j.key_src || '{}'); } catch (e) { src = {}; }
    if (src.type === 'own') return aiKeys.own(j.user_id, 'heygen');
    if (src.type === 'server') return process.env.HEYGEN_API_KEY || null;
    // A lent key, only to ask whether the video it already paid for is ready.
    if (src.type === 'loan' && src.lenderId) { try { return vault.getDecryptedKey(String(src.lenderId), 'aikey:heygen'); } catch (e) { return null; } }
    return null;
  }
  async function pollOne(j) {
    var key = pollKey(j);
    if (!key) return set(j.id, { status: 'failed', step: null, error: 'The HeyGen key was removed before the video was ready.' });
    var r = await fetchIt('https://api.heygen.com/v1/video_status.get?video_id=' + encodeURIComponent(j.ref), { headers: { 'X-Api-Key': key, Accept: 'application/json' } }, 30000);
    if (!r.ok) { if (j.created_at < now() - 3 * 3600000) set(j.id, { status: 'failed', step: null, error: 'HeyGen did not finish in 3 hours.' }); return; }
    var d = ((await r.json()) || {}).data || {};
    if (d.status === 'failed') return set(j.id, { status: 'failed', step: null, error: 'HeyGen could not make it' + (d.error && d.error.message ? ': ' + clean(d.error.message, 160) : '.') });
    if (d.status !== 'completed' || !/^https:\/\//.test(d.video_url || '')) return;
    set(j.id, { step: 'Saving the video' });
    var v = await fetchIt(d.video_url, {}, 600000);
    if (!v.ok) throw new Error('download ' + v.status);
    var len = Number(v.headers && v.headers.get && v.headers.get('content-length')) || 0;
    if (len > MAX_VIDEO_BYTES) throw new Error('too big');
    var buf = Buffer.from(await v.arrayBuffer());
    if (buf.length > MAX_VIDEO_BYTES) throw new Error('too big');
    jobDir(j.id);
    var file = 'nbm-' + j.id + '/video.mp4';
    fs.writeFileSync(path.join(dir, file), buf);
    set(j.id, { status: 'done', step: null, file: file });
    logger.info('[nbmedia] heygen video saved ' + j.id.slice(0, 8));
  }
  var polling = false;
  async function poll() {
    if (polling) return;
    polling = true;
    try {
      var list = db.prepare("SELECT * FROM notebook_media_jobs WHERE status = 'processing' AND ref IS NOT NULL").all();
      for (var i = 0; i < list.length; i++) {
        try { await pollOne(list[i]); } catch (e) { logger.warn('[nbmedia] poll ' + list[i].id.slice(0, 8) + ': ' + e.message); }
      }
    } finally { polling = false; }
  }
  var timer = deps.noTimer ? null : setInterval(function () { poll().catch(function () {}); }, POLL_MS);
  if (timer && timer.unref) timer.unref();

  // ── Play in the panel ─────────────────────────────────────────────────────
  // A finished video gets an unguessable link for SHARE_HOURS, for the room's watch party.
  function share(userId, id) {
    var j = ownJob(userId, id);
    if (j.status !== 'done' || !j.file) throw err(400, 'Only a finished file can be played in the room.');
    var tok = j.share_token && j.share_until > now() ? j.share_token : crypto.randomBytes(24).toString('hex');
    set(j.id, { share_token: tok, share_until: now() + SHARE_HOURS * 3600000 });
    var ext = j.what === 'video' ? '.mp4' : '.mp3';
    return { url: (deps.publicBase || '').replace(/\/+$/, '') + '/api/nbmedia/play/' + tok + ext, until: now() + SHARE_HOURS * 3600000, audio: j.what !== 'video' };
  }
  // A live share link's file. ext ('.mp4' / '.mp3', optional) must match: a video link plays video, an audio link audio.
  function shared(token, ext) {
    if (!/^[0-9a-f]{48}$/.test(String(token))) return null;
    var j = db.prepare('SELECT * FROM notebook_media_jobs WHERE share_token = ?').get(String(token));
    if (!j || !(j.share_until > now()) || !j.file) return null;
    if (ext && ext !== (j.what === 'video' ? '.mp4' : '.mp3')) return null;
    return path.join(dir, j.file);
  }
  function unshare(userId, id) { var j = ownJob(userId, id); set(j.id, { share_token: null, share_until: null }); }
  // Finished videos and audio, newest first (for the room's "Play a notebook video or audio" list).
  function videos(userId) {
    return db.prepare("SELECT j.*, o.kind AS okind, n.title AS ntitle FROM notebook_media_jobs j JOIN notebook_outputs o ON o.id = j.output_id JOIN show_notebooks n ON n.id = o.notebook_id " +
      "WHERE j.user_id = ? AND j.status = 'done' AND j.file IS NOT NULL ORDER BY j.created_at DESC LIMIT 30").all(String(userId)).map(function (r) {
      return Object.assign(view(r), { title: r.ntitle + ' \u00b7 ' + (r.okind === 'panel' ? 'Panel discussion' : 'Podcast overview') });
    });
  }

  // ── Still pictures for speaker cards (the creator's own photos) ──────────
  function stillsDir(userId) { return path.join(dir, 'nbm-stills', crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 24)); }
  function stillPath(userId, id) { return path.join(stillsDir(userId), id + '.jpg'); }
  function ownStill(userId, id) {
    if (!/^[0-9a-f-]{36}$/.test(String(id || ''))) return false;
    return !!db.prepare('SELECT 1 FROM notebook_stills WHERE id = ? AND user_id = ?').get(String(id), String(userId));
  }
  function stills(userId) {
    return db.prepare('SELECT id, created_at FROM notebook_stills WHERE user_id = ? ORDER BY created_at DESC').all(String(userId))
      .map(function (r) { return { id: r.id, createdAt: r.created_at }; });
  }
  function stillCheck(userId, type, bytes) {
    if (!STILL_TYPES[String(type || '').split(';')[0].trim().toLowerCase()]) throw err(415, 'Use a JPG, PNG or WebP picture.');
    if (bytes && bytes > STILL_MAX_BYTES) throw err(413, 'Pictures can be up to 10 MB.');
    var n = db.prepare('SELECT COUNT(*) AS n FROM notebook_stills WHERE user_id = ?').get(String(userId)).n;
    if (n >= STILLS_PER_USER) throw err(429, 'You have ' + STILLS_PER_USER + ' pictures already. Remove some first.');
    return { max: STILL_MAX_BYTES };
  }
  // tmpFile: the upload, on disk and within the limit. Checks it really is a
  // picture, then saves a square 480×480 JPG (centre crop; no photo details kept).
  async function stillAdd(userId, tmpFile) {
    var head = Buffer.alloc(12); var fd = fs.openSync(tmpFile, 'r'); fs.readSync(fd, head, 0, 12, 0); fs.closeSync(fd);
    var isPic = (head[0] === 0xff && head[1] === 0xd8) || head.slice(0, 4).toString('hex') === '89504e47' ||
      (head.slice(0, 4).toString() === 'RIFF' && head.slice(8, 12).toString() === 'WEBP');
    if (!isPic) throw err(415, 'That file isn\u2019t a JPG, PNG or WebP picture.');
    var id = crypto.randomUUID();
    fs.mkdirSync(stillsDir(userId), { recursive: true });
    var out = stillPath(userId, id);
    try { await ffmpeg(['-i', tmpFile, '-frames:v', '1', '-map_metadata', '-1', '-vf', 'scale=480:480:force_original_aspect_ratio=increase,crop=480:480', '-q:v', '3', out], 30000); }
    catch (e) { try { fs.rmSync(out, { force: true }); } catch (x) { /* none */ } throw err(415, 'That picture couldn\u2019t be read. Try another.'); }
    finally { try { fs.rmSync(tmpFile, { force: true }); } catch (x) { /* gone */ } }
    db.prepare('INSERT INTO notebook_stills (id, user_id, created_at) VALUES (?,?,?)').run(id, String(userId), now());
    return { id: id, createdAt: now() };
  }
  function stillFile(userId, id) { if (!ownStill(userId, id)) throw err(404, 'Picture not found.'); return stillPath(userId, id); }
  function stillRemove(userId, id) {
    if (!ownStill(userId, id)) throw err(404, 'Picture not found.');
    try { fs.rmSync(stillPath(userId, id), { force: true }); } catch (e) { /* gone */ }
    db.prepare('DELETE FROM notebook_stills WHERE id = ?').run(String(id));
  }

  // A short sample from the creator's own voice server, to check it works.
  async function testVoiceServer(userId, voice) {
    var vs = voiceServer(userId);
    if (!vs) throw err(400, 'Add your voice server first.');
    var v = clean(voice, 40).replace(/[^A-Za-z0-9_.-]/g, '');
    if (vs.voices.indexOf(v) === -1) v = vs.voices[0];
    try { return await speak('selfhosted', userId, 'Hi! This is ' + v + ', reading from your own voice server.', v, {}); }
    catch (e) {
      if (e.status) throw e;
      throw err(502, e.name === 'AbortError' ? 'Your voice server took too long to answer. Is the computer on?' : 'Couldn\u2019t reach your voice server. Check the address, and that the computer and tunnel are running.');
    }
  }

  function remove(userId, id) {
    var j = ownJob(userId, id);
    if (j.status === 'running') throw err(409, 'Wait until it finishes.');
    try { fs.rmSync(path.join(dir, 'nbm-' + j.id), { recursive: true, force: true }); } catch (e) { /* gone */ }
    db.prepare('DELETE FROM notebook_media_jobs WHERE id = ?').run(j.id);
  }
  function purgeUser(userId) {
    db.prepare('SELECT id FROM notebook_media_jobs WHERE user_id = ?').all(String(userId)).forEach(function (r) {
      try { fs.rmSync(path.join(dir, 'nbm-' + r.id), { recursive: true, force: true }); } catch (e) { /* gone */ }
    });
    db.prepare('DELETE FROM notebook_media_jobs WHERE user_id = ?').run(String(userId));
    try { fs.rmSync(stillsDir(userId), { recursive: true, force: true }); } catch (e) { /* gone */ }
    db.prepare('DELETE FROM notebook_stills WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM notebook_voice_servers WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM notebook_casts WHERE user_id = ?').run(String(userId));
    try { vault && vault.deleteKey(String(userId), 'selfhosted:voice'); } catch (e) { /* none */ }
  }

  return { engines: engines, catalog: catalog, start: start, startAll: startAll, savedCast: savedCast, saveCast: saveCast, forgetCast: forgetCast, list: list, get: function (u, id) { return view(ownJob(u, id)); }, filePath: filePath, remove: remove,
    voiceServer: voiceServer, setVoiceServer: setVoiceServer, share: share, shared: shared, unshare: unshare, videos: videos, lineFile: lineFile,
    poll: poll, purgeUser: purgeUser, stills: stills, stillCheck: stillCheck, stillAdd: stillAdd, stillFile: stillFile, stillRemove: stillRemove, testVoiceServer: testVoiceServer, idle: function () { return queue; }, stop: function () { if (timer) clearInterval(timer); } };
}

module.exports = { create: create, turnsOf: turnsOf, capTurns: capTurns, checkVoiceUrl: checkVoiceUrl, OPENAI_VOICES: OPENAI_VOICES };
