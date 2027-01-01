'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const lib = require('../lib/showRemix');

const HOST = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const T0 = 1700000000000;
const speech = (n) => Array.from({ length: n }, (_, i) => ({ ts: T0 + i * 15000, text: 'we cooked a big family dinner and argued about the recipe number ' + i }));
const SCRIPT = 'Title: Kitchen Wars\nLogline: Two cooks, one stove.\nCast: MAYA, LEO\nSCENE 1 - THE DINER - NIGHT\nMAYA: Salt first.\nLEO: Never.\nRUBY: Order up!\nSCENE 2 - THE DINER - DAY\nLEO: Fine, salt.';

function setup(reply) {
  process.env.OPENROUTER_API_KEY = 'test';
  const db = new Database(':memory:');
  let t = T0 + 3600000;
  const seen = [];
  const llm = { messages: { create: async (o) => { seen.push(o.messages[o.messages.length - 1].content); return { content: [{ text: reply || SCRIPT }] }; } } };
  const spoken = [];
  const remix = lib.create({ db, llm, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sb-')), now: () => t, tts: async (text, voice) => { spoken.push([voice, text]); return Buffer.from('x'); } });
  const bible = require('../lib/storyBible').create({ db, remix, now: () => t });
  remix.setBible(bible);
  const show = remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Sunday dinner', startedAt: T0, lines: speech(12) });
  return { db, remix, bible, show, seen, spoken, tick: (ms) => { t += ms; } };
}
const CAST = [
  { name: 'Maya', look: 'woman in her 30s, short red hair, green apron', personality: 'bossy', voice: 'shimmer' },
  { name: 'Leo', look: 'tall man, grey beard, chef whites', personality: 'stubborn', voice: 'onyx' },
];

test('save a series: names cleaned, duplicates dropped, every character gets its own voice', () => {
  const s = setup();
  const b = s.bible.save(HOST, { title: '  Kitchen Wars ', premise: 'Two rival cooks share a diner.', cast: CAST.concat([{ name: 'maya', look: 'dup' }, { name: 'Ruby', voice: 'onyx' }, { name: '<b>' }]), places: [{ name: 'The Diner', look: 'neon sign, red booths' }, { name: 'the diner' }] });
  assert.strictEqual(b.title, 'Kitchen Wars');
  assert.deepStrictEqual(b.cast.map((c) => [c.name, c.voice]), [['Maya', 'shimmer'], ['Leo', 'onyx'], ['Ruby', 'nova'], ['b', 'echo']]);
  assert.deepStrictEqual(b.places.map((p) => p.name), ['The Diner']);
  assert.throws(() => s.bible.save(HOST, { title: 'x', cast: [] }), /at least one character/);
  assert.throws(() => s.bible.get(OTHER, b.id), /not found/);
  assert.deepStrictEqual(s.bible.list(OTHER), []);
  const u = s.bible.save(HOST, { title: 'Kitchen Wars 2', cast: CAST, places: [] }, b.id);
  assert.strictEqual(u.title, 'Kitchen Wars 2'); assert.strictEqual(u.cast.length, 2);
  assert.throws(() => s.bible.save(OTHER, { title: 'x', cast: CAST }, b.id), /not found/);
});

test('making a Mini drama in a series: the bible goes into the prompt, episodes count up, the label says so', async () => {
  const s = setup();
  const b = s.bible.save(HOST, { title: 'Kitchen Wars', premise: 'Two rival cooks.', tone: 'warm comedy', cast: CAST, places: [{ name: 'The Diner', look: 'neon sign, red booths' }] });
  const d1 = await s.remix.remix(HOST, s.show, 'drama', null, { bibleId: b.id });
  assert.match(s.seen[0], /STORY BIBLE \(this is episode 1 of the series "Kitchen Wars"/);
  assert.match(s.seen[0], /MAYA: looks: woman in her 30s, short red hair, green apron; personality: bossy/);
  assert.match(s.seen[0], /The Diner: neon sign, red booths/);
  assert.strictEqual(d1.label, 'Mini drama · Kitchen Wars · Episode 1');
  const d2 = await s.remix.remix(HOST, s.show, 'drama', null, { bibleId: b.id });
  assert.match(s.seen[1], /episode 2 of the series/);
  assert.strictEqual(d2.label, 'Mini drama · Kitchen Wars · Episode 2');
  assert.strictEqual(s.bible.get(HOST, b.id).episodes, 2);
  const plain = await s.remix.remix(HOST, s.show, 'drama');
  assert.doesNotMatch(s.seen[2], /STORY BIBLE/); assert.strictEqual(plain.label, 'Mini drama');
  await assert.rejects(s.remix.remix(OTHER, s.show, 'drama', null, { bibleId: b.id }), /not found/i);
  // A podcast ignores the series.
  await s.remix.remix(HOST, s.show, 'podcast', null, { bibleId: b.id });
  assert.doesNotMatch(s.seen[3], /STORY BIBLE/);
});

test('drama audio: each character in their saved voice; a character not in the bible gets a free voice', async () => {
  const s = setup();
  const b = s.bible.save(HOST, { title: 'Kitchen Wars', cast: CAST });
  const d = await s.remix.remix(HOST, s.show, 'drama', null, { bibleId: b.id });
  await s.remix.makeAudio(HOST, d.id);
  const by = (txt) => s.spoken.find((x) => x[1] === txt)[0];
  assert.strictEqual(by('Salt first.'), 'shimmer');
  assert.strictEqual(by('Never.'), 'onyx');
  assert.strictEqual(by('Fine, salt.'), 'onyx');
  assert.ok(!['shimmer', 'onyx'].includes(by('Order up!')), 'Ruby is not in the bible: not Maya or Leo\'s voice');
  assert.strictEqual(s.spoken[0][0], 'fable', 'scene headings keep the narrator');
});

test('comic storyboard in a series: prompt asks for the saved looks; pictures repeat them', async () => {
  const s = setup('Title: Kitchen Wars\n## Panel 1\nScene: diner\nCaption: none\nDialogue: none\nPicture prompt: two cooks argue at a stove');
  const b = s.bible.save(HOST, { title: 'Kitchen Wars', cast: CAST });
  const sb = await s.remix.remix(HOST, s.show, 'storyboard', null, { bibleId: b.id });
  assert.match(s.seen[0], /In every "Picture prompt", describe each character present with their exact look/);
  assert.strictEqual(sb.label, 'Comic storyboard · Kitchen Wars · Episode 1');
  assert.match(s.bible.looks(b.id), /the Maya character: woman in her 30s, short red hair, green apron; the Leo character: tall man, grey beard, chef whites/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'comicArt.js'), 'utf8');
  assert.match(src, /prompts\[n\] \+ \(extra \|\| ''\) \+ seriesLooks\(r\)/);
});

test('suggest from a show: JSON from the AI, cleaned, counts toward the daily limit; owner only', async () => {
  const s = setup('Here you go: {"title":"Sunday Table","premise":"A family dinner that never ends.","tone":"cosy","cast":[{"name":"Nana","look":"grey bun, floral dress"},{"name":"Sam","look":"teen, hoodie"}],"places":[{"name":"The Kitchen","look":"yellow walls"}]} enjoy');
  const before = s.remix.usedToday(HOST);
  const j = await s.bible.suggest(HOST, s.show);
  assert.strictEqual(j.title, 'Sunday Table');
  assert.deepStrictEqual(j.cast.map((c) => [c.name, c.voice]), [['Nana', 'nova'], ['Sam', 'onyx']]);
  assert.strictEqual(s.remix.usedToday(HOST), before + 1);
  await assert.rejects(s.bible.suggest(OTHER, s.show), /not found/i);
});

test('account deletion removes series; routes are declared before the catch-all', () => {
  const s = setup();
  s.bible.save(HOST, { title: 'x', cast: CAST });
  s.bible.purgeUser(HOST);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM story_bibles').get().n, 0);
  const r = fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8');
  const all = r.indexOf("router.get('/:id'");
  ["router.get('/bibles'", "router.post('/bibles'", "router.post('/bibles/suggest', planGate, aiLimit", "router.put('/bibles/:bid'", "router.delete('/bibles/:bid'"].forEach((x) => { const i = r.indexOf(x); assert.ok(i > 0 && i < all, x); });
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /storyBible\.purgeUser\(uid\)/);
});
