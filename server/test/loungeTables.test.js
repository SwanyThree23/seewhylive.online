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
  assert.deepStrictEqual(l.list('other'), { tables: [], announce: null, round: null });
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

test('⏱ shuffle mixes people across tables, within seats', () => {
  const L = require('../lib/loungeTables').create({ now: () => 1000 });
  const a = L.addTable('rx', 'A', 4).table.id, b = L.addTable('rx', 'B', 4).table.id, c = L.addTable('rx', 'C', 2).table.id;
  ['s1', 's2', 's3', 's4'].forEach((sid) => L.sit('rx', a, { sid, userId: sid, name: sid }));
  ['s5', 's6'].forEach((sid) => L.sit('rx', b, { sid, userId: sid, name: sid }));
  let seed = 7; const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const r = L.shuffle('rx', null, rand);
  assert.ok(r.ok); assert.strictEqual(r.seated, 6);
  const t = L.list('rx').tables;
  assert.strictEqual(t.reduce((n, x) => n + x.taken, 0), 6, 'nobody lost');
  t.forEach((x) => assert.ok(x.taken <= x.seats, x.name + ' within seats'));
  const atA = t.find((x) => x.id === a).people.map((p) => p.name).filter((n) => ['s1', 's2', 's3', 's4'].includes(n));
  assert.ok(atA.length <= 2, 'the four who sat together are spread out: ' + atA.join(','));
  assert.ok(r.moves.length >= 3 && r.moves.every((m) => m.from !== m.to));
  assert.strictEqual(L.tableOf('rx', r.moves[0].sid), r.moves[0].to);
  void c;
});

test('⏱ shuffle needs 2 tables and 2 people; gone connections are dropped', () => {
  const L = require('../lib/loungeTables').create();
  const a = L.addTable('ry', 'A', 4).table.id;
  assert.match(L.shuffle('ry').error, /2 tables/);
  L.addTable('ry', 'B', 4);
  L.sit('ry', a, { sid: 'x1', name: 'x1' });
  assert.match(L.shuffle('ry').error, /Fewer than 2/);
  L.sit('ry', a, { sid: 'x2', name: 'x2' }); L.sit('ry', a, { sid: 'gone', name: 'g' });
  const r = L.shuffle('ry', (sid) => sid !== 'gone');
  assert.strictEqual(r.seated, 2);
  assert.strictEqual(L.list('ry').tables.reduce((n, x) => n + x.taken, 0), 2);
});

test('⏱ rounds: 1-60 minutes, up to 20 rounds, shown in the list', () => {
  let t = 0; const L = require('../lib/loungeTables').create({ now: () => t });
  assert.strictEqual(L.setRound('rz', { minutes: 0 }).ok, false);
  assert.strictEqual(L.setRound('rz', { minutes: 61 }).ok, false);
  const r = L.setRound('rz', { minutes: 5, rounds: 99, shuffle: true }).round;
  assert.deepStrictEqual(r, { minutes: 5, endsAt: 300000, n: 1, of: 20, shuffle: true });
  assert.deepStrictEqual(L.list('rz').round, r);
  L.clearRound('rz'); assert.strictEqual(L.list('rz').round, null);
});

test('⏱ each mix brings new faces: people don\'t sit with someone they already met', () => {
  const L = require('../lib/loungeTables').create();
  const a = L.addTable('rm', 'A', 2).table.id, b = L.addTable('rm', 'B', 2).table.id;
  L.sit('rm', a, { sid: 'ana', userId: 'ana', name: 'Ana' }); L.sit('rm', a, { sid: 'bo', userId: 'bo', name: 'Bo' });
  L.sit('rm', b, { sid: 'cy', userId: 'cy', name: 'Cy' }); L.sit('rm', b, { sid: 'di', userId: 'di', name: 'Di' });
  const groups = () => L.list('rm').tables.map((t) => t.people.map((p) => p.name).sort().join('+')).sort().join(' / ');
  const seen = new Set([groups()]);
  for (let i = 0; i < 2; i++) {
    const r = L.shuffle('rm');
    assert.strictEqual(r.repeats, 0, 'round ' + (i + 2) + ' has no repeat pairs');
    assert.ok(!seen.has(groups()), 'new groups: ' + groups()); seen.add(groups());
  }
  assert.strictEqual(seen.size, 3, 'all three pairings of four people were used');
});
