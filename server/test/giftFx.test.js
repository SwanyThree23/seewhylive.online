'use strict';
// Stage gift animations: tiers, combos, a bounded queue that keeps big gifts.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var modP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'giftFx.js')).href);

function clock() { var t = 1e6; var f = function() { return t; }; f.add = function(ms) { t += ms; }; return f; }
function g(from, emoji, cents) { return { id: from + emoji + cents, fromUser: from, emoji: emoji, name: 'Rose', valueCents: cents }; }

test('tiers by value', async function() {
  var m = await modP;
  assert.deepStrictEqual([0, 499, 500, 1999, 2000, 'x'].map(m.giftTier), ['small', 'small', 'medium', 'medium', 'big', 'small']);
});

test('payload is cleaned; the server field is fromUser', async function() {
  var m = await modP;
  var b = m.toBurst({ id: 'a', fromUser: 'Sam\u0007 ', emoji: '🌹', name: 'Rose', valueCents: 250.7 }, 5);
  assert.deepStrictEqual([b.from, b.emoji, b.name, b.valueCents, b.tier, b.count], ['Sam', '🌹', 'Rose', 250, 'small', 1]);
  var d = m.toBurst({}, 5);
  assert.deepStrictEqual([d.from, d.emoji, d.name], ['Someone', '🎁', 'a gift']);
  assert.strictEqual(m.burstLabel(Object.assign(b, { count: 3 })), 'Sam sent 🌹 Rose ×3');
});

test('repeats from the same fan fold into ×N and can grow the tier', async function() {
  var m = await modP;
  var now = clock();
  var q = m.createGiftQueue({ now: now });
  assert.strictEqual(q.push(g('Sam', '🌹', 300)), 'queued');
  assert.strictEqual(q.next().from, 'Sam');
  now.add(1000);
  assert.strictEqual(q.push(g('Sam', '🌹', 300)), 'combo');
  assert.strictEqual(q.playing().count, 2);
  assert.strictEqual(q.playing().tier, 'medium', '$6 together');
  assert.strictEqual(q.push(g('Ana', '🌹', 300)), 'queued', 'another fan waits their turn');
  assert.strictEqual(q.push(g('Ana', '🌹', 300)), 'combo', 'folds into the waiting one');
  assert.strictEqual(q.size(), 1);
  now.add(20000);
  assert.strictEqual(q.push(g('Sam', '🌹', 300)), 'queued', 'too late to combo with the playing one');
});

test('a gift storm is bounded; big gifts push out small ones', async function() {
  var m = await modP;
  var q = m.createGiftQueue({ now: clock() });
  for (var i = 0; i < m.MAX_QUEUE; i++) q.push(g('fan' + i, '🎈', 100));
  assert.strictEqual(q.size(), m.MAX_QUEUE);
  assert.strictEqual(q.push(g('late', '🎈', 100)), 'dropped');
  assert.strictEqual(q.push(g('whale', '💎', 5000)), 'queued');
  assert.strictEqual(q.size(), m.MAX_QUEUE);
  var seen = [];
  var b;
  while ((b = q.next())) seen.push(b.from);
  assert.ok(!seen.includes('fan0') && seen.includes('whale'));
  assert.strictEqual(q.playing(), null);
});

test('live room: every gift reaches the stage, and the log names the sender', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  var h = src.slice(src.indexOf("socket.on('gift-received'"), src.indexOf("socket.on('power-play'"));
  assert.match(h, /emitGift\(gift\)/);
  assert.match(h, /gift\.fromUser \|\| gift\.fromUsername/);
  assert.match(src, /<GiftBurst \/>\n\s*\{\/\* Stage tint overlay \*\/\}/);
  var c = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'GiftBurst.jsx'), 'utf8');
  assert.match(c, /pointerEvents: 'none'/);
  assert.match(c, /prefers-reduced-motion: reduce/);
});
