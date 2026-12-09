'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ws = require('../lib/wrapScreen');

test('publicWrap carries no money or gifter fields', function() {
  var out = ws.publicWrap({ roomId: 'r1', ts: 5, hostName: 'Nelson', title: 'Party', chatCount: 12, peakViewers: 40,
    threadAvailable: true, sessionRevenueCents: 9999, topGifters: [{ name: 'x' }] });
  assert.deepStrictEqual(Object.keys(out).sort(),
    ['chatCount', 'hostName', 'peakViewers', 'recap', 'roomId', 'threadAvailable', 'title', 'ts']);
  assert.strictEqual(out.recap, false);
  assert.strictEqual(out.threadAvailable, true);
});

test('isRoomId rejects junk', function() {
  assert.ok(ws.isRoomId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
  assert.ok(!ws.isRoomId('../etc'));
  assert.ok(!ws.isRoomId(''));
  assert.ok(!ws.isRoomId('x'.repeat(65)));
});

test('publicThread maps rows and drops user ids', function() {
  var out = ws.publicThread({ host_name: 'H', title: 'T', ended_at: 9 },
    [{ id: 'p', author_name: 'H', body: 'thanks all', created_at: 8, author_id: 'secret' }],
    [{ id: 1, username: 'u', message: 'hi', ts: 7, user_id: 'secret' }]);
  assert.strictEqual(out.hostName, 'H');
  assert.deepStrictEqual(out.announcements, [{ id: 'p', author: 'H', body: 'thanks all', ts: 8 }]);
  assert.deepStrictEqual(out.messages, [{ id: 1, user: 'u', text: 'hi', ts: 7 }]);
  assert.doesNotMatch(JSON.stringify(out), /secret/);
});

test('index.js: revenue recap goes to host sockets only; thread endpoint respects privacy', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /var wrapScreen = require\('\.\/lib\/wrapScreen'\);/);
  assert.ok(src.indexOf("var wrapScreen = require") < src.indexOf('wrapScreen.publicWrap('), 'wrapScreen required before use');
  var end = src.slice(src.indexOf('var _rcHostSids'));
  end = end.slice(0, end.indexOf('// Fire outbound webhooks for room.ended'));
  assert.match(end, /io\.to\(roomId\)\.except\(_rcHostSids\)\.emit\('broadcast-ended', wrapScreen\.publicWrap\(/);
  var publicPart = end.slice(end.indexOf('.except('), end.indexOf('_rcHostSids.forEach'));
  assert.doesNotMatch(publicPart, /sessionRevenueCents|topGifters/);
  assert.match(end, /_rcHostSids\.forEach[\s\S]*recap: true[\s\S]*sessionRevenueCents/);
  assert.doesNotMatch(src, /io\.to\(roomId\)\.emit\('broadcast-ended'/);

  var route = src.slice(src.indexOf("app.get('/api/rooms/:roomId/thread'"));
  route = route.slice(0, route.indexOf('\n});'));
  assert.match(route, /roomPrivateMap\.has\(roomId\)/);
  assert.match(route, /was_private/);
  assert.match(src, /everPrivate = true/);
});
