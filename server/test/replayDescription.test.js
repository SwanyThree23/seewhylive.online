'use strict';
// frontend/src/replayDescription.js: chapter timestamps for a replay's post
// description, from peaks, clip moments and bookmarks.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/replayDescription.js')).href);

test('stamps', async () => {
  const { stamp } = await load();
  assert.strictEqual(stamp(0), '0:00');
  assert.strictEqual(stamp(65), '1:05');
  assert.strictEqual(stamp(3725), '1:02:05');
  assert.strictEqual(stamp(-4), '0:00');
});

test('chapters start at 0:00, stay 10 s apart, inside the video, clips win', async () => {
  const { chapterList } = await load();
  const ch = chapterList({
    duration: 1800,
    moments: [{ offset: 300, label: 'The big reveal' }, { offset: 5, label: 'too early' }, { offset: 2000, label: 'past the end' }],
    peaks: [{ offset: 304, kind: 'chat' }, { offset: 900, kind: 'gifts' }, { offset: 1200, kind: 'chat' }],
    bookmarks: [905, 1500],
  });
  assert.deepStrictEqual(ch, [
    { at: 0, label: 'Start' }, { at: 300, label: 'The big reveal' }, { at: 900, label: 'Gift rush' },
    { at: 1200, label: 'Chat goes off' }, { at: 1500, label: 'Bookmark' },
  ]);
  assert.strictEqual(chapterList({ duration: 99999, peaks: Array.from({ length: 60 }, (_, i) => ({ offset: 20 + i * 30, kind: 'chat' })) }).length, 20, 'capped');
});

test('description text: chapters or highlights, labels cleaned', async () => {
  const { buildDescription } = await load();
  const d = buildDescription({ title: 'Friday\nQ&A', host: 'Hana', duration: 3725, url: 'https://seewhylive.online/?vod=v1',
    moments: [{ offset: 60, label: 'Mic\u0000drop' }], peaks: [{ offset: 600, kind: 'gifts' }] });
  assert.strictEqual(d, [
    'Friday Q&A', '', 'The full replay of Hana’s live show (1:02:05) on SeeWhy LIVE.', 'Watch: https://seewhylive.online/?vod=v1',
    '', 'Chapters', '0:00 Start', '1:00 Mic drop', '10:00 Gift rush',
  ].join('\n'));
  const few = buildDescription({ title: '', duration: 600, peaks: [{ offset: 120, kind: 'chat' }] });
  assert.match(few, /^Live replay\n/);
  assert.match(few, /\nHighlights\n0:00 Start\n2:00 Chat goes off$/);
  assert.doesNotMatch(buildDescription({ title: 'x', duration: 600 }), /Chapters|Highlights/);
});
