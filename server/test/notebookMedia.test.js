'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const Database = require('better-sqlite3');
const lib = require('../lib/showRemix');
const mediaLib = require('../lib/notebookMedia');

const HOST = 'aaaaaaaa-0000-4000-8000-000000000001';
const COHOST = 'cccccccc-0000-4000-8000-000000000003';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const T0 = 1700000000000;
const speech = (n) => Array.from({ length: n }, (_, i) => ({ ts: T0 + i * 15000, text: 'we talked about beats and the drop number ' + i }));
const PANEL = 'Host: Welcome to the panel.\nAna: I loved the drop.\n**Raj:** I was not convinced.\nHost: Why not?\nRaj: Too fast.\nNarrator: ignored line';
const HAS_FFMPEG = (() => { try { execSync('ffmpeg -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } })();

function setup(o) {
  o = o || {};
  process.env.OPENROUTER_API_KEY = 'test';
  delete process.env.HEYGEN_API_KEY; delete process.env.ELEVENLABS_API_KEY;
  const db = new Database(':memory:');
  let t = T0 + 3600000;
  const prompts = [];
  const llm = { messages: { create: async (m) => { prompts.push(m.messages[m.messages.length - 1].content); return { content: [{ text: o.script || PANEL }] }; } } };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nbm-'));
  const remix = lib.create({ db, llm, dataDir, now: () => t, tts: async (text, voice) => Buffer.from('OA:' + voice + ':' + text + '|') });
  const nb = require('../lib/showNotebook').create({ db, remix });
  const show = remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  // keys: owner -> { provider: key }; loans lent to the host's live room
  const own = Object.assign({}, o.own || {});
  const loans = o.loans || [];
  const usedLog = [];
  const aiKeys = {
    PROVIDERS: { elevenlabs: { env: 'ELEVENLABS_API_KEY' }, heygen: { env: 'HEYGEN_API_KEY' } },
    own: (u, p) => (own[u] || {})[p] || null,
    keyFor: (room, p, f) => { const l = loans.find((x) => x.room === room && x.provider === p && (!x.allow || x.allow.includes(f))); return l ? { key: l.key, loanId: l.id } : null; },
    get: (id) => { const l = loans.find((x) => x.id === id); return l ? { lender_id: l.lender, lender_name: l.name } : null; },
    used: (id, ok, status, f) => usedLog.push([id, ok, f]),
  };
  const vaultStore = {};
  const vault = {
    saveKey: (u, k, v) => { vaultStore[u + '|' + k] = v; }, getDecryptedKey: (u, k) => vaultStore[u + '|' + k] || null,
    hasKey: (u, k) => !!vaultStore[u + '|' + k], deleteKey: (u, k) => { delete vaultStore[u + '|' + k]; },
  };
  Object.keys(o.vault || {}).forEach((k) => { vaultStore[k] = o.vault[k]; });
  const calls = [];
  const heygen = { status: 'processing' };
  const fetch = async (url, opt) => {
    opt = opt || {};
    calls.push({ url, method: opt.method || 'GET', headers: opt.headers || {}, body: opt.body ? JSON.parse(opt.body) : null, redirect: opt.redirect });
    const ok = (buf, json) => ({ ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => buf, json: async () => json });
    if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) { const b = JSON.parse(opt.body); return ok(Buffer.from('EL:' + url.split('/').pop().split('?')[0] + ':' + b.text + '|')); }
    if (url === 'https://api.elevenlabs.io/v1/voices') return ok(null, { voices: [{ voice_id: 'v1', name: 'Rachel' }] });
    if (url === 'https://api.heygen.com/v2/video/generate') return ok(null, { error: null, data: { video_id: 'hg123' } });
    if (url.startsWith('https://api.heygen.com/v1/video_status.get')) return ok(null, { data: heygen.status === 'completed' ? { status: 'completed', video_url: 'https://files.heygen.example/v.mp4' } : { status: heygen.status } });
    if (url === 'https://files.heygen.example/v.mp4') return ok(Buffer.from('MP4DATA'));
    if (url.startsWith('https://voice.example.org/')) return ok(Buffer.from('SH:' + JSON.parse(opt.body).voice + ':' + JSON.parse(opt.body).input + '|'.repeat(120)));
    throw new Error('unexpected fetch ' + url);
  };
  const live = o.live || {};
  const media = mediaLib.create({ db, notebook: nb, remix, aiKeys, vault, fetch, dir: dataDir, logger: { info() {}, warn() {} }, now: () => t, noTimer: true,
    publicBase: o.publicBase === undefined ? 'https://api.test' : o.publicBase, liveRoomsOf: (u) => live[u] || [],
    resolveHost: async (h) => (o.dns && o.dns[h]) || ['93.184.216.34'] });
  async function panel(n) {
    const book = nb.create(HOST, { title: 'Season one' });
    nb.addShow(HOST, book.id, show);
    return nb.make(HOST, book.id, 'panel', { panelists: n || 2 });
  }
  return { db, remix, nb, media, calls, heygen, usedLog, vaultStore, prompts, panel, dataDir, tick: (ms) => { t += ms; } };
}
const CAST = { Host: { voice: 'v1', avatar: 'av1' }, Ana: { voice: 'v2', avatar: 'av2' }, Raj: { voice: 'v3', avatar: 'av3' } };

test('panel discussion: a moderator and 2 or 3 panelists; speaker lines are parsed, others ignored', async () => {
  const s = setup();
  const out = await s.panel(3);
  assert.strictEqual(out.kind, 'panel');
  assert.strictEqual(out.label, 'Panel discussion · 3 panelists');
  assert.match(s.prompts[0], /Panelists Ana, Raj, Lea each have a clear, different angle/);
  assert.deepStrictEqual(mediaLib.turnsOf('panel', PANEL).map((t) => t.speaker), ['Host', 'Ana', 'Raj', 'Host', 'Raj']);
  assert.deepStrictEqual(mediaLib.turnsOf('podcast', 'Ava: hi\nBen: hey\nHost: no').map((t) => t.speaker), ['Ava', 'Ben']);
  assert.strictEqual(mediaLib.capTurns([{ speaker: 'A', text: 'x'.repeat(900) }, { speaker: 'B', text: 'y'.repeat(900) }], 10, 1000).length, 1);
});

test('ElevenLabs voices with the creator\'s own key: one voice per speaker, one MP3, owner only', async () => {
  const s = setup({ own: { [HOST]: { elevenlabs: 'el-own' } } });
  const out = await s.panel();
  assert.strictEqual(s.media.engines(HOST).voices.find((v) => v.id === 'elevenlabs').via, 'your ElevenLabs key');
  const j = s.media.start(HOST, out.id, { what: 'audio', voice: 'elevenlabs', cast: CAST });
  assert.strictEqual(j.status, 'queued');
  await s.media.idle();
  const done = s.media.get(HOST, j.id);
  assert.strictEqual(done.status, 'done', done.error);
  const tts = s.calls.filter((c) => c.url.includes('text-to-speech'));
  assert.strictEqual(tts.length, 5);
  assert.strictEqual(tts[0].headers['xi-api-key'], 'el-own');
  assert.strictEqual(tts[0].redirect, 'error');
  const file = fs.readFileSync(s.media.filePath(HOST, j.id), 'utf8');
  assert.match(file, /^EL:v1:Welcome to the panel\.\|EL:v2:I loved the drop\.\|EL:v3:I was not convinced\./);
  assert.throws(() => s.media.get(OTHER, j.id), /Not found/);
  assert.throws(() => s.media.start(OTHER, out.id, { what: 'audio', voice: 'elevenlabs', cast: CAST }), /Not found/);
  assert.throws(() => s.media.start(HOST, out.id, { what: 'audio', voice: 'browser', cast: CAST }), /play in the app only/);
  assert.throws(() => s.media.start(HOST, out.id, { what: 'audio', voice: 'elevenlabs', cast: { Host: { voice: 'v1' } } }), /Pick a voice for Ana/);
});

test('a co-host lends ElevenLabs and HeyGen to the host\'s live panel: the host\'s notebook uses them; counted on the loan', async () => {
  const loans = [
    { id: 'L1', room: 'room1', provider: 'elevenlabs', key: 'el-lent', lender: COHOST, name: 'Cora', allow: ['voices', 'notebook'] },
    { id: 'L2', room: 'room1', provider: 'heygen', key: 'hg-lent', lender: COHOST, name: 'Cora', allow: ['avatars'] },
  ];
  const s = setup({ loans, live: { [HOST]: ['room1'] }, vault: { [COHOST + '|aikey:heygen']: 'hg-lent' } });
  const out = await s.panel();
  const e = s.media.engines(HOST);
  assert.strictEqual(e.voices.find((v) => v.id === 'elevenlabs').via, 'Cora’s ElevenLabs key (lent to your show)');
  assert.strictEqual(e.videos.find((v) => v.id === 'heygen').via, 'Cora’s HeyGen key (lent to your show)');
  // not live any more: the loan isn't used
  assert.strictEqual(setup({ loans, live: {} }).media.engines(HOST).voices.find((v) => v.id === 'elevenlabs').ready, false);
  // a loan that only allowed live AI voices isn't used for notebooks
  assert.strictEqual(setup({ loans: [Object.assign({}, loans[0], { allow: ['voices'] })], live: { [HOST]: ['room1'] } }).media.engines(HOST).voices.find((v) => v.id === 'elevenlabs').ready, false);
  // HeyGen avatars voiced by the lent ElevenLabs key
  const j = s.media.start(HOST, out.id, { what: 'video', video: 'heygen', voice: 'elevenlabs', cast: CAST });
  await s.media.idle();
  assert.strictEqual(s.media.get(HOST, j.id).status, 'processing');
  const gen = s.calls.find((c) => c.url.endsWith('/v2/video/generate'));
  assert.strictEqual(gen.headers['X-Api-Key'], 'hg-lent');
  assert.strictEqual(gen.body.video_inputs.length, 5);
  assert.strictEqual(gen.body.video_inputs[1].character.avatar_id, 'av2');
  const v0 = gen.body.video_inputs[0].voice;
  assert.strictEqual(v0.type, 'audio');
  const tok = v0.audio_url.match(/^https:\/\/api\.test\/api\/nbmedia\/line\/([0-9a-f]{48})\.mp3$/)[1];
  assert.match(fs.readFileSync(s.media.lineFile(tok), 'utf8'), /^EL:v1:Welcome/);
  assert.strictEqual(s.media.lineFile('0'.repeat(48)), null);
  assert.deepStrictEqual(s.usedLog.map((u) => u[0] + ':' + u[2]).filter((v, i, a) => a.indexOf(v) === i), ['L1:notebook', 'L2:avatars']);
  // HeyGen finishes: the video is saved privately
  await s.media.poll();
  assert.strictEqual(s.media.get(HOST, j.id).status, 'processing');
  s.heygen.status = 'completed';
  await s.media.poll();
  const done = s.media.get(HOST, j.id);
  assert.strictEqual(done.status, 'done', done.error);
  assert.strictEqual(fs.readFileSync(s.media.filePath(HOST, j.id), 'utf8'), 'MP4DATA');
  // Play in the panel: a short-lived link for the watch party
  const sh = s.media.share(HOST, j.id);
  const ptok = sh.url.match(/\/api\/nbmedia\/play\/([0-9a-f]{48})\.mp4$/)[1];
  assert.ok(s.media.shared(ptok));
  assert.strictEqual(s.media.videos(HOST).length, 1);
  assert.match(s.media.videos(HOST)[0].title, /^Season one · Panel discussion$/);
  assert.throws(() => s.media.share(OTHER, j.id), /Not found/);
  s.tick(7 * 3600000);
  assert.strictEqual(s.media.shared(ptok), null, 'links expire');
  s.media.share(HOST, j.id); s.media.unshare(HOST, j.id);
  assert.strictEqual(s.db.prepare('SELECT share_token FROM notebook_media_jobs').get().share_token, null);
});

test('HeyGen with its own voices; no public address means no mixing; keys required', async () => {
  const s = setup({ own: { [HOST]: { heygen: 'hg-own' } }, publicBase: '' });
  const out = await s.panel();
  assert.throws(() => s.media.start(HOST, out.id, { what: 'video', video: 'heygen', voice: 'elevenlabs', cast: CAST }), /only use its own voices/);
  const j = s.media.start(HOST, out.id, { what: 'video', video: 'heygen', voice: 'heygen', cast: CAST });
  await s.media.idle();
  const gen = s.calls.find((c) => c.url.endsWith('/v2/video/generate'));
  assert.deepStrictEqual(gen.body.video_inputs[0].voice, { type: 'text', input_text: 'Welcome to the panel.', voice_id: 'v1' });
  assert.throws(() => s.media.start(HOST, out.id, { what: 'video', video: 'heygen', voice: 'heygen', cast: CAST }), /already being made/);
  assert.strictEqual(s.media.get(HOST, j.id).status, 'processing');
  const s2 = setup();
  const out2 = await s2.panel();
  assert.throws(() => s2.media.start(HOST, out2.id, { what: 'video', video: 'heygen', voice: 'heygen', cast: CAST }), /Connect HeyGen first/);
  assert.throws(() => s2.media.start(HOST, out2.id, { what: 'audio', voice: 'elevenlabs', cast: CAST }), /Connect ElevenLabs first/);
});

test('free option: the creator\'s own open-source voice server (https, public only, optional key)', async () => {
  assert.throws(() => mediaLib.checkVoiceUrl('http://voice.example.org'), /https/);
  assert.throws(() => mediaLib.checkVoiceUrl('https://127.0.0.1:8880'), /public address/);
  assert.throws(() => mediaLib.checkVoiceUrl('https://kokoro.local'), /public address/);
  assert.throws(() => mediaLib.checkVoiceUrl('https://u:p@voice.example.org'), /user name/);
  assert.strictEqual(mediaLib.checkVoiceUrl('https://voice.example.org/tts/'), 'https://voice.example.org/tts');
  const s = setup();
  const out = await s.panel();
  assert.throws(() => s.media.start(HOST, out.id, { what: 'audio', voice: 'selfhosted', cast: CAST }), /Add your voice server first/);
  const vs = s.media.setVoiceServer(HOST, { url: 'https://voice.example.org', model: 'kokoro', voices: 'af_bella, am_adam ,bad voice!', key: 'my-secret-key' });
  assert.deepStrictEqual(vs.voices, ['af_bella', 'am_adam', 'badvoice']);
  assert.strictEqual(vs.hasKey, true);
  assert.ok(!JSON.stringify(s.media.engines(HOST)).includes('my-secret-key'));
  assert.strictEqual(s.media.engines(HOST).voices.find((v) => v.id === 'selfhosted').free, true);
  const j = s.media.start(HOST, out.id, { what: 'audio', voice: 'selfhosted', cast: { Host: { voice: 'af_bella' }, Ana: { voice: 'am_adam' }, Raj: { voice: 'af_bella' } } });
  await s.media.idle();
  assert.strictEqual(s.media.get(HOST, j.id).status, 'done');
  const c = s.calls.find((x) => x.url.startsWith('https://voice.example.org'));
  assert.strictEqual(c.url, 'https://voice.example.org/v1/audio/speech');
  assert.strictEqual(c.headers.Authorization, 'Bearer my-secret-key');
  assert.deepStrictEqual([c.body.model, c.body.voice, c.body.input], ['kokoro', 'af_bella', 'Welcome to the panel.']);
  // a name that resolves to a private address is refused at use time
  const p = setup({ dns: { 'voice.example.org': ['10.0.0.5'] } });
  const out3 = await p.panel();
  p.media.setVoiceServer(HOST, { url: 'https://voice.example.org', voices: 'a' });
  const j3 = p.media.start(HOST, out3.id, { what: 'audio', voice: 'selfhosted', cast: { Host: { voice: 'a' }, Ana: { voice: 'a' }, Raj: { voice: 'a' } } });
  await p.media.idle();
  assert.match(p.media.get(HOST, j3.id).error, /private network/);
  s.media.setVoiceServer(HOST, { remove: true });
  assert.strictEqual(s.media.voiceServer(HOST), null);
  assert.strictEqual(s.vaultStore[HOST + '|selfhosted:voice'], undefined);
});

test('free option: speaker-card video made here with ffmpeg (built-in voices, or no voice)', { skip: !HAS_FFMPEG && 'no ffmpeg' }, async () => {
  const s = setup();
  const out = await s.panel();
  const j = s.media.start(HOST, out.id, { what: 'video', video: 'cards', voice: 'none', cast: {} });
  await s.media.idle();
  const done = s.media.get(HOST, j.id);
  assert.strictEqual(done.status, 'done', done.error);
  const f = s.media.filePath(HOST, j.id);
  assert.match(f, /video\.mp4$/);
  assert.ok(fs.statSync(f).size > 1000);
  assert.strictEqual(s.calls.length, 0, 'nothing sent anywhere');
});

test('daily cap, delete, account deletion; routes mounted; keys listed for lending', async () => {
  const s = setup({ own: { [HOST]: { elevenlabs: 'k' } } });
  const out = await s.panel();
  for (let i = 0; i < 8; i++) { s.media.start(HOST, out.id, { what: 'audio', voice: 'openai', cast: {} }); await s.media.idle(); }
  assert.throws(() => s.media.start(HOST, out.id, { what: 'audio', voice: 'openai', cast: {} }), /8 voices or videos a day/);
  const first = s.media.list(HOST, out.id)[0];
  s.media.remove(HOST, first.id);
  assert.strictEqual(s.media.list(HOST, out.id).length, 7);
  s.media.setVoiceServer(HOST, { url: 'https://voice.example.org', voices: 'a', key: 'abcdefgh123' });
  s.media.purgeUser(HOST);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM notebook_media_jobs').get().n, 0);
  assert.strictEqual(s.media.voiceServer(HOST), null);
  const lend = require('../lib/aiKeyLend');
  assert.ok(lend.PROVIDERS.heygen && lend.FEATURES.heygen[0].id === 'avatars');
  assert.ok(lend.FEATURES.elevenlabs.some((f) => f.id === 'notebook'));
  assert.ok(require('../lib/serverKeys').check('HEYGEN_API_KEY', 'key' + 'x'.repeat(24)).value);
  const r = fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8');
  const all = r.indexOf("router.get('/:id'");
  ["router.get('/media/engines'", "router.post('/notebook-outputs/:oid/media', planGate, aiLimit", "router.get('/media/:jid/file'", "router.post('/media/:jid/share'"].forEach((x) => { const i = r.indexOf(x); assert.ok(i > 0 && i < all, x); });
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /notebookMedia\.purgeUser\(uid\)/);
  assert.match(idx, /app\.get\('\/api\/nbmedia\/play\/:t\.mp4'/);
});

test('voice server test: a short sample from the creator\'s own server; clear errors', async () => {
  const s = setup();
  await assert.rejects(s.media.testVoiceServer(HOST), /Add your voice server first/);
  s.media.setVoiceServer(HOST, { url: 'https://voice.example.org', model: 'kokoro', voices: 'af_bella, am_adam' });
  const buf = await s.media.testVoiceServer(HOST, 'am_adam');
  assert.match(buf.toString(), /^SH:am_adam:Hi! This is am_adam/);
  await s.media.testVoiceServer(HOST, 'not-a-listed-voice');
  assert.strictEqual(s.calls[s.calls.length - 1].body.voice, 'af_bella', 'unknown names fall back to the first voice');
  const p = setup({ dns: { 'voice.example.org': ['192.168.1.9'] } });
  p.media.setVoiceServer(HOST, { url: 'https://voice.example.org', voices: 'a' });
  await assert.rejects(p.media.testVoiceServer(HOST), /private network/);
});

test('still pictures: own JPG/PNG/WebP only, squared, used on that speaker\'s cards; private per creator', { skip: !HAS_FFMPEG && 'no ffmpeg' }, async () => {
  const s = setup();
  assert.throws(() => s.media.stillCheck(HOST, 'image/gif', 10), /JPG, PNG or WebP/);
  assert.throws(() => s.media.stillCheck(HOST, 'image/png', 11 * 1024 * 1024), /10 MB/);
  const bad = path.join(s.dataDir, 'bad.png'); fs.writeFileSync(bad, 'not a picture at all');
  await assert.rejects(s.media.stillAdd(HOST, bad), /isn.t a JPG/);
  const src = path.join(s.dataDir, 'src.png');
  execSync('ffmpeg -hide_banner -loglevel error -y -f lavfi -i color=c=red:s=640x360 -frames:v 1 ' + src);
  const st = await s.media.stillAdd(HOST, src);
  s.media.setVoiceServer(HOST, { url: 'https://voice.example.org', voices: 'a' });
  s.media.setVoiceServer(HOST, { remove: true });
  assert.strictEqual(s.media.stills(HOST).length, 1, 'removing the voice server keeps the pictures');
  assert.ok(!fs.existsSync(src), 'the upload is removed');
  const f = s.media.stillFile(HOST, st.id);
  const dims = execSync('ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 ' + f).toString().trim();
  assert.strictEqual(dims, '480,480');
  assert.deepStrictEqual(s.media.stills(HOST).map((x) => x.id), [st.id]);
  assert.throws(() => s.media.stillFile(OTHER, st.id), /not found/);
  assert.throws(() => s.media.stillRemove(OTHER, st.id), /not found/);
  // used on Ana's cards; someone else's picture id is dropped
  const out = await s.panel();
  const j = s.media.start(HOST, out.id, { what: 'video', video: 'cards', voice: 'none', cast: { Ana: { still: st.id }, Raj: { still: '11111111-1111-4111-8111-111111111111' } } });
  const row = s.db.prepare('SELECT cast_json FROM notebook_media_jobs WHERE id = ?').get(j.id);
  const cast = JSON.parse(row.cast_json);
  assert.strictEqual(cast.Ana.still, st.id); assert.strictEqual(cast.Raj.still, undefined);
  await s.media.idle();
  const done = s.media.get(HOST, j.id);
  assert.strictEqual(done.status, 'done', done.error);
  // Ana's card (line 2) shows red in the picture square; the Host's (line 1) doesn't
  const frame = (n) => execSync('ffmpeg -hide_banner -loglevel error -i ' + path.join(s.dataDir, 'nbm-' + j.id, 's-' + n + '.mp4') + ' -frames:v 1 -vf crop=10:10:195:205 -f rawvideo -pix_fmt rgb24 -').subarray(0, 3);
  const ana = frame(1), host = frame(0);
  assert.ok(ana[0] > 200 && ana[1] < 60, 'Ana\'s square is her picture: ' + [...ana]);
  assert.ok(!(host[0] > 200 && host[1] < 60), 'the Host keeps the coloured square');
  s.media.purgeUser(HOST);
  assert.deepStrictEqual(s.media.stills(HOST), []);
  assert.ok(!fs.existsSync(f));
});

test('all panels in one notebook: same cast for each, checked first, within the daily allowance; owner only', async () => {
  const s = setup({ own: { [HOST]: { elevenlabs: 'el-own' } } });
  const book = s.nb.create(HOST, { title: 'Season two' });
  const show2 = s.remix.saveShow({ roomId: 'r2', hostUserId: HOST, title: 'Night two', startedAt: T0, lines: speech(6) });
  s.nb.addShow(HOST, book.id, show2);
  const p1 = await s.nb.make(HOST, book.id, 'panel', { panelists: 2 });
  const p2 = await s.nb.make(HOST, book.id, 'panel', { panelists: 2 });
  await s.nb.make(HOST, book.id, 'podcast', {});
  // a missing voice stops all of them, nothing queued
  assert.throws(() => s.media.startAll(HOST, book.id, { kind: 'panel', what: 'audio', voice: 'elevenlabs', cast: { Host: { voice: 'v1' } } }), /Pick a voice for Ana/);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM notebook_media_jobs').get().n, 0);
  assert.throws(() => s.media.startAll(OTHER, book.id, { kind: 'panel', what: 'audio', voice: 'elevenlabs', cast: CAST }), /no panel discussions/);
  const r = s.media.startAll(HOST, book.id, { kind: 'panel', what: 'audio', voice: 'elevenlabs', cast: CAST });
  assert.strictEqual(r.total, 2); assert.strictEqual(r.skipped, 0);
  assert.deepStrictEqual(r.jobs.map((j) => j.outputId).sort(), [p1.id, p2.id].sort());
  assert.throws(() => s.media.start(HOST, p1.id, { what: 'audio', voice: 'elevenlabs', cast: CAST }), /already being made/);
  await s.media.idle();
  r.jobs.forEach((j) => assert.strictEqual(s.media.get(HOST, j.id).status, 'done'));
  // daily allowance: 8 a day, 2 used; with 7 used only 1 more starts
  const ins = s.db.prepare("INSERT INTO notebook_media_jobs (id, output_id, user_id, what, voice, cast_json, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)");
  for (let i = 0; i < 5; i++) ins.run('x' + i, p1.id, HOST, 'audio', 'openai', '{}', 'done', T0 + 3600000, T0 + 3600000);
  const r2 = s.media.startAll(HOST, book.id, { kind: 'panel', what: 'audio', voice: 'elevenlabs', cast: CAST });
  assert.strictEqual(r2.jobs.length, 1); assert.strictEqual(r2.skipped, 1);
  await s.media.idle();
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8').includes("'/notebooks/:nb/media-all'"));
});

test('saved cast: per creator, panels and podcasts apart, only known speakers and own pictures, forgotten on delete', async () => {
  const s = setup();
  assert.strictEqual(s.media.savedCast(HOST, 'panel'), null);
  const c = s.media.saveCast(HOST, 'panel', { what: 'video', video: 'heygen', voice: 'heygen', cast: {
    Host: { voice: 'hv1', avatar: 'av1' }, Ana: { voice: 'hv2', avatar: 'av 2!<x>' }, Mallory: { voice: 'z' }, Raj: { still: 'not-mine' } } });
  assert.deepStrictEqual(c.cast, { Host: { voice: 'hv1', avatar: 'av1' }, Ana: { voice: 'hv2', avatar: 'av2x' } });
  assert.strictEqual(c.what, 'video'); assert.strictEqual(c.video, 'heygen'); assert.strictEqual(c.voice, 'heygen');
  assert.ok(c.savedAt);
  assert.strictEqual(s.media.savedCast(OTHER, 'panel'), null);
  assert.strictEqual(s.media.savedCast(HOST, 'podcast'), null);
  s.media.saveCast(HOST, 'podcast', { what: 'audio', voice: 'bogus', cast: { Ava: { voice: 'a' }, Host: { voice: 'h' } } });
  const pc = s.media.savedCast(HOST, 'podcast');
  assert.strictEqual(pc.voice, ''); assert.deepStrictEqual(pc.cast, { Ava: { voice: 'a' } });
  assert.throws(() => s.media.saveCast(HOST, 'nope', {}), /Unknown cast/);
  s.media.setVoiceServer(HOST, { remove: true });
  assert.ok(s.media.savedCast(HOST, 'panel'), 'removing a voice server keeps the saved cast');
  s.media.forgetCast(HOST, 'podcast');
  assert.strictEqual(s.media.savedCast(HOST, 'podcast'), null);
  s.media.purgeUser(HOST);
  assert.strictEqual(s.media.savedCast(HOST, 'panel'), null);
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8');
  ["router.get('/media/cast/:grp'", "router.put('/media/cast/:grp'", "router.delete('/media/cast/:grp'"].forEach((r) => assert.ok(src.includes(r), r));
});

test('phone sheet: avatar picture grid with search, save cast, all panels switch', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'NotebookMediaSheet.jsx'), 'utf8');
  ['nbm-avatar-pick', 'nbm-avatar-search', 'nbm-avatar-option', 'nbm-cast-save', 'nbm-all-toggle', "'/media-all'"].forEach((t) => assert.ok(src.includes(t), t));
  assert.ok(!src.includes('nbm-cast-avatar'), 'the plain avatar list is gone');
  const m = /export function matchAvatars[\s\S]*?\n}\n/.exec(src)[0].replace('export ', '');
  const matchAvatars = new Function(m + '; return matchAvatars;')();
  const list = [{ id: '1', name: 'Anna in blazer' }, { id: '2', name: 'Tyler casual' }];
  assert.deepStrictEqual(matchAvatars(list, 'BLAZ').map((a) => a.id), ['1']);
  assert.strictEqual(matchAvatars(list, '  ').length, 2);
});

test('play audio in the room: a finished audio gets an .mp3 link; links only open as their own type; listed with videos', async () => {
  const s = setup({ own: { [HOST]: { elevenlabs: 'el-own' } } });
  const out = await s.panel();
  const j = s.media.start(HOST, out.id, { what: 'audio', voice: 'elevenlabs', cast: CAST });
  await s.media.idle();
  const sh = s.media.share(HOST, j.id);
  assert.strictEqual(sh.audio, true);
  const tok = sh.url.match(/\/api\/nbmedia\/play\/([0-9a-f]{48})\.mp3$/)[1];
  assert.ok(s.media.shared(tok, '.mp3'));
  assert.strictEqual(s.media.shared(tok, '.mp4'), null, 'an audio link is not a video');
  const list = s.media.videos(HOST);
  assert.strictEqual(list.length, 1); assert.strictEqual(list[0].what, 'audio');
  assert.throws(() => s.media.share(OTHER, j.id), /Not found/);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.ok(idx.includes("app.get('/api/nbmedia/play/:t.mp3'"));
  assert.ok(idx.includes("notebookMedia.shared(tok[1], tok[2])"));
  const pv = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'PanelVideo.jsx'), 'utf8');
  assert.ok(pv.includes('data-testid="panel-audio"'));
});
