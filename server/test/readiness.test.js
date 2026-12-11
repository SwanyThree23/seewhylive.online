'use strict';

// The readiness light (src/lib/readiness.js, docs/DESIGN_SPEC_LIVE.md):
// green only on the server's word, amber while checking or recovering,
// grey when nothing is publishing. Replaces "INGRESS ACTIVE / NOT STREAMING".

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');

var modP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'readiness.js')).href);

test('green only when the server confirms the encoder is publishing', async function() {
  var r = await modP;
  assert.deepEqual(r.readiness({ connected: true }, 0, 0), { state: 'on', label: 'ON AIR' });
  assert.equal(r.readiness({ connected: false }, 0, 1e6).state, 'off');
  assert.equal(r.readiness({ connected: false }, 0, 1e6).label, 'WAITING FOR OBS');
});

test('a drop shows amber "reconnecting" for 30 s, then grey', async function() {
  var r = await modP;
  var t0 = 1000000;
  assert.deepEqual(r.readiness({ connected: false }, t0, t0 + 5000), { state: 'pending', label: 'RECONNECTING…' });
  assert.equal(r.readiness({ connected: false }, t0, t0 + r.RECONNECT_GRACE_MS + 1).state, 'off');
});

test('unknown (stale hook or the status call failed) is amber, never green', async function() {
  var r = await modP;
  assert.deepEqual(r.readiness({ connected: false, stale: true }, 0, 0), { state: 'pending', label: 'CHECKING…' });
  assert.deepEqual(r.readiness(null, 0, 0), { state: 'pending', label: 'CHECKING…' });
});

test('labels carry no internal jargon', async function() {
  var r = await modP;
  [r.readiness({ connected: true }, 0, 0), r.readiness({ connected: false }, 0, 1e6), r.readiness(null, 0, 0), r.readiness({ connected: false }, 1, 2)]
    .forEach(function(x) { assert.doesNotMatch(x.label, /ingress|ingest|rtmp|fanout|bridge/i); });
});
