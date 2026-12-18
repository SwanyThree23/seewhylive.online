'use strict';
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');
var as = require('../lib/audioStage');

function stage() {
  return {
    speakers: [{ stageId: 's1', userId: 'host', username: 'Host', speaking: false, muted: false }],
    listeners: [{ stageId: 'l1', userId: 'fan', username: 'Fan', handRaised: true }],
  };
}

test('only speakers may send, and only audio', function() {
  var st = stage();
  assert.strictEqual(as.mayProduce(st, 'host', 'audio'), true);
  assert.strictEqual(as.mayProduce(st, 'host', 'video'), false);
  assert.strictEqual(as.mayProduce(st, 'fan', 'audio'), false);
  assert.strictEqual(as.mayProduce(undefined, 'host', 'audio'), false);
});

test('a new mic replaces the old one, which is handed back to close', function() {
  var st = stage();
  assert.strictEqual(as.setProducer(st, 'host', 'p1'), null);
  assert.strictEqual(as.setProducer(st, 'host', 'p2'), 'p1');
  assert.strictEqual(as.setProducer(st, 'fan', 'p3'), null);
  assert.strictEqual(as.takeProducer(st.speakers[0]), 'p2');
  assert.strictEqual(st.speakers[0].producerId, null);
  assert.strictEqual(as.takeProducer(null), null);
});

test('a closed producer is forgotten', function() {
  var st = stage();
  as.setProducer(st, 'host', 'p1');
  assert.strictEqual(as.dropProducer(st, 'nope'), false);
  assert.strictEqual(as.dropProducer(st, 'p1'), true);
  assert.strictEqual(st.speakers[0].producerId, null);
});

test('the public list carries producer ids but never user ids', function() {
  var st = stage();
  as.setProducer(st, 'host', 'p1');
  var pub = as.publicList(st.speakers);
  assert.deepStrictEqual(pub[0], { stageId: 's1', username: 'Host', speaking: false, muted: false, handRaised: undefined, producerId: 'p1' });
  assert.ok(!('userId' in pub[0]));
  assert.strictEqual(as.publicList(st.listeners)[0].producerId, null);
});

test('stage producers are recognised', function() {
  assert.strictEqual(as.isStageProducer({ appData: { source: 'audio-stage' } }), true);
  assert.strictEqual(as.isStageProducer({ appData: { source: 'program' } }), false);
  assert.strictEqual(as.isStageProducer(null), false);
});

test('listeners hear every speaker but themselves', async function() {
  var mod = await import(url.pathToFileURL(path.join(__dirname, '../../frontend/src/stageAudio.js')).href);
  var sp = [
    { stageId: 'a', producerId: 'pa' }, { stageId: 'b', producerId: null },
    { stageId: 'me', producerId: 'pme' }, { stageId: 'c', producerId: 'pa' },
  ];
  assert.deepStrictEqual(mod.wantedProducers(sp, 'me'), ['pa']);
  assert.deepStrictEqual(mod.wantedProducers(null, 'me'), []);
});

test('voice meter maps loudness to 0..1', async function() {
  var mod = await import(url.pathToFileURL(path.join(__dirname, '../../frontend/src/stageAudio.js')).href);
  assert.strictEqual(mod.meterLevel(new Float32Array(64)), 0);
  assert.strictEqual(mod.meterLevel(null), 0);
  var speech = new Float32Array(64).fill(0.1);
  assert.ok(Math.abs(mod.meterLevel(speech) - 0.6) < 1e-6);
  assert.strictEqual(mod.meterLevel(new Float32Array(64).fill(0.9)), 1);
});
