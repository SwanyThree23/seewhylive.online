'use strict';
// Discover cards: the badge says who can watch (free, followers, subscribers, or
// the entry price). Private rooms stay out of the list altogether.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('live room list carries access and price; private rooms still skipped', function() {
  var fn = idx.slice(idx.indexOf('function _roomAccess(roomId) {'), idx.indexOf("app.get('/api/rooms/live'"));
  assert.match(fn, /if \(roomPaywallMap\.has\(roomId\)\) return 'paid';/);
  assert.match(fn, /if \(subOnlyRooms\.has\(roomId\)\) return 'subscribers';/);
  assert.match(fn, /if \(followersGate\.isOn\(roomId\)\) return 'followers';/);
  assert.match(fn, /if \(roomPrivateMap\.has\(roomId\)\) return; \/\/ never expose private rooms/);
  assert.match(fn, /access: +_roomAccess\(roomId\)/);
  assert.match(fn, /priceCents: roomPaywallMap\.has\(roomId\) \? \(Math\.floor\(/);
});

test('badge text', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'DiscoverTab.jsx'), 'utf8');
  var body = src.slice(src.indexOf('export var accessLabel'), src.indexOf('};', src.indexOf('export var accessLabel')) + 2);
  var accessLabel = new Function(body.replace('export var accessLabel =', 'return') )();
  assert.strictEqual(accessLabel('paid', 499), '$4.99');
  assert.strictEqual(accessLabel('paid', 0), 'paid');
  assert.strictEqual(accessLabel('subscribers'), 'subscribers');
  assert.strictEqual(accessLabel('followers'), 'followers');
  assert.strictEqual(accessLabel(undefined), 'free');
});
