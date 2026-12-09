'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var hc = require('../lib/hostControls');

var G = '11111111-2222-4333-8444-555555555555';

test('targets: user UUIDs and WHIP feed ids only', function() {
  assert.ok(hc.isTargetId(G));
  assert.ok(hc.isTargetId('whip-0123456789'));
  assert.ok(!hc.isTargetId('whip-xyz'));
  assert.ok(!hc.isTargetId('anon-' + G));
  assert.ok(!hc.isTargetId(''));
  assert.ok(!hc.isTargetId(null));
  assert.ok(hc.isWhipFeed('whip-0123456789') && !hc.isWhipFeed(G));
});

test('only host roles control', function() {
  ['host', 'cohost', 'owner', 'admin'].forEach(function(r) { assert.ok(hc.canControl(r), r); });
  ['guest', 'viewer', undefined, '__proto__'].forEach(function(r) { assert.ok(!hc.canControl(r), String(r)); });
});

test('host mute is per room and survives until lifted or forgotten', function() {
  var room = {};
  assert.ok(!hc.isHostMuted(room, G));
  assert.ok(!hc.isHostMuted(null, G));
  hc.setHostMuted(room, G, true);
  assert.ok(hc.isHostMuted(room, G));
  assert.ok(!hc.isHostMuted({}, G));
  hc.setHostMuted(room, G, false);
  assert.ok(!hc.isHostMuted(room, G));
  hc.setHostMuted(room, G, true);
  hc.setMixVolume(room, G, 0.4);
  hc.forget(room, G);
  assert.ok(!hc.isHostMuted(room, G));
  assert.deepStrictEqual(hc.mixVolumes(room), {});
});

test('mix volume clamps to 0..1 and drops the default', function() {
  assert.strictEqual(hc.clampVolume(0.555), 0.56);
  assert.strictEqual(hc.clampVolume(5), 1);
  assert.strictEqual(hc.clampVolume(-1), 0);
  assert.strictEqual(hc.clampVolume('0.3'), 0.3);
  assert.strictEqual(hc.clampVolume('loud'), null);
  assert.strictEqual(hc.clampVolume(Infinity), null);
  var room = {};
  hc.setMixVolume(room, G, 0.3);
  hc.setMixVolume(room, 'whip-0123456789', 0);
  assert.deepStrictEqual(hc.mixVolumes(room), { [G]: 0.3, 'whip-0123456789': 0 });
  hc.setMixVolume(room, G, 1);
  assert.deepStrictEqual(hc.mixVolumes(room), { 'whip-0123456789': 0 });
});

test('index.js enforces host mute server-side', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  // A muted guest's own resume is refused, and a new mic starts paused.
  assert.match(src, /_prInfo\.kind === 'audio' && hostControls\.isHostMuted\(rooms\.get\(roomId\), socket\.data\.guestId\)\) \{\s*socket\.emit\('host-mute-locked'[^]*?return;\s*\}\s*mediasoup\.resumeProducer\(producerId\)/);
  assert.match(src, /kind === 'audio' && hostControls\.isHostMuted\(rooms\.get\(roomId\), guestId\)\) \{\s*mediasoup\.pauseProducer\(producerId\)/);
  // Mute touches audio only; unmute never resumes a person's mic for them.
  var helper = src.slice(src.indexOf('function _hostMuteAudio'), src.indexOf('function _canHostMute'));
  assert.match(helper, /info\.kind !== 'audio'/);
  assert.match(helper, /else if \(hostControls\.isWhipFeed\(guestId\)\) \{\s*mediasoup\.resumeProducer/);
  // Mix volumes go to host-role sockets, not the whole room.
  var emit = src.slice(src.indexOf('function _emitMixVolumes'), src.indexOf('// Every 5 s, send hosts'));
  assert.match(emit, /hostControls\.canControl\(g\.role\)\) io\.to\(sid\)\.emit\('mix-volumes'/);
  assert.doesNotMatch(emit, /io\.to\(roomId\)/);
});
