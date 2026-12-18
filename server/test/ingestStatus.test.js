'use strict';
// The pill's accuracy rests on two things: the hooks in routes.js record state
// through observe(), and /ingest-status reports exactly that state. These tests
// pin both — including that ingestStatus never registers the hook paths itself
// (doing so would shadow routes.js and stop streams going live).
var test = require('node:test');
var assert = require('node:assert');
var is = require('../lib/ingestStatus');

var ROOM = '3f1c2a9e-5b7d-4e2a-9c1f-0a2b3c4d5e6f';

function call(method, path, body, statusCode) {
  var finishHandlers = [];
  var res = {
    statusCode: 200,
    on: function(ev, fn) { if (ev === 'finish') finishHandlers.push(fn); },
    finish: function(code) {
      res.statusCode = code === undefined ? res.statusCode : code;
      finishHandlers.forEach(function(fn) { fn(); });
    }
  };
  var req = { method: method, path: path, body: body };
  var nexted = false;
  is.observe()(req, res, function() { nexted = true; });
  assert.strictEqual(nexted, true, 'observe must always continue the chain');
  return res;
}

test('a ready hook marks the room connected, a done hook clears it', function() {
  var body = { path: 'live/' + ROOM, query: 'key=abc' };
  call('POST', '/rtmp/auth', body).finish(200);
  var s = is.read(ROOM);
  assert.strictEqual(s.connected, true);
  assert.strictEqual(s.source, 'encoder');
  assert.strictEqual(s.known, true);

  call('POST', '/rtmp/done', body).finish(200);
  assert.strictEqual(is.read(ROOM).connected, false);
});

test('a refused hook (403) leaves the pill untouched', function() {
  var room = '9d8c7b6a-5b7d-4e2a-9c1f-0a2b3c4d5e6f';
  call('POST', '/rtmp/auth', { path: 'live/' + room, query: 'key=abc' }).finish(200);
  assert.strictEqual(is.read(room).connected, true);

  call('POST', '/rtmp/done', { path: 'live/' + room, query: 'key=abc' }).finish(403);
  assert.strictEqual(is.read(room).connected, true, 'a rejected callback must not clear a live publish');
});

test('the SFU bridge never turns the RTMP pill green', function() {
  var room = 'b7e4c1a2-3d5f-4a6b-8c9d-0e1f2a3b4c5d';
  call('POST', '/rtmp/auth', { path: 'live/' + room, query: 'key=abc&src=sfu' }).finish(200);
  assert.strictEqual(is.read(room).connected, false);
  assert.strictEqual(is.read(room).known, false);
});

test('an unknown room reads as not connected, never as stale green', function() {
  var s = is.read('c1d2e3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f');
  assert.strictEqual(s.connected, false);
  assert.strictEqual(s.known, false);
  assert.strictEqual(s.stale, false);
});

test('ingestStatus does not register the hook routes (they belong to routes.js)', function() {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'lib', 'ingestStatus.js'), 'utf8');
  assert.strictEqual(/router\.post\(/.test(src), false, 'a hook route here would shadow routes.js and stop streams going live');
  assert.strictEqual(/router\.get\('\/ingest-status'/.test(src), true);
});
test('reader counts come from the MediaMTX poll and go stale', async function () {
  var ing = require('../lib/ingestStatus');
  ing._reset();
  var t = 5000000;
  ing._setNow(function () { return t; });
  var list = function () { return Promise.resolve({ ok: true, paths: [{ name: 'live/roomR', ready: true, readers: 3 }, { name: 'other/x', ready: true, readers: 9 }] }); };
  await ing.refresh(list); // nothing watched, not forced: no poll
  assert.strictEqual(ing.read('roomR').readers, null);
  await ing.refresh(list, { always: true });
  assert.strictEqual(ing.read('roomR').readers, 3);
  assert.strictEqual(ing.readers('x'), null);
  t += ing.STALE_MS + 1;
  assert.strictEqual(ing.read('roomR').readers, null);
  ing._setNow(null); ing._reset();
});
