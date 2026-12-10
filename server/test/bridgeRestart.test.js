'use strict';

// mediasoup-rtmp-bridge.js restarts its FFmpeg when it dies. Three bugs:
//  - every restart built a fresh bridge with restartCount 0, so a crashing
//    FFmpeg restarted every 2 s forever;
//  - a pending restart ignored that the bridge had been stopped (End) or
//    re-pointed at new producers (camera switch), so it tore down the new
//    bridge or re-created the router of an ended room;
//  - giving up dropped the entry but left its transports and ports behind.

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var os = require('os');
var fs = require('fs');
var EventEmitter = require('events');
var PassThrough = require('stream').PassThrough;

process.env.BRIDGE_LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-restart-'));
var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}
var noop = function() {};
stub('lib/logger', { info: noop, warn: noop, error: noop, debug: noop });

var procs = [];
stub('lib/childReaper', {
  spawn: function(cmd, args) {
    var p = new EventEmitter();
    p.args = args; p.exitCode = null; p.killed = false;
    p.stdout = new PassThrough(); p.stderr = new PassThrough();
    p.die = function(code, sig) { if (p.exitCode !== null) return; p.exitCode = code === undefined ? 1 : code; p.emit('exit', p.exitCode, sig || null); };
    p.kill = function(sig) { p.killed = true; p.die(null, sig || 'SIGTERM'); };
    procs.push(p);
    return p;
  }
});

var routerCalls = 0, closedTransports = 0, consumed = [];
function fakeRouter() {
  return {
    rtpCapabilities: {},
    createPlainTransport: async function() {
      return {
        connect: async function() {},
        close: function() { closedTransports++; },
        consume: async function(o) {
          consumed.push(o.producerId);
          var kind = /^v/.test(o.producerId) ? 'video' : 'audio';
          var codec = kind === 'video' ? { mimeType: 'video/VP8', clockRate: 90000, payloadType: 101 } : { mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 100 };
          return { closed: false, rtpParameters: { codecs: [codec] }, resume: async function() {}, requestKeyFrame: async function() {}, close: function() { this.closed = true; } };
        }
      };
    }
  };
}
stub('mediasoup', { getOrCreateRouter: async function() { routerCalls++; return fakeRouter(); } });

var bridge = require('../mediasoup-rtmp-bridge');
var ROOM = '6b6b6b6b-1111-4222-8333-444455556666';
var P1 = { audio: 'a1', video: 'v1' };

// Real UDP port probing happens in startBridge: wait on real I/O.
async function until(cond) {
  for (var i = 0; i < 2000 && !cond(); i++) await new Promise(function(r) { setImmediate(r); });
  assert.ok(cond(), 'condition never became true');
}
async function settle() { for (var i = 0; i < 200; i++) await new Promise(function(r) { setImmediate(r); }); }

test('a bridge that keeps crashing gives up after 3 restarts and frees its resources', async function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  procs = []; routerCalls = 0; closedTransports = 0;
  t.after(function() { return bridge.stopBridge(ROOM); });
  await bridge.startBridge(ROOM, P1);
  for (var i = 1; i <= 3; i++) {
    var n = procs.length;
    procs[n - 1].die(1);
    t.mock.timers.tick(2000 * i);
    await until(function() { return procs.length === n + 1; });
  }
  assert.equal(procs.length, 4);
  var closedBefore = closedTransports;
  procs[3].die(1);
  t.mock.timers.tick(10000);
  await settle();
  assert.equal(procs.length, 4, 'no 4th restart (it used to loop forever)');
  assert.equal(bridge.isBridged(ROOM), false);
  assert.equal(closedTransports, closedBefore + 2, 'its audio and video transports are closed');
});

test('crashes after healthy runs keep restarting', async function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  procs = [];
  t.after(function() { return bridge.stopBridge(ROOM); });
  await bridge.startBridge(ROOM, P1);
  for (var i = 0; i < 5; i++) {
    var n = procs.length;
    t.mock.timers.tick(61000);
    procs[n - 1].die(1);
    t.mock.timers.tick(2000);
    await until(function() { return procs.length === n + 1; });
  }
  assert.equal(procs.length, 6);
  assert.equal(bridge.isBridged(ROOM), true);
});

test('a restart pending when the broadcast ends does not bring the room back', async function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  procs = []; routerCalls = 0;
  await bridge.startBridge(ROOM, P1);
  procs[0].die(1);
  await bridge.stopBridge(ROOM); // end-broadcast before the 2 s restart
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(procs.length, 1, 'no new FFmpeg');
  assert.equal(routerCalls, 1, 'no router re-created for the ended room');
  assert.equal(bridge.isBridged(ROOM), false);
});

test('a restart pending when the host switches camera keeps the new bridge', async function(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  procs = [];
  t.after(function() { return bridge.stopBridge(ROOM); });
  await bridge.startBridge(ROOM, P1);
  procs[0].die(1);
  // refreshBridge: stop and start on the new producers
  await bridge.stopBridge(ROOM);
  await bridge.startBridge(ROOM, { audio: 'a2', video: 'v2' });
  var n = procs.length;
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(procs.length, n, 'the stale restart did nothing');
  assert.deepEqual(bridge.getProducerIds(ROOM), { audio: 'a2', video: 'v2' });
});
