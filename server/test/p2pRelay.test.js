'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var p2p = require('../lib/p2pRelay');

function room() { var r = {}; p2p.enable(r); return r; }
var ALLOW = { canReceive: function() { return true; }, onStage: function() { return true; }, relay: false, env: {} };

test('publish, producers, unpublish', function() {
  var r = room();
  var added = p2p.publish(r, 'sA', 'uA', ['video', 'audio', 'bogus']);
  assert.deepStrictEqual(added.map(function(p) { return p.producerId; }), ['p2p:sA:video', 'p2p:sA:audio']);
  assert.strictEqual(p2p.publish(r, 'sA', 'uA', ['video']).length, 0, 'no duplicates');
  assert.strictEqual(p2p.producers(r).length, 2);
  assert.strictEqual(p2p.producers(r)[0].guestId, 'uA');
  assert.deepStrictEqual(p2p.unpublish(r, 'sA', ['audio']), ['p2p:sA:audio']);
  assert.deepStrictEqual(p2p.unpublish(r, 'sA'), ['p2p:sA:video']);
  assert.strictEqual(p2p.producers(r).length, 0);
});

test('want: rules, privacy, cap; signalling only within allowed pairs', function() {
  var r = room();
  p2p.publish(r, 'cam', 'uCam', ['video']);
  assert.strictEqual(p2p.want(r, 'w1', 'p2p:cam:audio', ALLOW).error, 'gone');
  assert.strictEqual(p2p.want(r, 'w1', 'nope', ALLOW).error, 'bad-id');
  assert.strictEqual(p2p.want(r, 'cam', 'p2p:cam:video', ALLOW).error, 'self');
  assert.strictEqual(p2p.want(r, 'w1', 'p2p:cam:video', Object.assign({}, ALLOW, { canReceive: function() { return false; } })).error, 'forbidden');
  // a viewer (not on camera) needs a relay unless direct is allowed
  var viewer = Object.assign({}, ALLOW, { onStage: function(sid) { return sid === 'cam'; } });
  assert.strictEqual(p2p.want(r, 'w1', 'p2p:cam:video', viewer).error, 'relay-needed');
  var viaRelay = p2p.want(r, 'w1', 'p2p:cam:video', Object.assign({}, viewer, { relay: true }));
  assert.ok(viaRelay.ok); assert.strictEqual(viaRelay.relay, true, 'a viewer pair goes through TURN');
  var onStageRelay = p2p.want(r, 'w9', 'p2p:cam:video', Object.assign({}, ALLOW, { relay: true }));
  assert.strictEqual(onStageRelay.relay, false, 'people on camera together connect directly');
  p2p.dropSubscribers(r, ['w9']);
  assert.ok(p2p.want(r, 'w2', 'p2p:cam:video', Object.assign({}, viewer, { env: { P2P_ALLOW_DIRECT: '1' } })).ok);
  // signalling: only the pair, only small messages
  assert.ok(p2p.maySignal(r, 'cam', 'w1', { r: 'pub', sdp: 'x' }));
  assert.ok(p2p.maySignal(r, 'w1', 'cam', { r: 'sub', sdp: 'x' }));
  assert.strictEqual(p2p.maySignal(r, 'w1', 'w2', { r: 'sub' }), false);
  assert.strictEqual(p2p.maySignal(r, 'cam', 'w1', { big: 'x'.repeat(p2p.MAX_SIGNAL_BYTES) }), false);
  // cap per camera
  var env = { P2P_MAX_PEERS: '3' };
  assert.ok(p2p.want(r, 'w3', 'p2p:cam:video', Object.assign({}, ALLOW, { env: env })).ok);
  assert.strictEqual(p2p.want(r, 'w4', 'p2p:cam:video', Object.assign({}, ALLOW, { env: env })).error, 'full');
  assert.ok(p2p.want(r, 'w1', 'p2p:cam:video', Object.assign({}, ALLOW, { env: env })).ok, 'an existing pair may ask again');
  // a viewer leaving the stage view (show ended)
  var cut = p2p.dropSubscribers(r, ['w1']);
  assert.deepStrictEqual(cut, [{ pubSid: 'cam', subSid: 'w1' }]);
  assert.strictEqual(p2p.maySignal(r, 'cam', 'w1', { r: 'pub' }), false);
  // the camera leaving
  var f = p2p.forgetSocket(r, 'cam');
  assert.deepStrictEqual(f.removed, ['p2p:cam:video']);
  assert.deepStrictEqual(f.peers.sort(), ['w2', 'w3']);
  // not in direct mode: nothing
  assert.strictEqual(p2p.want({}, 'w1', 'p2p:cam:video', ALLOW).error, 'not-direct');
});

test('index.js: media server failure falls back to direct mode; handlers are gated', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /logger\.error\('\[join-room\] mediasoup setup failed: ' \+ err\.message\);\s*if \(!socket\.connected\) return;\s*_p2pJoin\('media server: ' \+ err\.message\);/);
  assert.match(src, /logger\.warn\('\[join-room\] viewer router setup error: ' \+ err\.message\);\s*if \(!socket\.connected\) return;\s*_p2pJoin\(/);
  assert.match(src, /if \(p2pRelay\.forced\(process\.env\) \|\| p2pRelay\.isP2P\(room\)\) \{ _p2pJoin\(/);
  var pub = src.slice(src.indexOf("socket.on('p2p:publish'"), src.indexOf("socket.on('p2p:unpublish'"));
  assert.match(pub, /if \(!g \|\| g\.role === 'viewer' \|\| socket\.data\.producer\) return cb\(\{ error: 'forbidden' \}\);/);
  var sig = src.slice(src.indexOf("socket.on('p2p:signal'"), src.indexOf("socket.on('p2p:signal'") + 600);
  assert.match(sig, /peer\.data\.roomId !== socket\.data\.roomId/);
  assert.match(sig, /p2pRelay\.maySignal\(room, socket\.id, data\.to, data\.data\)/);
  var want = src.slice(src.indexOf("socket.on('p2p:want'"), src.indexOf("socket.on('p2p:signal'"));
  assert.match(want, /backstage\.canReceive\(room, sid, uid\)/);
  assert.match(src, /if \(p2pRelay\.isP2P\(room\)\) io\.to\(roomId\)\.emit\('p2p:reset'\);/);
});

test('a media worker dying mid-show moves its rooms (new worker, else direct mode)', function() {
  var ms = fs.readFileSync(path.join(__dirname, '..', 'mediasoup.js'), 'utf8');
  assert.match(ms, /if \(lostRooms\.length\) \{\s*roomsLostHandlers\.forEach/);
  // The lost rooms are found before their routers are forgotten.
  assert.ok(ms.indexOf('var lostRooms') < ms.indexOf('delete routers[rmId]'));
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var h = src.slice(src.indexOf('mediasoup.onRoomsLost('), src.indexOf('mediasoup.onRoomsLost(') + 900);
  assert.match(h, /io\.to\(roomId\)\.emit\('media-mode', \{ mode: 'sfu', reset: true \}\)/);
  assert.match(h, /p2pRelay\.enable\(room\);[\s\S]*io\.to\(roomId\)\.emit\('media-mode', \{ mode: 'p2p' \}\)/);
});

test('a reload within the reconnect grace gets the held seat back (not more)', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var i = src.indexOf('// Back within the reconnect grace after a page reload');
  var blk = src.slice(i, i + 700);
  assert.match(blk, /if \(role === 'viewer' && socket\.data\.decoded && guestId/);
  assert.match(blk, /_held\.role === 'guest'\) role = 'guest'/);
  assert.match(blk, /_held\.role === 'cohost' && _heldRoom\.cohostIds && _heldRoom\.cohostIds\.has\(guestId\)\) role = 'cohost'/);
  assert.doesNotMatch(blk, /'host'/);
  // ...and before the age check, which still applies.
  assert.ok(i < src.indexOf('// Age assurance: 18+ to watch, 21+ to go on camera'));
});
