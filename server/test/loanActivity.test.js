'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var channelLend = require('../lib/channelLend');

var ROOM = '2c5a971c-de8b-492a-af7d-8d2da88e9f32';

test('every step and use of a loan is logged for the lender only, without secrets', function() {
  var t = 1000;
  var L = channelLend.create({ db: new Database(':memory:'), now: function() { return t; }, roomTitle: function() { return 'Friday Jam'; } });
  var r = L.offer(ROOM, 'ana', { lenderName: 'Ana', platform: 'youtube' });
  t += 1; L.decide(ROOM, r.loan.id, true);
  t += 1; L.note(r.loan.id, 'sending');
  t += 1; L.bump(r.loan.id, 'AURA', true);
  t += 1; L.bump(r.loan.id, 'AURA', false);
  t += 1; L.fail(r.loan.id, 'the channel refused the stream');
  var a = L.activity('ana');
  assert.deepStrictEqual(a.map(function(e) { return e.event; }), ['failed', 'used', 'used', 'sending', 'approved', 'offered']);
  assert.strictEqual(a[1].ok, false);
  assert.strictEqual(a[2].detail, 'AURA');
  assert.strictEqual(a[0].roomTitle, 'Friday Jam');
  assert.deepStrictEqual(Object.keys(a[0]).sort(), ['at', 'detail', 'event', 'loanId', 'ok', 'platform', 'roomId', 'roomTitle']);
  assert.deepStrictEqual(L.activity('host'), [], 'nobody else sees it');
  L.purgeUser('ana');
  assert.deepStrictEqual(L.activity('ana'), [], 'account deletion clears it');
});

test('take back, show end and key deletion are logged', function() {
  var L = channelLend.create({ db: new Database(':memory:') });
  var a = L.offer(ROOM, 'ana', { platform: 'twitch', autoApprove: true });
  L.revoke('ana', a.loan.id);
  var b = L.offer(ROOM, 'ana', { platform: 'kick', autoApprove: true });
  L.endRoom(ROOM);
  var c = L.offer(ROOM, 'ana', { platform: 'youtube', autoApprove: true });
  L.revokePlatform('ana', 'youtube');
  var ev = L.activity('ana').map(function(e) { return e.platform + ':' + e.event; });
  ['twitch:lent', 'twitch:taken back', 'kick:show ended', 'youtube:key deleted'].forEach(function(x) { assert.ok(ev.indexOf(x) !== -1, x); });
  void b; void c;
});

test('the server labels each AI use and serves the lender activity', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /_aiUsed\(id, ok, status, 'aura'\)/);
  assert.match(src, /_aiUsed\(loanId, ok, status, 'cohost'\)/);
  assert.match(src, /_aiUsed\(lent\.loanId, true, null, 'captions'\)/);
  assert.match(src, /app\.get\('\/api\/loan-activity', requireAuth/);
  assert.match(src, /channelLend\.note\(l\.id, 'sending'\)/);
});
