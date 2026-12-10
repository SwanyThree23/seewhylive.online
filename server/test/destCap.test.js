'use strict';

// Plan cap on the in-room go-live fan-out (same limit as /api/fanout-start).

var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var capDestinations = require('../lib/destCap').capDestinations;

test('destCap: under or at the cap keeps everything', function() {
  var r = capDestinations(['a', 'b'], 2);
  assert.deepEqual(r.kept, ['a', 'b']);
  assert.equal(r.dropped, 0);
  assert.equal(r.message, null);
  assert.equal(capDestinations(['a'], Infinity).dropped, 0, 'no enforcement: unlimited');
});

test('destCap: over the cap keeps the first N and says why', function() {
  var r = capDestinations(['yt', 'tw', 'fb'], 1);
  assert.deepEqual(r.kept, ['yt']);
  assert.equal(r.dropped, 2);
  assert.equal(r.message, 'Your plan streams to 1 other platform at once, so 2 were left out. Upgrade for more.');
  var z = capDestinations(['yt'], 0);
  assert.deepEqual(z.kept, []);
  assert.match(z.message, /^Your plan streams to 0 other platforms at once, so 1 was left out/);
});

test('destCap: the in-room go-live applies the plan cap before starting the fan-out', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var at = src.indexOf("socket.on('go-live'");
  var body = src.slice(at, src.indexOf("socket.on('", at + 20));
  var cap = body.indexOf("capDestinations(_validDests");
  var start = body.indexOf('rtmp.startFanout(');
  assert.ok(cap > 0 && start > cap, 'cap applied before startFanout');
  assert.ok(/billing\.limit\([^)]*'destinations'\)/.test(body), 'uses the destinations plan limit');
  assert.ok(body.indexOf("socket.emit('fanout-limited'") > 0, 'host is told');
});
