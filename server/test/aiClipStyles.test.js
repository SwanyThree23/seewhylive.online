'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const ai = require('../lib/aiClipStyles');

const VIDEO = Buffer.alloc(5000, 7);
// A stand-in for each engine's real API (field names from their docs).
function fakeEngines(calls, opts) {
  opts = opts || {};
  let polls = 0;
  return async function(url, o) {
    o = o || {};
    calls.push({ url, method: o.method || 'GET', headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : null });
    const res = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), arrayBuffer: async () => VIDEO });
    if (opts.refuse) return res(401, { error: 'bad key' });
    if (url === 'https://api.dev.runwayml.com/v1/video_to_video') return res(200, { id: '6f2c1b9e-0000-4000-8000-000000000001', estimatedCost: { credits: 10 } });
    if (url.startsWith('https://api.dev.runwayml.com/v1/tasks/')) return res(200, ++polls < 2 ? { status: 'RUNNING', progress: 0.4 } : opts.fail ? { status: 'FAILED', failure: 'Content moderation' } : { status: 'SUCCEEDED', output: ['https://dnznrvs05pmza.cloudfront.net/out.mp4'] });
    if (url === 'https://queue.fal.run/fal-ai/wan/v2.7/edit-video') return res(200, { request_id: 'r1', status_url: 'https://queue.fal.run/fal-ai/wan/requests/r1/status', response_url: 'https://queue.fal.run/fal-ai/wan/requests/r1' });
    if (url.endsWith('/requests/r1/status')) return res(200, { status: 'COMPLETED' });
    if (url.endsWith('/requests/r1')) return res(200, { video: { url: 'https://v3b.fal.media/files/b/x/out.mp4' }, seed: 1 });
    if (url === 'https://api.lumalabs.ai/dream-machine/v1/generations/video/modify') return res(201, { id: 'g1', state: 'queued' });
    if (url === 'https://api.lumalabs.ai/dream-machine/v1/generations/g1') return res(200, { state: 'completed', assets: { video: 'https://storage.cdn-luma.com/out.mp4' } });
    if (/\/out\.mp4$/.test(url)) return res(200, {});
    return res(404, { error: 'unknown ' + url });
  };
}
function setup(env, fetchOpts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiclip-'));
  const src = path.join(dir, 'clip.mp4'); fs.writeFileSync(src, VIDEO);
  const calls = [], clips = [];
  let t = 1e12;
  const s = ai.create({ db: new Database(':memory:'), clipDir: dir, publicBase: 'https://seewhylive.online', env: Object.assign({ NODE_ENV: 'production' }, env),
    fetch: fakeEngines(calls, fetchOpts), now: () => t, trim: async (i, o) => { fs.copyFileSync(i, o); return o; }, onClip: (c) => clips.push(c) });
  return { s, dir, calls, clips, clip: { clipId: '11111111-2222-4333-8444-555555555555', roomId: 'r', file: src }, adv: (ms) => { t += ms; } };
}

test('options: only engines with a key are offered; the platform default and limit apply', () => {
  assert.deepStrictEqual(setup({}).s.options('u').engines, []);
  const o = setup({ FAL_KEY: 'k', LUMA_API_KEY: 'k', AI_CLIP_DEFAULT_ENGINE: 'luma', AI_CLIP_DAILY_LIMIT: '5' }).s.options('u');
  assert.deepStrictEqual(o.engines.map((e) => [e.id, e.default]), [['fal', false], ['luma', true]]);
  assert.strictEqual(o.dailyLimit, 5);
  assert.ok(o.styles.length >= 8 && o.styles.every((x) => x.id && x.label && !x.prompt), 'prompts stay on the server');
  assert.strictEqual(setup({ RUNWAYML_API_SECRET: 'k', AI_CLIP_DEFAULT_ENGINE: 'nope' }).s.options('u').engines[0].default, true);
});

test('runway: Aleph 2 request, polling, result saved as a new clip, source link removed', async () => {
  const { s, dir, calls, clips, clip } = setup({ RUNWAYML_API_SECRET: 'rk' });
  const j = await s.start('u1', clip, { style: 'anime' });
  assert.strictEqual(j.status, 'running');
  const sub = calls[0];
  assert.strictEqual(sub.headers.Authorization, 'Bearer rk');
  assert.strictEqual(sub.headers['X-Runway-Version'], '2024-11-06');
  assert.strictEqual(sub.body.model, 'aleph2');
  assert.match(sub.body.videoUri, /^https:\/\/seewhylive\.online\/api\/clips\/ai-src\/[0-9a-f]{48}$/);
  assert.match(sub.body.promptText, /anime/);
  const token = sub.body.videoUri.split('/').pop();
  assert.ok(s.sourceFile(token), 'the engine can fetch the source while it runs');
  await s.tick();
  assert.strictEqual(s.get('u1', j.id).status, 'running');
  await s.tick();
  const done = s.get('u1', j.id);
  assert.strictEqual(done.status, 'done');
  assert.ok(fs.existsSync(path.join(dir, done.resultClipId + '.mp4')));
  assert.deepStrictEqual(clips, [{ clipId: done.resultClipId, roomId: 'r', userId: 'u1' }]);
  assert.strictEqual(s.sourceFile(token), null, 'source link ends with the job');
  assert.strictEqual(fs.readdirSync(path.join(dir, 'ai-src')).length, 0);
  assert.strictEqual(s.get('someone-else', j.id), null);
});

test('fal and luma: their request shapes and results', async () => {
  let x = setup({ FAL_KEY: 'fk' });
  let j = await x.s.start('u', x.clip, { engine: 'fal', prompt: 'a pastel storybook' });
  assert.strictEqual(x.calls[0].headers.Authorization, 'Key fk');
  assert.deepStrictEqual([x.calls[0].body.resolution, x.calls[0].body.audio_setting], ['720p', 'origin']);
  assert.match(x.calls[0].body.prompt, /pastel storybook/);
  assert.strictEqual(j.style, 'custom');
  await x.s.tick();
  assert.strictEqual(x.s.get('u', j.id).status, 'done');
  x = setup({ LUMA_API_KEY: 'lk' });
  j = await x.s.start('u', x.clip, { style: 'clay' });
  assert.deepStrictEqual([x.calls[0].body.model, x.calls[0].body.generation_type, x.calls[0].body.mode], ['ray-2', 'modify_video', 'flex_2']);
  await x.s.tick();
  assert.strictEqual(x.s.get('u', j.id).status, 'done');
});

test('limits: plan, engine choice, style, one at a time, daily cap; failures use nothing', async () => {
  const x = setup({ RUNWAYML_API_SECRET: 'k', AI_CLIP_DAILY_LIMIT: '2' }, { fail: true });
  await assert.rejects(x.s.start('u', x.clip, { style: 'nope' }), /Pick a style/);
  await assert.rejects(x.s.start('u', x.clip, { style: 'anime', engine: 'luma' }), /Pick one of the engines/);
  await assert.rejects(setup({}).s.start('u', x.clip, { style: 'anime' }), (e) => e.status === 503);
  const np = ai.create({ db: new Database(':memory:'), clipDir: x.dir, env: { FAL_KEY: 'k' }, canUse: () => false });
  await assert.rejects(np.start('u', x.clip, { style: 'anime' }), (e) => e.status === 402);
  const a = await x.s.start('u', x.clip, { style: 'anime' });
  await assert.rejects(x.s.start('u', x.clip, { style: 'clay' }), /One AI style at a time/);
  await x.s.tick(); await x.s.tick();
  const f = x.s.get('u', a.id);
  assert.deepStrictEqual([f.status, f.error], ['failed', 'Content moderation']);
  await x.s.start('u', x.clip, { style: 'oil' }); x.adv(21 * 60 * 1000); await x.s.tick();
  await x.s.start('u', x.clip, { style: 'pixel' }); x.adv(21 * 60 * 1000); await x.s.tick();
  assert.strictEqual(x.s.options('u').usedToday, 0, 'failed and timed-out jobs do not count');
  const r = setup({ FAL_KEY: 'k' }, { refuse: true });
  await assert.rejects(r.s.start('u', r.clip, { style: 'anime' }), /engine refused/);
  assert.strictEqual(fs.readdirSync(path.join(r.dir, 'ai-src')).length, 0);
});

test('daily cap counts finished jobs', async () => {
  const x = setup({ FAL_KEY: 'k', AI_CLIP_DAILY_LIMIT: '1' });
  await x.s.start('u', x.clip, { style: 'anime' }); await x.s.tick();
  await assert.rejects(x.s.start('u', x.clip, { style: 'clay' }), (e) => e.status === 429 && /1 AI styles today/.test(e.message));
});

test('source link: random token only, expires after an hour, bad result links refused', async () => {
  const x = setup({ RUNWAYML_API_SECRET: 'k' });
  await x.s.start('u', x.clip, { style: 'anime' });
  const token = x.calls[0].body.videoUri.split('/').pop();
  assert.strictEqual(x.s.sourceFile('../../etc/passwd'), null);
  assert.strictEqual(x.s.sourceFile(token.replace(/./, (c) => (c === 'a' ? 'b' : 'a'))), null);
  x.adv(61 * 60 * 1000);
  assert.strictEqual(x.s.sourceFile(token), null);
});

test('wiring: routes, permission, account purge, keys server-side only', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  for (const r of ["app.get('/api/clips/ai/options'", "app.post('/api/clips/:clipId/ai', requireAuth", "app.get('/api/clips/ai/jobs/:id', requireAuth", "app.get('/api/clips/ai-src/:token'"]) assert.ok(idx.includes(r), r);
  assert.match(idx, /function _clipFor[\s\S]{0,600}row\.user_id !== uid && !_callerHostsRoom/);
  assert.ok(idx.includes('aiClipStyles.purgeUser(uid)'));
  const fe = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'ReplayTab.jsx'), 'utf8');
  assert.ok(!/RUNWAYML|FAL_KEY|LUMA_API/.test(fe));
});
