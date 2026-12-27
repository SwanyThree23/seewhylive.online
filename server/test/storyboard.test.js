'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const lib = require('../lib/showRemix');

const SAMPLE = 'Title: The Drop That Broke Chat\n\n## Panel 1\nScene: A host with headphones leans into a glowing mixer.\nCaption: Friday, 9 PM.\nDialogue: Host: Are you ready for this?\nPicture prompt: A host with headphones at a glowing mixer, clean comic style.\n\n**Panel 2**\nScene: Chat explodes.\nCaption: none\nDialogue: none\nPicture prompt: A wall of colourful chat bubbles, clean comic style.';

test('the storyboard kind asks for 6 panels with picture prompts and no real names', () => {
  const k = lib.KINDS.storyboard;
  assert.ok(k);
  assert.match(k.prompt, /6-panel comic storyboard/);
  assert.match(k.prompt, /Picture prompt:/);
  assert.match(k.prompt, /never by real name/);
});

test('the frontend reads panels, captions, bubbles and prompts (and treats "none" as empty)', async () => {
  const { parseStoryboard } = await import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'storyboard.js')).href);
  const sb = parseStoryboard(SAMPLE);
  assert.strictEqual(sb.title, 'The Drop That Broke Chat');
  assert.strictEqual(sb.panels.length, 2);
  assert.deepStrictEqual(sb.panels[0], { n: 1, scene: 'A host with headphones leans into a glowing mixer.', caption: 'Friday, 9 PM.', dialogue: 'Host: Are you ready for this?', prompt: 'A host with headphones at a glowing mixer, clean comic style.' });
  assert.deepStrictEqual([sb.panels[1].n, sb.panels[1].caption, sb.panels[1].dialogue], [2, '', '']);
  assert.deepStrictEqual(parseStoryboard('just text').panels, []);
});

test('comic page layout, text wrapping and "frees up" wording', async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'storyboard.js')).href);
  const L = m.pageLayout(6, 1600);
  assert.strictEqual(L.cells.length, 6);
  assert.strictEqual(L.cells[0].size, 748);
  assert.deepStrictEqual([L.cells[1].x, L.cells[1].y], [40 + 748 + 24, 120]);
  assert.strictEqual(L.cells[2].y, 120 + 748 + 24);
  assert.strictEqual(L.height, 120 + 3 * 748 + 2 * 24 + 40);
  const one = m.pageLayout(1, 1600);
  assert.strictEqual(one.cells[0].size, 1520);
  const odd = m.pageLayout(3, 1600);
  assert.strictEqual(odd.height, 120 + 2 * 748 + 24 + 40, 'a third panel starts a second row');
  const measure = (t) => t.length * 10;
  assert.deepStrictEqual(m.wrapLines('one two three four', 100, measure), ['one two', 'three four']);
  assert.deepStrictEqual(m.wrapLines('a b c d e f g h', 30, measure, 2), ['a b', 'c\u2026']);
  assert.deepStrictEqual(m.wrapLines('supercalifragilistic', 30, measure), ['supercalifragilistic'], 'a long word keeps its own line');
  assert.strictEqual(m.untilText(5 * 3600000, 0), 'in 5 h');
  assert.strictEqual(m.untilText(40 * 60000, 0), 'in 40 min');
  assert.strictEqual(m.untilText(-5, 0), 'in 1 min');
});

test('phone-shaped comic download: 1080x1920, panels inside the frame, bottom left clear', async () => {
  const m = await import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'storyboard.js')).href);
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const L = m.storyLayout(n);
    assert.strictEqual(L.width, 1080); assert.strictEqual(L.height, 1920);
    assert.strictEqual(L.cells.length, n);
    L.cells.forEach((c) => {
      assert.ok(c.x >= 40 && c.x + c.size <= 1040, n + ': inside the sides');
      assert.ok(c.y >= m.STORY.top, n + ': below the title band');
      assert.ok(c.y + c.size <= L.safeTop, n + ': the caption area stays clear');
      assert.ok(c.size >= 300, n + ': panels stay big enough to read');
    });
  }
  assert.strictEqual(m.storyLayout(1).cells[0].size, 1000);
  const six = m.storyLayout(6).cells;
  assert.strictEqual(six[0].x + six[1].x + six[1].size, 1080, 'centred');
  const three = m.storyLayout(3).cells;
  assert.strictEqual(three[2].x * 2 + three[2].size, 1080, 'a lone last panel is centred');
  assert.ok(m.storyLayout(2).cells[0].y <= m.STORY.top + 40, 'starts just under the title');
});

test('printed-paper finish: repeatable, every panel slightly different, never far off the grid', async () => {
  const sb = await import('../../frontend/src/storyboard.js');
  const a = sb.seeded('My comic'), b = sb.seeded('My comic'), c = sb.seeded('Other');
  const sa = [a(), a(), a()], sbv = [b(), b(), b()];
  assert.deepStrictEqual(sa, sbv, 'same title, same marks');
  assert.notDeepStrictEqual(sa, [c(), c(), c()]);
  for (let i = 0; i < 200; i++) { const v = a(); assert.ok(v >= 0 && v < 1); }
  const r = sb.seeded('x');
  const p1 = sb.wobblySquare(100, 200, 500, r, 3, 6), p2 = sb.wobblySquare(100, 200, 500, r, 3, 6);
  assert.strictEqual(p1.length, 24);
  assert.notDeepStrictEqual(p1, p2, 'two borders never identical');
  p1.concat(p2).forEach(([x, y]) => { assert.ok(x >= 97 && x <= 603 && y >= 197 && y <= 703, 'stays within 3px of the square'); });
  assert.ok(Math.abs(p1[0][0] - 100) <= 3 && Math.abs(p1[0][1] - 200) <= 3, 'starts at the corner');
  for (let i = 0; i < 50; i++) {
    const L = sb.panelLook(r);
    assert.ok(Math.abs(L.tilt) <= 0.006 && L.width >= 6 && L.width <= 9 && L.shadow >= 6 && L.shadow <= 10);
  }
});
