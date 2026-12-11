'use strict';

// Platform relay messages for the crew (frontend/src/relayStatus.js): one
// message per state, saying what is true now. It used to say "failed —
// retrying…" when nothing was retrying, and "reconnected" when a restart had
// merely started.

var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');

var modP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'relayStatus.js')).href);

test('a drop says "reconnecting" once, then "back" once it is really back', async function() {
  var r = await modP; r.resetRelayStatus();
  assert.deepEqual(r.relayEvent('fanout-restarted'), { text: r.MESSAGES.recovering, type: 'info' });
  assert.equal(r.relayEvent('fanout-restarted'), null, 'no message per retry');
  assert.equal(r.relayEvent('fanout-restarted'), null);
  assert.deepEqual(r.relayEvent('fanout-recovered'), { text: r.MESSAGES.back, type: 'success' });
  assert.equal(r.relayEvent('fanout-recovered'), null, 'said once');
});

test('giving up says "stopped" (never "retrying"), and resuming says "back"', async function() {
  var r = await modP; r.resetRelayStatus();
  r.relayEvent('fanout-restarted');
  var m = r.relayEvent('fanout-failed');
  assert.equal(m.type, 'error');
  assert.doesNotMatch(m.text, /retrying/i);
  assert.equal(r.relayEvent('fanout-failed'), null);
  assert.equal(r.relayEvent('fanout-recovered'), null, 'a late "recovered" does not contradict "stopped"');
  assert.deepEqual(r.relayEvent('fanout-started'), { text: r.MESSAGES.back, type: 'success' });
});

test('going live normally and ending say nothing', async function() {
  var r = await modP; r.resetRelayStatus();
  assert.equal(r.relayEvent('fanout-started'), null);
  r.relayEvent('fanout-failed');
  assert.equal(r.relayEvent('fanout-stopped'), null);
  assert.equal(r.relayState(), 'ok');
});

test('no creator-facing message uses internal jargon', async function() {
  var r = await modP;
  Object.keys(r.MESSAGES).forEach(function(k) {
    assert.doesNotMatch(r.MESSAGES[k], /fanout|relay|ingress|bridge|ffmpeg/i, k);
  });
});

test('watchRelay shows each message through addToast and unsubscribes', async function() {
  var r = await modP; r.resetRelayStatus();
  var EventEmitter = require('events');
  var sock = new EventEmitter();
  var shown = [];
  var unwatch = r.watchRelay(sock, function(text, type) { shown.push(type); });
  sock.emit('fanout-restarted'); sock.emit('fanout-restarted'); sock.emit('fanout-recovered');
  assert.deepEqual(shown, ['info', 'success']);
  unwatch();
  assert.equal(sock.listenerCount('fanout-restarted'), 0);
});

test('relay trouble goes to the host and co-hosts only, not viewers (index.js)', function() {
  var src = require('fs').readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  ['fanout-failed', 'fanout-restarted', 'fanout-recovered'].forEach(function(ev) {
    assert.match(src, new RegExp("_emitToCrew\\(roomId, '" + ev + "'"), ev);
    assert.doesNotMatch(src, new RegExp("io\\.to\\(roomId\\)\\.emit\\('" + ev + "'"), ev + ' not to the whole room');
  });
  assert.match(src, /function _emitToCrew\(roomId, event, payload\) \{[\s\S]{0,200}HOST_ROLES\[s\.data\.role\]/);
});

test('badges follow the relay state: sending, reconnecting, stopped, sending', async function() {
  var r = await modP; r.resetRelayStatus();
  var seen = [];
  var off = r.onRelayState(function(st) { seen.push(st); });
  r.relayEvent('fanout-restarted');
  r.relayEvent('fanout-restarted'); // no change, no notification
  r.relayEvent('fanout-failed');
  r.relayEvent('fanout-started');
  off();
  r.relayEvent('fanout-failed');
  assert.deepEqual(seen, ['recovering', 'stopped', 'ok']);
  assert.equal(r.RELAY_LIGHT.ok.color, '#6DBF7E');
  assert.equal(r.RELAY_LIGHT.recovering.color, '#D4854A');
  ['ok', 'recovering', 'stopped'].forEach(function(k) { assert.doesNotMatch(r.RELAY_LIGHT[k].label, /fanout|relay|bridge/i); });
  r.resetRelayStatus();
});
