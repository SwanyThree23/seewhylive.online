'use strict';
// AURA as a talking AI co-host: wake word, pause before answering, barge-in,
// echo of its own voice, limits, AI label, and never free models.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var cohost = require('../lib/auraCohost');

function rig(reply) {
  var t = 1000000;
  var timers = [];
  var events = [];
  var calls = [];
  var c = cohost.create({
    now: function() { return t; },
    setTimer: function(fn, ms) { var h = { fn: fn, at: t + ms }; timers.push(h); return h; },
    clearTimer: function(h) { var i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1); },
    emit: function(room, ev, p) { events.push({ room: room, ev: ev, p: p }); },
    llm: { messages: { create: function(params) { calls.push(params); return Promise.resolve({ content: [{ text: typeof reply === 'function' ? reply(params) : reply }] }); } } }
  });
  return {
    c: c, events: events, calls: calls,
    advance: async function(ms) {
      t += ms;
      var due = timers.filter(function(h) { return h.at <= t; });
      timers = timers.filter(function(h) { return h.at > t; });
      for (var i = 0; i < due.length; i++) await due[i].fn();
      await new Promise(function(r) { setImmediate(r); });
    },
    said: function() { return events.filter(function(e) { return e.ev === 'aura-cohost:say'; }); }
  };
}

test('off by default: captions do nothing', async function() {
  var r = rig('hi');
  assert.deepStrictEqual(r.c.onCaption('room1', { text: 'aura what time is it' }), { used: false });
  await r.advance(5000);
  assert.strictEqual(r.calls.length, 0);
});

test('answers after the wake word and a pause, labelled as AI', async function() {
  var r = rig('Hey! Great to be here with you all.');
  r.c.enable('room1', { mode: 'kind' });
  r.c.onCaption('room1', { text: 'Aura, say hi to everyone', who: 'Sam' });
  await r.advance(500);
  assert.strictEqual(r.calls.length, 0, 'waits for the pause');
  await r.advance(800);
  assert.strictEqual(r.calls.length, 1);
  assert.strictEqual(r.calls[0].allowFree, false, 'speech never goes to free models');
  assert.match(r.calls[0].messages[0].content, /Sam: Aura, say hi to everyone/);
  assert.match(r.calls[0].system, /AI co-host/);
  var s = r.said();
  assert.strictEqual(s.length, 1);
  assert.strictEqual(s[0].p.ai, true);
  assert.strictEqual(s[0].p.text, 'Hey! Great to be here with you all.');
  assert.ok(s[0].p.durationMs >= 1500);
});

test('more talking before the pause pushes the answer back', async function() {
  var r = rig('Sure.');
  r.c.enable('room1', {});
  r.c.onCaption('room1', { text: 'aura can you help' });
  await r.advance(1000);
  r.c.onCaption('room1', { text: 'with the next song title' });
  await r.advance(1000);
  assert.strictEqual(r.calls.length, 0);
  await r.advance(300);
  assert.strictEqual(r.calls.length, 1);
  assert.match(r.calls[0].messages[0].content, /next song title/);
});

test('no wake word, no answer', async function() {
  var r = rig('x');
  r.c.enable('room1', {});
  r.c.onCaption('room1', { text: 'welcome back everybody' });
  await r.advance(5000);
  assert.strictEqual(r.calls.length, 0);
});

test('a person talking over AURA stops it; its own voice coming back does not', async function() {
  var r = rig('Thanks for asking, tonight we talk about the new album release.');
  r.c.enable('room1', {});
  r.c.onCaption('room1', { text: 'aura what is tonight about' });
  await r.advance(1300);
  assert.strictEqual(r.said().length, 1);
  var echo = r.c.onCaption('room1', { text: 'tonight we talk about the new album release' });
  assert.strictEqual(echo.echo, true);
  assert.ok(!r.events.some(function(e) { return e.ev === 'aura-cohost:stop'; }), 'echo is not an interruption');
  var cut = r.c.onCaption('room1', { text: 'okay hold on one second' });
  assert.strictEqual(cut.interrupted, true);
  var stop = r.events.filter(function(e) { return e.ev === 'aura-cohost:stop'; });
  assert.strictEqual(stop.length, 1);
  assert.strictEqual(stop[0].p.reason, 'interrupted');
});

test('waits between answers and rests at the hourly cap', async function() {
  var r = rig('ok');
  r.c.enable('room1', {});
  r.c.onCaption('room1', { text: 'aura one' });
  await r.advance(1300);
  r.c.onCaption('room1', { text: 'aura two' });
  await r.advance(1300);
  assert.strictEqual(r.calls.length, 1, 'too soon');
  await r.advance(6000);
  assert.strictEqual(r.calls.length, 2, 'answered once the gap passed');
  for (var i = 0; i < 40; i++) { r.c.onCaption('room1', { text: 'aura again ' + i }); await r.advance(7000); }
  assert.strictEqual(r.calls.length, 30, 'no more than 30 an hour');
  assert.ok(r.events.some(function(e) { return e.ev === 'aura-cohost:resting'; }));
});

test('switching off stops it and drops a reply still thinking', async function() {
  var resolve;
  var r = rig('x');
  r.c.enable('room1', {});
  r.calls.length = 0;
  var c2 = cohost.create({
    now: Date.now, setTimer: function(fn) { fn(); return 1; }, clearTimer: function() {},
    emit: function(room, ev, p) { r.events.push({ ev: ev, p: p }); },
    llm: { messages: { create: function() { return new Promise(function(res) { resolve = res; }); } } }
  });
  c2.enable('r2', {});
  c2.onCaption('r2', { text: 'aura hello' });
  await new Promise(function(res) { setImmediate(res); });
  assert.strictEqual(typeof resolve, 'function', 'AI asked');
  c2.disable('r2');
  resolve({ content: [{ text: 'too late' }] });
  await new Promise(function(res) { setImmediate(res); });
  assert.ok(!r.events.some(function(e) { return e.ev === 'aura-cohost:say' && e.p.text === 'too late'; }));
  assert.deepStrictEqual(c2.state('r2'), { on: false });
});

test('long replies are cut at a sentence and links removed', function() {
  var t = cohost.tidy('See https://x.example now. ' + 'This is a long sentence that keeps going. '.repeat(10));
  assert.ok(t.length <= 241);
  assert.doesNotMatch(t, /https?:/);
  assert.match(t, /[.!?…]$/);
});

test('the server wires it: host-only switch, captions feed it, rooms switch it off', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var at = src.indexOf("socket.on('aura-cohost:set'");
  assert.ok(at > 0);
  assert.match(src.slice(at, at + 700), /socket\.data\.role !== 'host'/);
  assert.match(src, /auraCohost\.onCaption\(roomId/);
  assert.strictEqual((src.match(/auraCohost\.disable\(roomId\)/g) || []).length >= 2, true);
});

test('lines meant only for AURA never reach captions or the transcript', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var at = src.indexOf("socket.on('stream-caption'");
  var body = src.slice(at, at + 1600);
  assert.match(body, /socket\.data\.role !== 'host' && socket\.data\.role !== 'cohost'/, 'only people on camera');
  var only = body.indexOf('if (data.cohostOnly) return;');
  assert.ok(only > 0 && only < body.indexOf('captionLog.add('), 'returns before the caption log');
  var page = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(page, /if \(!isLive \|\| role !== 'host'\) \{ socket\.emit\('stream-caption', \{[^}]*cohostOnly: true/, 'co-hosts send AURA-only lines');
});

test('chat: @aura questions are answered at once, per-person limit, crew exempt, never free models', async function() {
  var lib = require('../lib/auraCohost');
  assert.strictEqual(lib.chatQuestion('@aura what song is this?'), 'what song is this?');
  assert.strictEqual(lib.chatQuestion('hey aura, who won?'), 'who won?');
  assert.strictEqual(lib.chatQuestion('the aura in here is great'), null);
  assert.strictEqual(lib.chatQuestion('@aura'), null);
  var t = 1000000, timers = [], calls = [], said = [];
  var c = lib.create({
    now: function() { return t; },
    setTimer: function(fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; },
    clearTimer: function() {},
    emit: function(r, ev, p) { if (ev === 'aura-cohost:say') said.push(p.text); },
    llm: { messages: { create: function(p) { calls.push(p); return Promise.resolve({ content: [{ text: 'Hi Ava.' }] }); } } },
  });
  assert.strictEqual(c.onChat('r', { text: '@aura hi', who: 'Ava', userId: 'u1' }).reason, 'off');
  c.enable('r', {});
  assert.strictEqual(c.onChat('r', { text: 'just chatting', who: 'Ava', userId: 'u1' }).reason, 'not_addressed');
  assert.ok(c.onChat('r', { text: '@aura hi there', who: 'Ava', userId: 'u1' }).used);
  assert.ok(timers[timers.length - 1].ms < 1000, 'no pause wait for chat');
  await timers[timers.length - 1].fn();
  await new Promise(function(r) { setImmediate(r); });
  assert.deepStrictEqual(said, ['Hi Ava.']);
  assert.strictEqual(calls[0].allowFree, false);
  assert.match(calls[0].messages[0].content, /Ava \(in chat\): hi there/);
  t += 5000;
  assert.strictEqual(c.onChat('r', { text: '@aura again', who: 'Ava', userId: 'u1' }).reason, 'slow_down');
  assert.ok(c.onChat('r', { text: '@aura from the host', who: 'Hana', userId: 'h', crew: true }).used);
  t += lib.CHAT_USER_GAP_MS;
  assert.ok(c.onChat('r', { text: '@aura ok now', who: 'Ava', userId: 'u1' }).used);
});

test('index.js passes signed-in chat to the co-host', function() {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /if \(auraCohost\.isOn\(roomId\) && stageQueue\.isUserId\(String\(socket\.data\.userId \|\| ''\)\)\) \{\n\s+auraCohost\.onChat\(/);
});
