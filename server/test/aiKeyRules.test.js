'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var aiKeyLend = require('../lib/aiKeyLend');

var ROOM = '2c5a971c-de8b-492a-af7d-8d2da88e9f32';
function fakeVault() {
  var m = new Map();
  return { saveKey: function(u, d, v) { m.set(u + '|' + d, v); }, getDecryptedKey: function(u, d) { return m.get(u + '|' + d) || null; },
    hasKey: function(u, d) { return m.has(u + '|' + d); }, deleteKey: function(u, d) { m.delete(u + '|' + d); }, listGuestKeyMeta: function() { return []; } };
}
var K = 'k' + 'ey-value-for-tests';

test('a lent key only serves the features its lender allowed', function() {
  var v = fakeVault(); v.saveKey('ana', 'aikey:openrouter', K);
  var A = aiKeyLend.create({ db: new Database(':memory:'), vault: v });
  var o = A.offer(ROOM, 'ana', { platform: 'openrouter', autoApprove: true, allow: ['cohost'] });
  assert.deepStrictEqual(o.loan.allow, ['cohost']);
  assert.strictEqual(A.keyFor(ROOM, 'openrouter', 'aura'), null, 'AURA chat not allowed');
  assert.strictEqual(A.keyFor(ROOM, 'openrouter', 'cohost').loanId, o.loan.id);
  // The lender widens it later.
  assert.ok(A.setRules('ana', o.loan.id, { allow: null }).ok);
  assert.strictEqual(A.keyFor(ROOM, 'openrouter', 'aura').loanId, o.loan.id);
  // Nobody else can change the rules.
  assert.strictEqual(A.setRules('host', o.loan.id, { allow: [] }).ok, false);
});

test('a use limit ends the loan by itself, and it is logged', function() {
  var v = fakeVault(); v.saveKey('ana', 'aikey:openai', K);
  var A = aiKeyLend.create({ db: new Database(':memory:'), vault: v });
  var o = A.offer(ROOM, 'ana', { platform: 'openai', autoApprove: true, maxUses: 2 });
  assert.strictEqual(o.loan.maxUses, 2);
  assert.strictEqual(A.used(o.loan.id, true, null, 'captions').ended, false);
  var r = A.used(o.loan.id, true, null, 'captions');
  assert.strictEqual(r.ended, true);
  assert.strictEqual(r.roomId, ROOM);
  assert.strictEqual(A.get(o.loan.id).status, 'ended');
  assert.strictEqual(A.keyFor(ROOM, 'openai', 'captions'), null);
  var ev = A.activity('ana').map(function(e) { return e.event + (e.detail ? ':' + e.detail : ''); });
  assert.strictEqual(ev[0], 'use limit reached:2 uses');
  assert.ok(ev.indexOf('used:Captions') !== -1);
});

test('lowering the limit below the uses so far ends the loan at once', function() {
  var v = fakeVault(); v.saveKey('ana', 'aikey:openrouter', K);
  var A = aiKeyLend.create({ db: new Database(':memory:'), vault: v });
  var o = A.offer(ROOM, 'ana', { platform: 'openrouter', autoApprove: true });
  A.used(o.loan.id, true, null, 'aura'); A.used(o.loan.id, true, null, 'aura'); A.used(o.loan.id, true, null, 'aura');
  A.setRules('ana', o.loan.id, { maxUses: 2 });
  assert.strictEqual(A.get(o.loan.id).status, 'ended');
});

test('every AI feature asks for its own feature, and the lender can change rules over the socket', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /aiKeys\.keyFor\(roomId, 'openrouter', 'aura'\)/);
  assert.match(src, /aiKeys\.keyFor\(roomId, 'openrouter', 'cohost'\)/);
  assert.match(src, /aiKeys\.keyFor\(roomId, 'openai', 'captions'\)/);
  assert.match(src, /socket\.on\('aikey:rules'/);
  assert.match(src, /aiKeys\.setRules\(g\.uid, l\.id, rules\)/);
});
