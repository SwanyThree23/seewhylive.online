'use strict';

// The in-room platform fan-out (rtmp.js) restarts FFmpeg when it dies. The
// budget of 3 restarts used to last the whole broadcast, so three brief
// drops spread over hours ended the YouTube/Twitch output for good. And a
// crash was only noticed at the next 30 s health check.

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var os = require('os');
var fs = require('fs');
var EventEmitter = require('events');
var PassThrough = require('stream').PassThrough;

process.env.LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rtmp-restart-'));
var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}
var noop = function() {};
stub('lib/logger', { info: noop, warn: noop, error: noop, debug: noop });

var procs = [];
stub('lib/childReaper', {
  spawn: function() {
    var p = new EventEmitter();
    p.exitCode = null; p.signalCode = null; p.killed = false;
    p.stderr = new PassThrough();
    p.kill = function(sig) { p.killed = true; p.die(null, sig || 'SIGTERM'); };
    p.die = function(code, signal) {
      if (p.exitCode !== null || p.signalCode !== null) return;
      p.exitCode = code; p.signalCode = signal || null;
      p.emit('exit', code, signal || null);
    };
    procs.push(p);
    return p;
  }
});

var rtmp = require('../rtmp');
var ROOM = '5a5a5a5a-1111-4222-8333-444455556666';
var DESTS = [{ platform: 'youtube', streamKey: 'yt-key' }];

function events() {
  var seen = [];
  var on = function(name) { return function() { seen.push(name); }; };
  var a = on('fanout-restarted'), b = on('fanout-failed');
  rtmp.on('fanout-restarted', a); rtmp.on('fanout-failed', b);
  seen.off = function() { rtmp.off('fanout-restarted', a); rtmp.off('fanout-failed', b); };
  return seen;
}

test('a crash restarts FFmpeg straight away, not at the next health check', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var seen = events();
  t.after(function() { seen.off(); rtmp.stopFanout(ROOM); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  assert.equal(procs.length, 1);
  t.mock.timers.tick(10000);
  procs[0].die(1);
  t.mock.timers.tick(2000); // first backoff
  assert.equal(procs.length, 2, 'restarted after the 2 s backoff');
  assert.deepEqual(seen.slice(), ['fanout-restarted']);
});

test('drops spread over a long broadcast never use up the restart budget', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var seen = events();
  t.after(function() { seen.off(); rtmp.stopFanout(ROOM); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  for (var i = 0; i < 6; i++) {
    t.mock.timers.tick(rtmp.STABLE_RUN_MS + 5000); // a healthy run, then a blip
    procs[procs.length - 1].die(1);
    t.mock.timers.tick(2000);
  }
  assert.equal(procs.length, 7, 'every blip restarted');
  assert.equal(seen.indexOf('fanout-failed'), -1);
  assert.equal(rtmp.getFanoutStatus(ROOM).restartCount, 1);
});

test('a fan-out that keeps crashing still gives up after 3 restarts', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var seen = events();
  t.after(function() { seen.off(); rtmp.stopFanout(ROOM); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  var backoffs = [2000, 4000, 8000];
  for (var i = 0; i < 3; i++) {
    procs[procs.length - 1].die(1);
    t.mock.timers.tick(backoffs[i]);
  }
  assert.equal(procs.length, 4);
  procs[3].die(1);
  assert.deepEqual(seen.slice(), ['fanout-restarted', 'fanout-restarted', 'fanout-restarted', 'fanout-failed']);
  assert.equal(rtmp.getFanoutStatus(ROOM), null);
});

test('stopping the fan-out does not restart it, and the health check does not double-restart', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var seen = events();
  t.after(function() { seen.off(); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  procs[0].die(1);
  t.mock.timers.tick(1000);  // exit handler scheduled a restart; a health check
  t.mock.timers.tick(30000); // in between must not schedule a second one
  assert.equal(procs.length, 2);
  rtmp.stopFanout(ROOM);
  t.mock.timers.tick(60000);
  assert.equal(procs.length, 2, 'no restart after stop');
  assert.deepEqual(seen.slice(), ['fanout-restarted']);
});

// The host's connection drops for longer than the quick restarts (2+4+8 s):
// the fan-out gives up. When their feed comes back within the reconnect
// grace, index.js refreshBridge calls resumeFanout.
function crashThrough(t) {
  var backoffs = [2000, 4000, 8000];
  for (var i = 0; i < 3; i++) { procs[procs.length - 1].die(1); t.mock.timers.tick(backoffs[i]); }
  procs[procs.length - 1].die(1);
}

test('resumeFanout restarts a fan-out that gave up, with the same destinations', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var started = [];
  var onStart = function(d) { started.push(d.destinations); };
  rtmp.on('fanout-started', onStart);
  t.after(function() { rtmp.off('fanout-started', onStart); rtmp.stopFanout(ROOM); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  crashThrough(t);
  assert.equal(rtmp.getFanoutStatus(ROOM), null, 'gave up');
  t.mock.timers.tick(5000);
  assert.equal(rtmp.resumeFanout(ROOM), true);
  assert.ok(rtmp.getFanoutStatus(ROOM), 'running again');
  assert.equal(rtmp.getFanoutStatus(ROOM).restartCount, 0, 'with a fresh budget');
  assert.deepEqual(started, [DESTS, DESTS]);
  assert.equal(rtmp.resumeFanout(ROOM), false, 'only once');
});

test('resumeFanout does nothing after the broadcast ended or when nothing failed', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  assert.equal(rtmp.resumeFanout(ROOM), false, 'nothing failed');
  rtmp.startFanout(ROOM, 'host', DESTS);
  assert.equal(rtmp.resumeFanout(ROOM), false, 'already running');
  crashThrough(t);
  rtmp.stopFanout(ROOM); // end-broadcast / room emptied
  assert.equal(rtmp.resumeFanout(ROOM), false, 'ended: stays off');
  var n = procs.length;
  rtmp.startFanout(ROOM, 'host', DESTS);
  crashThrough(t);
  t.mock.timers.tick(11 * 60 * 1000);
  assert.equal(rtmp.resumeFanout(ROOM), false, 'too long ago: stays off');
  assert.equal(rtmp.getFanoutStatus(ROOM), null);
  assert.ok(procs.length > n);
});

test('"recovered" is reported only once a restart has stayed up', function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  procs = [];
  var got = [];
  var onRec = function() { got.push('recovered'); };
  rtmp.on('fanout-recovered', onRec);
  t.after(function() { rtmp.off('fanout-recovered', onRec); rtmp.stopFanout(ROOM); });
  rtmp.startFanout(ROOM, 'host', DESTS);
  procs[0].die(1);
  t.mock.timers.tick(2000);                         // restart #1 spawns
  procs[1].die(1);                                   // ...and dies at once
  t.mock.timers.tick(rtmp.RECOVERED_AFTER_MS);
  assert.deepEqual(got, [], 'not for a restart that died');
  t.mock.timers.tick(4000);                         // restart #2 spawns and stays up
  t.mock.timers.tick(rtmp.RECOVERED_AFTER_MS);
  assert.deepEqual(got, ['recovered']);
});
