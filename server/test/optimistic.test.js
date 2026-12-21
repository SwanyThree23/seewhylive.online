'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var load = function() { return import(path.join(__dirname, '..', '..', 'frontend', 'src', 'optimistic.js')); };

test('optimistic applies at once and rolls back on failure', async function() {
  var m = await load();
  var v = 0;
  var p = m.optimistic({ apply: function() { v = 1; }, run: function() { return Promise.resolve({ success: false, error: 'nope' }); }, rollback: function() { v = 0; } });
  assert.strictEqual(v, 1);
  var r = await p;
  assert.deepStrictEqual([r.ok, r.error, v], [false, 'nope', 0]);
  var r2 = await m.optimistic({ apply: function() { v = 2; }, run: function() { return Promise.reject(new Error('offline')); }, rollback: function() { v = 0; } });
  assert.deepStrictEqual([r2.ok, r2.error, v], [false, 'offline', 0]);
  var r3 = await m.optimistic({ apply: function() { v = 3; }, run: function() { return { success: true }; }, rollback: function() { v = 0; } });
  assert.deepStrictEqual([r3.ok, v], [true, 3]);
});

test('chat: pending message is replaced by the server copy, in order', async function() {
  var m = await load();
  var a = m.pendingChat('ann', { message: 'hi' });
  var b = m.pendingChat('ann', { message: 'there' });
  assert.ok(a.pending && !a.id && a.localId !== b.localId);
  var list = [a, b];
  list = m.receiveChat(list, { id: 'x', username: 'bob', message: 'yo' }, 'ann');
  assert.strictEqual(list.filter(function(x) { return x.pending; }).length, 2);
  list = m.receiveChat(list, { id: 's1', username: 'ann', message: 'hi' }, 'ann');
  assert.deepStrictEqual(list.map(function(x) { return x.id || x.message; }), ['there', 'x', 's1']);
  list = m.receiveChat(list, { id: 'sys', username: 'ann', isSystem: true, message: 'notice' }, 'ann');
  assert.strictEqual(list.filter(function(x) { return x.pending; }).length, 1);
});

test('chat: fail, drop newest pending, remove', async function() {
  var m = await load();
  var a = m.pendingChat('ann', { message: 'one' }), b = m.pendingChat('ann', { message: 'two' });
  var list = m.failChat([a, b], a.localId);
  assert.ok(list[0].failed && !list[0].pending && list[1].pending);
  list = m.dropNewestPending(list, 'ann');
  assert.deepStrictEqual(list.map(function(x) { return x.message; }), ['one']);
  assert.deepStrictEqual(m.removeLocal(list, a.localId), []);
});
