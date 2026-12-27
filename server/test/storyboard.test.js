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
