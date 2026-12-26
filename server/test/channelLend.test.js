'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var channelLend = require('../lib/channelLend');

var ROOM = '11111111-1111-4111-8111-111111111111';
var ROOM2 = '22222222-2222-4222-8222-222222222222';
function mk() { var t = { v: 1e12 }; var l = channelLend.create({ db: new Database(':memory:'), now: function() { return t.v; } }); l.clock = t; return l; }

test('a loan stores who, which platform and which room: never a key', function() {
  var l = mk();
  var r = l.offer(ROOM, 'ana', { lenderName: 'Ana', platform: 'youtube', autoApprove: true });
  assert.ok(r.ok); assert.strictEqual(r.loan.status, 'approved');
  assert.deepStrictEqual(Object.keys(r.loan).sort(), ['allow', 'createdAt', 'id', 'lenderId', 'lenderName', 'maxUses', 'note', 'platform', 'roomId', 'status', 'uses']);
  var src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'channelLend.js'), 'utf8');
  assert.ok(!/CREATE TABLE[^;]*(key|url|ingest)/i.test(src.split('CREATE TABLE')[1].split(')")')[0]), 'no key/url column');
  assert.strictEqual(l.offer(ROOM, 'ana', { platform: 'youtube', autoApprove: true }).already, true, 'same channel twice is one loan');
});

test('limits, sign-in and room id', function() {
  var l = mk();
  assert.strictEqual(l.offer('nope', 'ana', { platform: 'youtube' }).error, 'bad-room');
  assert.strictEqual(l.offer(ROOM, 'anon-1', { platform: 'youtube' }).error, 'sign-in-required');
  ['youtube', 'twitch', 'kick'].forEach(function(p) { assert.ok(l.offer(ROOM, 'ana', { platform: p, autoApprove: true }).ok); });
  assert.strictEqual(l.offer(ROOM, 'ana', { platform: 'rumble', autoApprove: true }).error, 'lender-limit');
  ['b', 'c', 'd', 'e', 'f'].forEach(function(u) { l.offer(ROOM, u, { platform: 'youtube', autoApprove: true }); });
  assert.strictEqual(l.offer(ROOM, 'g', { platform: 'youtube', autoApprove: true }).error, 'room-limit');
});

test('only the lender can take it back; crew removal ends it; the show ending ends it; expiry', function() {
  var l = mk();
  var a = l.offer(ROOM, 'ana', { lenderName: 'Ana', platform: 'youtube', autoApprove: true }).loan;
  assert.strictEqual(l.revoke('bob', a.id).error, 'not-found');
  assert.ok(l.revoke('ana', a.id).ok); assert.strictEqual(l.get(a.id).status, 'revoked');
  var b = l.offer(ROOM, 'bob', { platform: 'twitch', autoApprove: true }).loan;
  assert.strictEqual(l.decide(ROOM2, b.id, false).error, 'not-found', 'another room can’t touch it');
  assert.ok(l.decide(ROOM, b.id, false).ok); assert.strictEqual(l.get(b.id).note, 'removed by host');
  var c = l.offer(ROOM, 'cy', { platform: 'kick', autoApprove: true }).loan;
  var other = l.offer(ROOM2, 'cy', { platform: 'kick', autoApprove: true }).loan;
  assert.strictEqual(l.endRoom(ROOM).length, 1);
  assert.strictEqual(l.get(c.id).status, 'ended'); assert.strictEqual(l.get(other.id).status, 'approved');
  assert.deepStrictEqual(l.roomsWithApproved(), [ROOM2]);
  l.clock.v += channelLend.MAX_AGE_MS + 1;
  assert.strictEqual(l.approved(ROOM2).length, 0, 'expires after a day of show at most');
});

test('deleting the saved key ends every loan of it; failing; mine; purge', function() {
  var l = mk();
  var a = l.offer(ROOM, 'ana', { platform: 'youtube', autoApprove: true }).loan;
  l.offer(ROOM2, 'ana', { platform: 'youtube', autoApprove: true });
  var t = l.offer(ROOM2, 'ana', { platform: 'twitch', autoApprove: true }).loan;
  assert.strictEqual(l.revokePlatform('ana', 'youtube').length, 2);
  assert.strictEqual(l.get(a.id).note, 'key deleted');
  l.fail(t.id, 'the channel refused the stream');
  assert.strictEqual(l.get(t.id).status, 'failed');
  assert.strictEqual(l.mine('ana').length, 3); assert.strictEqual(l.mine('bob').length, 0);
  l.purgeUser('ana'); assert.strictEqual(l.mine('ana').length, 0);
});

test('wiring: crew-only, keys come from the lender\'s own vault, loan sessions survive the lender leaving', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /if \(!HOST_ROLES\[socket\.data\.role\]\) return \{ error: 'crew-only' \};/);
  assert.match(src, /vault\.getDecryptedKey\(lenderId, 'costream:' \+ platform\)/);
  assert.match(src, /guestFanout\.start\(roomId, 'loan:' \+ l\.id, l\.lender_name, \[d\.resolved\]\)/);
  assert.match(src, /ingest: null, label: r\.label, sealed: true/, 'lent sessions never carry the ingest server');
  assert.match(src, /lenderId: undefined/, 'user ids of other lenders are not sent');
  assert.match(src, /channelLend\.endRoom\(roomId\)/);
  assert.match(src, /channelLend\.revokePlatform\(uid, platform\)/);
  assert.match(src, /channelLend\.purgeUser\(uid\)/);
});
