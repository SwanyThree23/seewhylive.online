'use strict';
var test = require('node:test');
var assert = require('node:assert');
var lt = require('../lib/loungeTables');

function setup() { var t = 1000; var l = lt.create({ now: function () { return t++; } }); return l; }
var R = 'room-1';
var ana = { sid: 's-ana', userId: 'u-ana', name: 'Ana' };
var bo = { sid: 's-bo', userId: 'u-bo', name: 'Bo' };
var cy = { sid: 's-cy', userId: 'u-cy', name: 'Cy' };

test('tables: names, seat limits, the table cap', function () {
  var l = setup();
  var a = l.addTable(R, '  Table\u0000 One  ', 99);
  assert.ok(a.ok);
  assert.deepStrictEqual([a.table.name, a.table.seats, a.table.taken], ['Table One', 12, 0]);
  assert.strictEqual(l.addTable(R, '', 1).table.seats, 2);
  assert.strictEqual(l.addTable(R, '', 'x').table.seats, 6);
  assert.strictEqual(l.list(R).tables[1].name, 'Table 2');
  for (var i = 4; i <= 12; i++) assert.ok(l.addTable(R, 'T' + i).ok);
  assert.strictEqual(l.addTable(R, 'one too many').ok, false);
  assert.deepStrictEqual(l.list('other'), { tables: [], announce: null });
});

test('sitting: one table at a time, full tables refuse, dead seats free up', function () {
  var l = setup();
  var a = l.addTable(R, 'A', 2).table.id;
  var b = l.addTable(R, 'B', 2).table.id;
  assert.ok(l.sit(R, a, ana).ok);
  assert.ok(l.sit(R, a, bo).ok);
  assert.strictEqual(l.sit(R, a, cy).error, 'That table is full');
  var moved = l.sit(R, b, ana);
  assert.strictEqual(moved.from, a);
  assert.strictEqual(l.tableOf(R, ana.sid), b);
  assert.deepStrictEqual(l.list(R).tables.map(function (t) { return t.taken; }), [1, 1]);
  assert.ok(l.sit(R, a, cy).ok);
  // Bo's connection is gone: their seat frees when someone else needs it.
  assert.strictEqual(l.sit(R, a, { sid: 's-dee', userId: 'u-dee', name: 'Dee' }).ok, false);
  var alive = function (sid) { return sid !== 's-bo'; };
  assert.ok(l.sit(R, a, { sid: 's-dee', userId: 'u-dee', name: 'Dee' }, alive).ok);
  assert.deepStrictEqual(l.list(R, alive).tables[0].people.map(function (p) { return p.name; }), ['Cy', 'Dee']);
  assert.strictEqual(l.sit(R, 'nope', ana).ok, false);
});

test('chat: only at your own table, kept short and recent', function () {
  var l = setup();
  var a = l.addTable(R, 'A').table.id;
  l.addTable(R, 'B');
  assert.strictEqual(l.say(R, ana, 'hi').ok, false);
  l.sit(R, a, ana);
  var m = l.say(R, ana, '  hello   there ' + 'x'.repeat(400));
  assert.ok(m.ok);
  assert.strictEqual(m.tableId, a);
  assert.strictEqual(m.message.text.length, 300);
  assert.strictEqual(l.say(R, ana, '   ').ok, false);
  for (var i = 0; i < 60; i++) l.say(R, ana, 'm' + i);
  var h = l.history(R, ana.sid);
  assert.strictEqual(h.length, 50);
  assert.strictEqual(h[49].text, 'm59');
  assert.deepStrictEqual(l.history(R, bo.sid), []);
});

test('removing a table stands everyone up; drop and clear', function () {
  var l = setup();
  var a = l.addTable(R, 'A').table.id;
  l.sit(R, a, ana); l.sit(R, a, bo);
  var r = l.removeTable(R, a);
  assert.deepStrictEqual(r.sockets.sort(), ['s-ana', 's-bo']);
  assert.strictEqual(l.tableOf(R, ana.sid), null);
  var b = l.addTable(R, 'B').table.id;
  l.sit(R, b, cy);
  assert.deepStrictEqual(l.drop(cy.sid), [{ roomId: R, tableId: b }]);
  assert.deepStrictEqual(l.drop(cy.sid), []);
  assert.strictEqual(l.stand(R, ana.sid), null);
  l.sit(R, b, ana);
  assert.strictEqual(l.stand(R, ana.sid), b);
  l.announce(R, 'Host', 'Back on stage in 5');
  assert.strictEqual(l.list(R).announce.text, 'Back on stage in 5');
  assert.strictEqual(l.announce(R, 'Host', ''), null);
  l.clear(R);
  assert.deepStrictEqual(l.list(R).tables, []);
});
