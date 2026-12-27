'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const remixLib = require('../lib/showRemix');
const comicLib = require('../lib/comicArt');
const billing = require('../lib/billing');

const HOST = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const T0 = 1700000000000;
const speech = (n) => Array.from({ length: n }, (_, i) => ({ ts: T0 + i * 15000, text: 'we talked about beats and the drop number ' + i }));
const BOARD = 'Title: Drop Night\n## Panel 1\nScene: a.\nPicture prompt: A host with headphones at a glowing mixer, clean comic style.\n**Panel 2**\nScene: b.\n**Picture prompt:** A laughing guest on a video call.\n## Panel 3\nPicture prompt: A wall of chat bubbles.';

function setup(o) {
  o = o || {};
  process.env.OPENROUTER_API_KEY = 'test';
  const db = new Database(':memory:');
  const llm = { messages: { create: async () => ({ content: [{ text: o.reply || BOARD }] }) } };
  let t = T0 + 3600000;
  const remix = remixLib.create({ db, llm, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'comic-')), now: () => t });
  const drawn = [];
  const plans = { [HOST]: 'pro', [OTHER]: 'free' };
  const comic = comicLib.create({ db, remix, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'comic-art-')), now: () => t,
    draw: o.noDraw ? null : async (p) => { drawn.push(p); if (o.fail && o.fail(drawn.length)) throw new Error('refused'); return Buffer.from('PNG' + drawn.length); },
    perDay: (u) => billing.PLANS[plans[u] || 'free'].limits.comicsPerDay });
  return { db, remix, comic, drawn, plans, tick: (ms) => { t += ms; } };
}
async function board(remix, host) {
  const id = remix.saveShow({ roomId: 'r1', hostUserId: host || HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  return (await remix.remix(host || HOST, id, 'storyboard')).id;
}

test('premium only: Pro 3 a day, Studio 10, Free and Creator none', () => {
  assert.strictEqual(billing.PLANS.free.limits.comicsPerDay, 0);
  assert.strictEqual(billing.PLANS.creator.limits.comicsPerDay, 0);
  assert.strictEqual(billing.PLANS.pro.limits.comicsPerDay, 3);
  assert.strictEqual(billing.PLANS.studio.limits.comicsPerDay, 10);
});

test('picture prompts are read in order, cleaned and capped at 6', () => {
  assert.deepStrictEqual(comicLib.panelPrompts(BOARD), ['A host with headphones at a glowing mixer, clean comic style.', 'A laughing guest on a video call.', 'A wall of chat bubbles.']);
  const many = Array.from({ length: 9 }, (_, i) => 'Picture prompt: p' + i).join('\n');
  assert.strictEqual(comicLib.panelPrompts(many).length, 6);
});

test('a Pro creator draws each panel with no lettering and no real people; files are private', async () => {
  const { remix, comic, drawn } = setup();
  const id = await board(remix);
  const st = await comic.drawAll(HOST, id);
  assert.deepStrictEqual(st.panels, [true, true, true]);
  assert.strictEqual(st.usedToday, 1);
  assert.strictEqual(drawn.length, 3);
  drawn.forEach((p) => { assert.ok(p.startsWith(comicLib.STYLE)); assert.match(p, /Do not draw any text/); assert.match(p, /real or famous person/); });
  assert.strictEqual(fs.readFileSync(comic.panelPath(HOST, id, 2), 'utf8'), 'PNG2');
  assert.throws(() => comic.panelPath(OTHER, id, 1), /not found/i);
  assert.throws(() => comic.panelPath(HOST, id, 4), /No picture/);
  // Drawing again returns the same pictures without charging the day again.
  await comic.drawAll(HOST, id);
  assert.strictEqual(drawn.length, 3);
  assert.strictEqual(comic.usedToday(HOST), 1);
});

test('free plan is told it is Premium; no key, other kinds and the daily cap are refused', async () => {
  const s1 = setup();
  const otherId = await board(s1.remix, OTHER);
  await assert.rejects(s1.comic.drawAll(OTHER, otherId), (e) => e.status === 402 && e.upgrade === true && /Premium/.test(e.message));
  assert.strictEqual(s1.comic.status(OTHER, otherId).premium, false);
  const s2 = setup({ noDraw: true });
  await assert.rejects(s2.comic.drawAll(HOST, await board(s2.remix)), /OPENAI_API_KEY/);
  const s3 = setup();
  const sid = s3.remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'x', startedAt: T0, lines: speech(10) });
  const notes = await s3.remix.remix(HOST, sid, 'notes');
  assert.throws(() => s3.comic.status(HOST, notes.id), /Only comic storyboards/);
  for (let i = 0; i < 3; i++) await s3.comic.drawAll(HOST, await board(s3.remix));
  await assert.rejects(s3.comic.drawAll(HOST, await board(s3.remix)), (e) => e.status === 429);
  s3.tick(86400000 + 1);
  await s3.comic.drawAll(HOST, await board(s3.remix));
});

test('a refused panel is skipped; if every panel is refused the day is not charged', async () => {
  const s1 = setup({ fail: (n) => n === 2 });
  const st = await s1.comic.drawAll(HOST, await board(s1.remix));
  assert.deepStrictEqual(st.panels.filter(Boolean).length, 2);
  const s2 = setup({ fail: () => true });
  await assert.rejects(s2.comic.drawAll(HOST, await board(s2.remix)), /turned down/);
  assert.strictEqual(s2.comic.usedToday(HOST), 0);
  s2.comic.purgeUser(HOST);
});

test('picture styles: chosen style is used and saved, unknown falls back, redraw replaces and counts', async () => {
  const { remix, comic, drawn } = setup();
  const id = await board(remix);
  let st = comic.status(HOST, id);
  assert.deepStrictEqual(st.styles, ['bold', 'manga', 'watercolor', 'retro', 'noir']);
  assert.strictEqual(st.style, null);
  assert.strictEqual(st.freesAt, null);
  assert.strictEqual(st.maxPanels, 6);
  st = await comic.drawAll(HOST, id, { style: 'manga' });
  assert.strictEqual(st.style, 'manga');
  drawn.forEach((p) => { assert.match(p, /screentone/); assert.match(p, /Do not draw any text/); assert.match(p, /real or famous person/); });
  assert.ok(st.freesAt > Date.now() - 1e13 && st.freesAt === 1700000000000 + 3600000 + 86400000, 'frees 24 h after the drawing');
  const before = fs.readFileSync(comic.panelPath(HOST, id, 1), 'utf8');
  // Same comic, no redraw: nothing new.
  await comic.drawAll(HOST, id, { style: 'noir' });
  assert.strictEqual(drawn.length, 3);
  // Redraw in another style: new pictures, another comic for the day.
  st = await comic.drawAll(HOST, id, { style: 'noir', redraw: true });
  assert.strictEqual(st.style, 'noir');
  assert.strictEqual(st.usedToday, 2);
  assert.strictEqual(drawn.length, 6);
  assert.match(drawn[5], /deep shadows/);
  assert.notStrictEqual(fs.readFileSync(comic.panelPath(HOST, id, 1), 'utf8'), before);
  // Unknown style: the default.
  const id2 = await board(remix);
  assert.strictEqual((await comic.drawAll(HOST, id2, { style: '<script>' })).style, 'bold');
  assert.ok(comicLib.promptFor('nope', 'x').startsWith(comicLib.STYLE));
});

test('a redraw removes the earlier picture files', async () => {
  const { remix, comic, tick } = setup();
  const id = await board(remix);
  await comic.drawAll(HOST, id, { style: 'bold' });
  const oldFile = comic.panelPath(HOST, id, 1);
  tick(1000);
  await comic.drawAll(HOST, id, { style: 'retro', redraw: true });
  assert.strictEqual(fs.existsSync(oldFile), false);
  assert.strictEqual(fs.existsSync(comic.panelPath(HOST, id, 1)), true);
});
