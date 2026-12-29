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

test('ad maker: research + several ads saved as editable plans; rules against fake testimonials in the prompt', async () => {
  const reply = JSON.stringify({ pains: ['No time to edit', 'Low views https://spam.x'], outcomes: ['More clips a week'],
    ads: [
      { angle: 'Problem first', title: 'Edit less', lines: [{ text: 'Editing eats your weekend?', shot: 'text' }, { text: 'Clip it in one tap.', shot: 'film', what: 'phone screen' }, { text: 'Try it free today.', shot: 'text' }], description: 'Try it free' },
      { angle: 'Before and after', title: 'Before/after', lines: [{ text: 'Before: 3 hours.', shot: 'ai', realistic: true, what: 'tired editor' }, { text: 'After: 3 minutes.', shot: 'film' }] },
      { angle: 'Too short', lines: [{ text: 'Only one line', shot: 'text' }] }] });
  process.env.OPENROUTER_API_KEY = 'test-placeholder';
  const s = setup([reply]);
  await assert.rejects(s.v.ads('u1', { product: 'short' }), /Describe what/);
  const set = await s.v.ads('u1', { product: 'A clipping app for live streamers', audience: 'new streamers', offer: '7 days free', count: 3, seconds: 15 });
  const sys = s.asked[0].system || JSON.stringify(s.asked[0]);
  assert.match(sys, /NEVER invent customer testimonials/); assert.match(sys, /exactly 3 ads/);
  assert.strictEqual(set.plans.length, 2, 'the one-line ad is dropped');
  assert.deepStrictEqual(set.pains, ['No time to edit', 'Low views']);
  assert.strictEqual(set.plans[0].format, 'ad'); assert.strictEqual(set.plans[0].setId, set.id);
  assert.strictEqual(set.plans[1].disclosure.needed, true);
  // Each ad is a normal plan: listed, editable, owner-only.
  assert.strictEqual(s.v.list('u1').filter((p) => p.format === 'ad').length, 2);
  assert.ok(s.v.save('u1', set.plans[0].id, { lines: [{ text: 'New hook', shot: 'text' }] }));
  assert.throws(() => s.v.adSet('u2', set.id), /Not found/);
  s.v.remove('u1', set.plans[1].id);
  assert.deepStrictEqual(s.v.adSet('u1', set.id).planIds, [set.plans[0].id]);
  assert.strictEqual(s.v.adSets('u1').length, 1);
  s.v.removeAdSet('u1', set.id); assert.strictEqual(s.v.adSets('u1').length, 0);
  delete process.env.OPENROUTER_API_KEY;
});

test('story ads: fiction rules in the prompt, captions say Dramatization', async () => {
  process.env.OPENROUTER_API_KEY = 'test-placeholder';
  const reply = JSON.stringify({ pains: ['a'], outcomes: ['b'], ads: [{ angle: 'Hidden skill', title: 'Quiet one', lines: [{ text: 'Nobody knew she could produce.', shot: 'ai' }, { text: 'Then the beat dropped.', shot: 'film' }], description: 'Join Friday' }] });
  const s = setup([reply]);
  const set = await s.v.ads('u1', { product: 'My Friday beat-making live show', style: 'story', count: 3 });
  const sys = s.asked[0].system;
  assert.match(sys, /FICTIONAL mini-drama/); assert.match(sys, /never as a customer review/); assert.match(sys, /NEVER invent customer testimonials/);
  assert.strictEqual(set.style, 'story'); assert.strictEqual(set.plans[0].style, 'story');
  assert.match(set.plans[0].description, /^Dramatization\. Join Friday/);
  delete process.env.OPENROUTER_API_KEY;
});
