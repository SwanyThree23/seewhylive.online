'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var load = function(f) { return import(path.join(__dirname, '..', '..', 'frontend', 'src', f)); };
var groups = { clips: 'grow', settings: 'account', billing: 'account', stage: 'create', leaderboard: 'earn', trivia: 'play' };
var groupOf = function(t) { return groups[t] ? { id: groups[t] } : null; };

test('each bottom tab keeps its own stack; re-tap resets to root', async function() {
  var n = await load('storeNav.js');
  var s = n.initial('discover', groupOf);
  s = n.go(s, 'clips', groupOf);
  assert.deepStrictEqual([n.top(s), n.depth(s)], ['clips', 2]);
  s = n.go(s, 'settings', groupOf);                 // Account screen: Profile tab
  assert.strictEqual(s.current, 'profile');
  assert.deepStrictEqual(s.stacks.profile, ['profile', 'settings']);
  s = n.select(s, 'discover');                       // back to Home: still on Clips
  assert.strictEqual(n.top(s), 'clips');
  s = n.select(s, 'discover');                       // tap again: root
  assert.deepStrictEqual([n.top(s), n.depth(s)], ['discover', 1]);
  s = n.select(s, 'profile');
  assert.strictEqual(n.top(s), 'settings');          // Profile kept its stack
});

test('back pops only the current stack; root stays', async function() {
  var n = await load('storeNav.js');
  var s = n.initial('room', groupOf);
  s = n.go(s, 'stage', groupOf);
  s = n.back(s); assert.strictEqual(n.top(s), 'room');
  s = n.back(s); assert.strictEqual(n.top(s), 'room');
});

test('opening a screen already in the stack goes back to it; deep link starts under its root', async function() {
  var n = await load('storeNav.js');
  var s = n.initial('trivia', groupOf);
  assert.deepStrictEqual(s.stacks.discover, ['discover', 'trivia']);
  s = n.go(s, 'clips', groupOf);
  s = n.go(s, 'trivia', groupOf);
  assert.deepStrictEqual(s.stacks.discover, ['discover', 'trivia']);
  s = n.go(s, 'money', groupOf);
  assert.deepStrictEqual([s.current, n.top(s)], ['money', 'money']);
  for (var i = 0; i < 30; i++) s = n.go(s, i % 2 ? 'leaderboard' : 'x' + i, function(t) { return t === 'leaderboard' ? { id: 'earn' } : { id: 'earn' }; });
  assert.ok(s.stacks.money.length <= 20);
  assert.strictEqual(s.stacks.money[0], 'money');
});

test('urlFor keeps other params; room is the bare page', async function() {
  var n = await load('storeNav.js');
  assert.strictEqual(n.urlFor('clips', { pathname: '/', search: '?invite=abc' }), '/?invite=abc&tab=clips');
  assert.strictEqual(n.urlFor('room', { pathname: '/', search: '?tab=clips&invite=abc' }), '/?invite=abc');
});

test('store detection: Capacitor, user agent, preview flag; plain browsers are not the app', async function() {
  var a = await load('storeApp.js');
  var ss = function(v) { var m = { sw_app_preview: v }; return { getItem: function(k) { return m[k] || null; }, setItem: function(k, x) { m[k] = x; } }; };
  var base = function(o) { return Object.assign({ navigator: { userAgent: 'Mozilla/5.0 (iPhone) Safari' }, location: { search: '' }, sessionStorage: ss(null) }, o); };
  assert.strictEqual(a.detectStoreApp(base({})), false);
  assert.strictEqual(a.detectStoreApp(base({ Capacitor: { isNativePlatform: function() { return true; } } })), true);
  assert.strictEqual(a.detectStoreApp(base({ Capacitor: { isNativePlatform: function() { return false; } } })), false);
  assert.strictEqual(a.detectStoreApp(base({ navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) SeeWhyApp/1.0' } })), true);
  assert.strictEqual(a.detectStoreApp(base({ location: { search: '?app=store' } })), true);
  var w = base({ location: { search: '?app=store' } }); a.detectStoreApp(w);
  w.location.search = '?app=web'; assert.strictEqual(a.detectStoreApp(w), false);
});
