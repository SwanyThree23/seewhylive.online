'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const Database = require('better-sqlite3');
const vp = require('../lib/videoPlan');

function setup(replies) {
  const db = new Database(':memory:'); const asked = [];
  const remix = require('../lib/showRemix').create({ db, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'vp-')), logger: { info() {}, warn() {} },
    llm: { messages: { create: async (o) => { asked.push(o); return { content: [{ text: replies.shift() }] }; } } } });
  return { db, asked, remix, v: vp.create({ db, remix }) };
}

test('disclosure: realistic AI pictures need the label; clearly-unreal or none do not', () => {
  assert.strictEqual(vp.disclosure([{ shot: 'ai', realistic: true }, { shot: 'film' }]).needed, true);
  assert.match(vp.disclosure([{ shot: 'ai', realistic: true }]).why, /1 AI picture looks real/);
  assert.strictEqual(vp.disclosure([{ shot: 'ai', realistic: false }]).needed, false);
  assert.match(vp.disclosure([{ shot: 'text' }]).why, /No AI pictures/);
});

test('tidy: unknown formats and shots fall back, links removed, too short refused', () => {
  const ideas = vp.tidyIdeas('{"ideas":[{"title":"A https://x.y","format":"weird"},{"title":"B","format":"story"},{"title":"C","format":"unseen"}]}');
  assert.deepStrictEqual(ideas.map((i) => [i.title, i.format]), [['A', 'answer'], ['B', 'story'], ['C', 'unseen']]);
  assert.throws(() => vp.tidyIdeas('{"ideas":[{"title":"A"}]}'), /too few/);
  const s = vp.tidyScript('{"lines":[{"text":"One","shot":"movie clip"},{"text":"Two","shot":"film","realistic":true},{"text":"Three","shot":"ai","realistic":true}]}');
  assert.deepStrictEqual(s.lines.map((l) => [l.shot, l.realistic]), [['text', false], ['film', false], ['ai', true]]);
  assert.throws(() => vp.tidyScript('{"lines":[{"text":"x"}]}'), /too short/);
});

test('ideas → script → edit → list → delete, owner-only, counted toward the daily limit', async () => {
  process.env.OPENROUTER_API_KEY = 'test-placeholder';
  const ten = JSON.stringify({ ideas: Array.from({ length: 10 }, (_, i) => ({ title: 'Idea ' + i, format: 'answer', why: 'w' })) });
  const script = JSON.stringify({ hook: 'h', lines: [{ text: 'a', shot: 'film', what: 'hands' }, { text: 'b', shot: 'ai', what: 'farm', realistic: true }, { text: 'c', shot: 'text' }], description: 'd', check: ['fact 1'] });
  const s = setup([ten, script]);
  await assert.rejects(s.v.ideas('u1', { topic: 'x' }), /Type what/);
  const before = s.remix.usedToday('u1');
  const i = await s.v.ideas('u1', { topic: 'car care myths', format: 'answer' });
  assert.strictEqual(i.ideas.length, 10);
  assert.match(s.asked[0].system, /never use or suggest film, TV/); assert.match(s.asked[0].messages[0].content, /<topic>\ncar care myths/);
  const p = await s.v.script('u1', { title: 'Idea 1', format: 'answer', minutes: 5 });
  assert.strictEqual(p.lines.length, 3); assert.strictEqual(p.disclosure.needed, true); assert.strictEqual(p.minutes, 5);
  assert.strictEqual(s.remix.usedToday('u1'), before + 2);
  assert.throws(() => s.v.save('u2', p.id, { lines: [] }), /Not found/);
  const e = s.v.save('u1', p.id, { lines: [{ text: 'a', shot: 'film' }, { text: 'b', shot: 'ai', realistic: false }, { text: 'new', shot: 'text' }], description: 'mine https://x.y' });
  assert.strictEqual(e.disclosure.needed, false); assert.strictEqual(e.description, 'mine');
  assert.strictEqual(s.v.list('u1')[0].lines[2].text, 'new'); assert.strictEqual(s.v.list('u2').length, 0);
  assert.strictEqual(s.v.save('u1', p.id, { lines: [{ text: 'only one', shot: 'film' }] }).lines.length, 1);
  assert.throws(() => s.v.save('u1', p.id, { lines: [{ text: '' }] }), /at least one line/);
  s.v.remove('u1', p.id); assert.strictEqual(s.v.list('u1').length, 0);
  delete process.env.OPENROUTER_API_KEY;
});
