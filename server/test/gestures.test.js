'use strict';
// frontend/src/design/gestures.js: swipe between tools, flick-to-dismiss.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/design/gestures.js')).href);

test('swipe direction: long, quick, mostly sideways, away from the edges', async () => {
  const g = await load();
  const W = 390;
  assert.strictEqual(g.swipeDirection({ dx: -120, dy: 10, ms: 200, startX: 300, width: W }), 1, 'left swipe = next');
  assert.strictEqual(g.swipeDirection({ dx: 120, dy: -20, ms: 200, startX: 100, width: W }), -1, 'right swipe = previous');
  assert.strictEqual(g.swipeDirection({ dx: -50, dy: 0, ms: 100, startX: 300, width: W }), 0, 'too short');
  assert.strictEqual(g.swipeDirection({ dx: -150, dy: 120, ms: 200, startX: 300, width: W }), 0, 'a scroll, not a swipe');
  assert.strictEqual(g.swipeDirection({ dx: -150, dy: 0, ms: 1200, startX: 300, width: W }), 0, 'too slow');
  assert.strictEqual(g.swipeDirection({ dx: 150, dy: 0, ms: 200, startX: 10, width: W }), 0, 'edge: the OS back gesture');
  assert.strictEqual(g.swipeDirection({ dx: -150, dy: 0, ms: 200, startX: W - 5, width: W }), 0, 'right edge');
  assert.strictEqual(g.swipeDirection(null), 0);
});

test('neighbor tab stops at the ends', async () => {
  const g = await load();
  const tabs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.strictEqual(g.neighborTab(tabs, 'b', 1), 'c');
  assert.strictEqual(g.neighborTab(tabs, 'b', -1), 'a');
  assert.strictEqual(g.neighborTab(tabs, 'c', 1), null);
  assert.strictEqual(g.neighborTab(tabs, 'a', -1), null);
  assert.strictEqual(g.neighborTab(tabs, 'zz', 1), null);
});

test('mini player: flick or drag down dismisses, up never does', async () => {
  const g = await load();
  assert.strictEqual(g.shouldDismiss(80, 600), true, 'long drag');
  assert.strictEqual(g.shouldDismiss(30, 40), true, 'quick flick');
  assert.strictEqual(g.shouldDismiss(30, 400), false, 'slow short drag springs back');
  assert.strictEqual(g.shouldDismiss(10, 5), false, 'a tap wobble');
  assert.strictEqual(g.shouldDismiss(-90, 50), false, 'upward');
  assert.strictEqual(g.dragOffset(40), 40);
  assert.strictEqual(g.dragOffset(-200), -12, 'barely moves up');
});

test('mini player and swipes are wired into the app', () => {
  const fs = require('fs');
  const app = fs.readFileSync(path.join(__dirname, '../../frontend/src/App.jsx'), 'utf8');
  assert.match(app, /onTouchStart=\{onTabTouchStart\} onTouchEnd=\{onTabTouchEnd\}/);
  assert.match(app, /<MiniAudioPlayer roomId=\{APP_ID\}/);
  assert.match(app, /role !== 'host' && role !== 'cohost' && miniAudioEnabled\(\)/, 'hosts never hear themselves back');
  const mini = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/MiniAudioPlayer.jsx'), 'utf8');
  assert.match(mini, /'\/hls\/live\/' \+ encodeURIComponent\(roomId\)/);
  assert.match(mini, /setRequestHeader\('Authorization'/, 'gated rooms: the token goes in a header, not the URL');
  assert.match(mini, /mediaSession/);
  const css = fs.readFileSync(path.join(__dirname, '../../frontend/src/styles/theme.css'), 'utf8');
  assert.match(css, /@media \(max-width: 360px\) \{\s*\.sw-subnav-pills \{ display: none !important; \}\s*\.sw-subnav-acc \{ display: block; \}/);
});
