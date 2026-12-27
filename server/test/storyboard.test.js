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
