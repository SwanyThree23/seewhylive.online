'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const lib = require('../lib/showRemix');

const HOST = 'aaaaaaaa-0000-4000-8000-000000000001';
const T0 = 1700000000000;
const speech = (n) => Array.from({ length: n }, (_, i) => ({ ts: T0 + i * 15000, text: 'we talked about beats and the drop number ' + i }));

function setup(reply) {
  process.env.OPENROUTER_API_KEY = 'test';
  const calls = []; const spoken = [];
  const llm = { messages: { create: async (p) => { calls.push(p); return { content: [{ text: reply || 'Ava: Welcome back!\nBen: What a show.' }] }; } } };
  const tts = async (text, voice) => { spoken.push(voice); return Buffer.from('[' + voice + ']'); };
  const r = lib.create({ db: new Database(':memory:'), llm, tts, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pc-')), now: () => T0 + 3600000 });
  const id = r.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  return { r, calls, spoken, id };
}

test('options are only ever picked from the lists; the direction is trimmed', () => {
  const o = lib.podcastOpts({ format: 'nope', hosts: 9, voiceA: 'evil', voiceB: 'shimmer', tone: 'x', minutes: 40, lang: 'Klingon', direction: 'a\u0000b ' + 'x'.repeat(400) });
  assert.deepStrictEqual([o.format, o.hosts, o.voiceA, o.voiceB, o.tone, o.minutes, o.lang], ['recap', 2, 'nova', 'shimmer', 'warm', 5, 'English']);
  assert.strictEqual(o.direction.length, 300);
  assert.ok(!/\u0000/.test(o.direction));
  assert.strictEqual(lib.podcastOpts({ format: 'story', hosts: 2 }).hosts, 1, 'solo formats have one host');
  assert.strictEqual(lib.podcastOpts(null), null);
});

test('a customised podcast prompt carries format, tone, length and language, with the direction fenced', async () => {
  const { r, calls, id } = setup();
  const made = await r.remix(HOST, id, 'podcast', { format: 'debate', tone: 'funny', minutes: 8, lang: 'Spanish', direction: 'Keep it punchy' });
  const p = calls[0].messages[0].content;
  assert.match(p, /polite sceptic/);
  assert.match(p, /Tone: funny/);
  assert.match(p, /about 8 minutes/);
  assert.match(p, /Write it in Spanish/);
  assert.match(p, /<direction>Keep it punchy<\/direction>/);
  assert.match(p, /<transcript>/);
  assert.ok(calls[0].max_tokens > 3000, 'longer episodes get room to finish');
  assert.strictEqual(made.label, 'Friendly debate · 8 min · Spanish');
  assert.strictEqual(made.options.tone, 'funny');
});

test('solo shows ask for one host; the plain podcast button is unchanged', async () => {
  const { r, calls, id } = setup();
  await r.remix(HOST, id, 'podcast', { format: 'story' });
  assert.match(calls[0].messages[0].content, /one host, "Ava"/);
  await r.remix(HOST, id, 'podcast');
  assert.strictEqual(calls[1].messages[0].content.indexOf(lib.KINDS.podcast.prompt), 0);
});

test('audio uses the chosen voices', async () => {
  const { r, spoken, id } = setup();
  const made = await r.remix(HOST, id, 'podcast', { voiceA: 'coral', voiceB: 'ash' });
  await r.makeAudio(HOST, made.id);
  assert.deepStrictEqual(spoken, ['coral', 'ash']);
});

test('the studio lists the choices and today’s use for the usage bar', () => {
  const { r } = setup();
  const s = r.status(HOST);
  assert.strictEqual(s.usedToday, 0);
  assert.ok(s.podcast.formats.length >= 6 && s.podcast.voices.includes('nova') && s.podcast.minutes.includes(8));
});

test('notebooks: a customised podcast across several shows, with the chosen voices', async () => {
  process.env.OPENROUTER_API_KEY = 'test';
  const calls = []; const spoken = [];
  const db = new Database(':memory:');
  const llm = { messages: { create: async (p) => { calls.push(p); return { content: [{ text: 'Ava: Two shows.\nBen: Both great.' }] }; } } };
  const remix = lib.create({ db, llm, tts: async (t, v) => { spoken.push(v); return Buffer.from('x'); }, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pcnb-')), now: () => T0 + 3600000 });
  const nb = require('../lib/showNotebook').create({ db, remix });
  const a = remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  const b = remix.saveShow({ roomId: 'r2', hostUserId: HOST, title: 'Bass night', startedAt: T0, lines: speech(10) });
  const n = nb.create(HOST, { title: 'Season one', showIds: [a, b] });
  const out = await nb.make(HOST, n.id, 'podcast', { format: 'desk', minutes: 2, lang: 'French', voiceA: 'sage', voiceB: 'echo' });
  const p = calls[0].messages[0].content;
  assert.match(p, /news-desk bulletin/);
  assert.match(p, /what these sources cover together/);
  assert.match(p, /Write it in French/);
  assert.match(p, /<source id="S1"/);
  assert.strictEqual(out.label, 'News desk · 2 min · French');
  await nb.podcastAudio(HOST, out.id);
  assert.deepStrictEqual(spoken, ['sage', 'echo']);
  // The plain button still uses the notebook's own podcast prompt.
  await nb.make(HOST, n.id, 'podcast');
  assert.doesNotMatch(calls[1].messages[0].content, /news-desk/);
});
