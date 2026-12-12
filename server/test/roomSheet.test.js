'use strict';
// Live room phone sheet: where a drag lands, and how it is wired.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var modP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'sheetSnap.js')).href);

test('a slow release lands on the nearest height', async function() {
  var m = await modP;
  assert.deepStrictEqual(m.SNAPS, [0.32, 0.55, 0.9]);
  assert.strictEqual(m.snapFor(0.4, 0), 0.32);
  assert.strictEqual(m.snapFor(0.5, 0), 0.55);
  assert.strictEqual(m.snapFor(0.8, 0), 0.9);
  assert.strictEqual(m.snapFor(0.25, 0), 0.32);
});

test('dragging low or flicking down hard closes; flicks step one height', async function() {
  var m = await modP;
  assert.strictEqual(m.snapFor(0.15, 0), 0, 'dragged almost off');
  assert.strictEqual(m.snapFor(0.45, -2.5), 0, 'hard flick down from below half');
  assert.strictEqual(m.snapFor(0.33, 1.2), 0.55, 'flick up from peek');
  assert.strictEqual(m.snapFor(0.56, 1.2), 0.9, 'flick up from half');
  assert.strictEqual(m.snapFor(0.9, 1.2), 0.9, 'already full');
  assert.strictEqual(m.snapFor(0.85, -1.2), 0.55, 'flick down from full');
  assert.strictEqual(m.snapFor(0.3, -1.2), 0, 'flick down from peek closes');
  assert.strictEqual(m.clampFrac(2), 0.94);
  assert.strictEqual(m.clampFrac(-1), 0.08);
});

test('live room: phone sheet wiring keeps the desktop panel as it was', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  var panel = src.slice(src.indexOf('data-testid="chat-panel"'), src.indexOf('{/* Chat header */}'));
  assert.match(panel, /height: isPhone \? .*sheet\.frac.* : '52%'/);
  assert.match(panel, /\{isPhone && <SheetGrip/);
  assert.match(panel, /role !== 'host' && role !== 'cohost' && <SheetTabs/, 'the crew has no Support tab');
  ['setShowSuperChatSheet(true)', 'setShowTTSSheet(true)', 'setShowSubModal(true)'].forEach(function(s) { assert.ok(panel.includes(s), s); });
  var p = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'sheetSnap.js'), 'utf8');
  assert.match(p, /PHONE_QUERY = '\(max-width: 640px\)'/);
  var c = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'RoomSheet.jsx'), 'utf8');
  assert.match(c, /touchAction: 'none'/, 'the grip owns the gesture, the page does not scroll');
});
