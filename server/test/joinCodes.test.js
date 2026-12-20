'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var JC = require('../lib/joinCodes');

function mk() { var t = { v: 1000 }; return { t: t, jc: JC.create({ db: new Database(':memory:'), now: function() { return t.v; } }) }; }

test('issue and resolve; one live code per target; any case and spacing', function() {
  var m = mk();
  var a = m.jc.issue('room', 'room-1', 'u1');
  assert.match(a.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.strictEqual(m.jc.issue('room', 'room-1', 'u2').code, a.code);
  assert.notStrictEqual(m.jc.issue('party', 'room-1', 'u1').code, a.code);
  var typed = a.code.toLowerCase().slice(0, 3) + ' - ' + a.code.toLowerCase().slice(3);
  assert.deepStrictEqual(m.jc.resolve(typed), { kind: 'room', target: 'room-1' });
});

test('unknown kinds, junk and expired codes', function() {
  var m = mk();
  assert.strictEqual(m.jc.issue('bogus', 'x'), null);
  assert.strictEqual(m.jc.issue('room', ''), null);
  assert.strictEqual(m.jc.resolve('ZZZZZZ'), null);
  assert.strictEqual(m.jc.resolve("'; drop"), null);
  var c = m.jc.issue('panel', 'friday-talk', 'u1').code;
  m.t.v += 7 * 24 * 3600 * 1000 + 1;
  assert.strictEqual(m.jc.resolve(c), null);
  assert.notStrictEqual(m.jc.issue('panel', 'friday-talk', 'u1').code, undefined);
});
