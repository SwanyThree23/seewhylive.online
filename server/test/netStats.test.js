'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ns = require('../lib/netStats');

test('reports are clamped, throttled and merged', function() {
  var a = ns.acceptReport(null, { rttMs: 42.6, joinMs: 1300 }, 1000);
  assert.deepStrictEqual(a, { rttMs: 43, joinMs: 1300, at: 1000 });
  assert.strictEqual(ns.acceptReport(a, { rttMs: 50 }, 1000 + ns.REPORT_MIN_GAP_MS - 1), null);
  var b = ns.acceptReport(a, { rttMs: 50 }, 1000 + ns.REPORT_MIN_GAP_MS);
  assert.strictEqual(b.rttMs, 50);
  assert.strictEqual(b.joinMs, 1300);
  assert.strictEqual(ns.acceptReport(null, { rttMs: -5 }, 0), null);
  assert.strictEqual(ns.acceptReport(null, { rttMs: 'x' }, 0), null);
  assert.strictEqual(ns.acceptReport(null, null, 0), null);
  assert.strictEqual(ns.acceptReport(null, { rttMs: 1e9 }, 0).rttMs, 10000);
  assert.strictEqual(ns.acceptReport(null, { rttMs: Infinity, joinMs: 5 }, 0).rttMs, null);
});

test('digest keeps best RTT and earliest join per user, drops stale', function() {
  var m = new Map();
  m.set('s1', { userId: 'u1', rttMs: 80, joinMs: 900, joinedAt: 500, at: 10000 });
  m.set('s2', { userId: 'u1', rttMs: 30, joinMs: 1200, joinedAt: 300, at: 10000 });
  m.set('s3', { userId: 'u2', rttMs: 60, joinMs: null, joinedAt: 700, at: 10000 - ns.STALE_MS - 1 });
  var d = ns.digest(m, 10000);
  assert.deepStrictEqual(Object.keys(d), ['u1']);
  assert.strictEqual(d.u1.rttMs, 30);
  assert.strictEqual(d.u1.joinedAt, 300);
  assert.strictEqual(d.u1.joinMs, 900);
});

test('index.js wires net stats and one-tap stage for raised hands', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.ok(src.indexOf("require('./lib/netStats')") < src.indexOf("socket.on('net-report'"));
  assert.ok(/socket\.on\('net-ping', function\(ts, ack\)/.test(src));
  assert.ok(src.indexOf("room.netStats.delete(socket.id)") > 0);
  assert.ok(/emit\('net-stats'/.test(src));
  var at = src.indexOf("socket.on('stage-join-approve'");
  var body = src.slice(at, src.indexOf("socket.on('stage-join-deny'", at));
  assert.ok(body.indexOf('roomRaisedHands.get(roomId)') !== -1, 'approve looks at raised hands');
  assert.ok(body.indexOf("socket.data.role !== 'host'") !== -1, 'still host-only');
  assert.ok(/if \(!room \|\| \(!_sjaAsked && !_sjaHand\)\) return;/.test(body), 'still requires the user to have asked');
  assert.ok(body.indexOf("emit('hand-lower'") !== -1, 'clears the hand');
});
