'use strict';
// frontend/src/components/justEnded.js: which replay Discover features after
// a broadcast ends, and how the card formats it.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/components/justEnded.js')).href);

const NOW = Date.parse('2026-12-13T20:00:00Z');
const v = (o) => Object.assign({ id: 'v', playback_url: 'https://x.supabase.co/storage/v1/object/public/vods/t/a.mp4', stream_id: 'r1', duration_seconds: 152, created_at: '2026-12-13T18:00:00Z' }, o);

test('pickJustEnded: newest playable public replay from the last 72 hours', async () => {
  const { pickJustEnded } = await load();
  assert.strictEqual(pickJustEnded([], NOW), null);
  assert.strictEqual(pickJustEnded(null, NOW), null);
  const pick = pickJustEnded([v({ id: 'old', created_at: '2026-12-13T10:00:00Z' }), v({ id: 'new' }), v({ id: 'stale', created_at: '2026-12-09T10:00:00Z' })], NOW);
  assert.strictEqual(pick.id, 'new');
  assert.strictEqual(pickJustEnded([v({ created_at: '2026-12-10T19:00:00Z' })], NOW), null, 'older than 72h');
  assert.strictEqual(pickJustEnded([v({ playback_url: null })], NOW), null, 'nothing to play');
  assert.strictEqual(pickJustEnded([v({ playback_url: 'http://insecure/a.mp4' })], NOW), null, 'https only');
  assert.strictEqual(pickJustEnded([v({ duration_seconds: 0 })], NOW), null, 'still recording');
  assert.strictEqual(pickJustEnded([v({ stream_id: '' })], NOW), null);
});

test('card formatting', async () => {
  const { fmtLength, fmtCount, windowOf, whenText, replayLink } = await load();
  assert.strictEqual(fmtLength(152), '2:32');
  assert.strictEqual(fmtLength(3725), '1:02:05');
  assert.strictEqual(fmtCount(269), '269');
  assert.strictEqual(fmtCount(1530), '1.5K');
  assert.deepStrictEqual(windowOf(v()), { from: Date.parse('2026-12-13T18:00:00Z') / 1000, to: Date.parse('2026-12-13T18:00:00Z') / 1000 + 152 });
  assert.strictEqual(whenText('2026-12-13T12:00:00', Date.parse('2026-12-13T20:00:00')), 'Today');
  assert.strictEqual(whenText('2026-12-12T12:00:00', Date.parse('2026-12-13T20:00:00')), 'Yesterday');
  assert.strictEqual(replayLink('https://seewhylive.online', v({ id: 'a b' })), 'https://seewhylive.online/?vod=a%20b');
});
