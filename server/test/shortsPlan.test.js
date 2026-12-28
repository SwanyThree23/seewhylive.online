'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const Database = require('better-sqlite3');
const sp = require('../lib/shortsPlan');

function setup(aiReply) {
  const db = new Database(':memory:');
  const asked = [];
  const remix = require('../lib/showRemix').create({ db, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), logger: { info() {}, warn() {} },
    music: async () => Buffer.from('mp3'), llm: { messages: { create: async (o) => { asked.push(o); return { content: [{ text: aiReply }] }; } } } });
  return { db, remix, asked, plans: sp.create({ db, remix }) };
}

test('tidy: clamps times, keeps only listed people, strips links, sorts shots', () => {
  const p = sp.tidy('Sure! {"title":"Car jam https://x.y","seconds":200,"hook":"Lights on","shots":[{"from":20,"to":70,"who":"Dee","what":"Sax solo"},{"from":0,"to":5,"who":"Famous Star","what":"Sing softly www.bad.example","text":"wait for it"}],"songCue":5,"caption":"New song","hashtags":["#newmusic","car jam!"]}', ['Dee']);
  assert.strictEqual(p.seconds, 60);
  assert.deepStrictEqual(p.shots.map((s) => [s.from, s.to, s.who]), [[0, 5, 'nobody'], [20, 60, 'Dee']]);
  assert.strictEqual(p.title, 'Car jam'); assert.doesNotMatch(p.shots[0].what, /www/);
  assert.deepStrictEqual(p.hashtags, ['newmusic', 'carjam']);
  assert.throws(() => sp.tidy('no json', []), /unreadable/);
  assert.throws(() => sp.tidy('{"shots":[{"what":"one"}]}', []), /too thin/);
});

test('make: own studio song only, consent for named people, saved and listed per song', async () => {
  process.env.OPENROUTER_API_KEY = 'test-placeholder';
  const s = setup('{"title":"T","seconds":20,"shots":[{"from":0,"to":5,"who":"Me","what":"Walk in"},{"from":5,"to":20,"who":"nobody","what":"Beat drop"}],"songCue":5,"caption":"c"}');
  const song = await s.remix.studioSong('u1', { title: 'Night Drive', style: 'synthwave' });
  await assert.rejects(s.plans.make('u2', { trackId: song.id, format: 'a quiet start then a big drop' }), /Not found/);
  await assert.rejects(s.plans.make('u1', { trackId: song.id, format: 'short' }), /Describe/);
  await assert.rejects(s.plans.make('u1', { trackId: song.id, format: 'a quiet start then a big drop', people: [{ name: 'Me' }] }), /Confirm/);
  const p = await s.plans.make('u1', { trackId: song.id, format: 'a quiet start then a big drop', people: [{ name: 'Me', look: 'red jacket' }], consent: true });
  assert.strictEqual(p.shots.length, 2); assert.strictEqual(p.trackId, song.id);
  assert.match(s.asked[0].messages[0].content, /<format>[\s\S]*big drop[\s\S]*<\/format>[\s\S]*- Me: red jacket/);
  assert.match(s.asked[0].system, /never copy or recreate a specific existing video/);
  assert.strictEqual(s.plans.list('u1', song.id).length, 1); assert.strictEqual(s.plans.list('u2').length, 0);
  assert.throws(() => s.plans.remove('u2', p.id), /Not found/);
  s.plans.remove('u1', p.id); assert.strictEqual(s.plans.list('u1').length, 0);
  delete process.env.OPENROUTER_API_KEY;
});
