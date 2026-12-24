'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var bs = require('../lib/backstage');

var A = 'aaaaaaaa-0000-4000-8000-000000000001';
var B = 'bbbbbbbb-0000-4000-8000-000000000002';
var H = 'cccccccc-0000-4000-8000-000000000003';
function room() {
  var r = { guests: new Map() };
  r.guests.set('s-host', { guestId: H, role: 'host' });
  r.guests.set('s-a', { guestId: A, role: 'guest' });
  r.guests.set('s-b', { guestId: B, role: 'guest' });
  return r;
}

test('audience: host roles and backstage guests; viewers and on-air guests are not', function() {
  var r = room();
  assert.ok(bs.inAudience(r, 's-host'));
  assert.ok(!bs.inAudience(r, 's-a'));
  assert.ok(!bs.inAudience(r, 's-viewer'));
  bs.set(r, A, true);
  assert.ok(bs.inAudience(r, 's-a'));
  assert.ok(!bs.inAudience(r, 's-b'));
  assert.ok(!bs.inAudience(null, 's-a'));
});

test('producers and roster are filtered for outsiders only', function() {
  var r = room();
  var prods = [{ producerId: 'p1', guestId: A }, { producerId: 'p2', guestId: B }, { producerId: 'p3', guestId: H }];
  var roster = [{ guestId: H }, { guestId: A, backstage: true }, { guestId: B }];
  // nobody backstage: lists pass through untouched
  assert.strictEqual(bs.visibleProducers(r, 's-viewer', prods), prods);
  bs.set(r, A, true);
  assert.deepStrictEqual(bs.visibleProducers(r, 's-viewer', prods).map(function(p) { return p.producerId; }), ['p2', 'p3']);
  assert.deepStrictEqual(bs.visibleProducers(r, 's-b', prods).map(function(p) { return p.producerId; }), ['p2', 'p3']);
  assert.strictEqual(bs.visibleProducers(r, 's-host', prods).length, 3);
  assert.strictEqual(bs.visibleProducers(r, 's-a', prods).length, 3);
  assert.deepStrictEqual(bs.rosterFor(r, 's-viewer', roster).map(function(g) { return g.guestId; }), [H, B]);
  assert.strictEqual(bs.rosterFor(r, 's-host', roster).length, 3);
});

test('backstage invites are one-shot; forget clears both', function() {
  var r = room();
  assert.ok(!bs.takeInvite(r, A));
  bs.markInvite(r, A);
  assert.ok(bs.takeInvite(r, A));
  assert.ok(!bs.takeInvite(r, A));
  bs.markInvite(r, B); bs.set(r, B, true);
  bs.forget(r, B);
  assert.ok(!bs.isBackstage(r, B) && !bs.takeInvite(r, B) && !bs.any(r));
});

test('index.js hides backstage guests everywhere the public looks', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  // Every roster broadcast goes through emitRoster (which filters per socket).
  var raw = src.match(/emit\('roster-update'/g) || [];
  assert.strictEqual(raw.length, 2, 'only emitRoster may emit roster-update');
  assert.match(src.slice(src.indexOf('function emitRoster'), src.indexOf('function emitAboutGuest')), /backstage\.inAudience\(room, sid\) \? full : pub/);
  // New producers, join lists and consume are all gated.
  assert.match(src, /emitAboutGuest\(roomId, rooms\.get\(roomId\), guestId, 'new-producer'/);
  assert.strictEqual((src.match(/backstage\.visibleProducers\(room, socket\.id, withoutProgram\(mediasoup\.getRoomProducers\(roomId\)\)\)/g) || []).length, 2);
  assert.match(src, /if \(_cInfo && !backstage\.canReceive\(_cRoom, socket\.id, _cInfo\.guestId\)\) \{\s*if \(ack\) ack\(\{ error: backstage\.preshow\(_cRoom\) \? 'not-live' : 'forbidden' \}\)/);
  // Public live cards and MCP stats use the public stage.
  assert.doesNotMatch(src, /summarizeStage\(room, buildGuestList\(room\)/);
  // Only host roles move people; only plain guests can be moved.
  var mv = src.slice(src.indexOf("socket.on('move-backstage'"), src.indexOf("socket.on('move-backstage'") + 3000);
  assert.match(mv, /!hostControls\.canControl\(socket\.data\.role\)\) return;/);
  assert.match(mv, /g\.role === 'guest'/);
  assert.match(mv, /mediasoup\.closeConsumersOfProducer/);
});
