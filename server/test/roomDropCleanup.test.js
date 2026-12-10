'use strict';

// When the last person leaves a room without "End" (host closed the tab, or
// lost the connection past the 30 s grace), _dropRoomIfEmpty must stop what
// end-broadcast stops. It used to free only the mediasoup router, so the
// RTMP bridge's FFmpeg waited for RTP forever (one stray process and two
// reserved UDP ports per abandoned broadcast). index.js can't be loaded in a
// unit test, so this checks the source, like isoRecorder/ageSafety do.

var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
var start = src.indexOf('function _dropRoomIfEmpty(');
var body = src.slice(start, src.indexOf('\n}\n', start));

test('an emptied room stops its RTMP bridge, guest co-streams and captions', function() {
  assert.ok(start > 0);
  assert.match(body, /bridge\.stopBridge\(roomId\)\.catch\(/);
  assert.match(body, /guestFanout\.stopRoom\(roomId,/);
  assert.match(body, /whisper\.cleanup\(roomId\)/);
  assert.match(body, /_bridgeRefreshTimers\.delete\(roomId\)/);
});

test('it records the end of an abandoned live broadcast', function() {
  assert.match(body, /if \(room\.isLive\) \{[\s\S]*UPDATE rooms SET ended_at = \? WHERE room_id = \? AND ended_at IS NULL/);
});

test('platform fan-outs keep going while OBS still publishes to the room', function() {
  assert.match(body, /if \(!require\('\.\/lib\/ingestStatus'\)\.read\(roomId\)\.connected\) rtmp\.stopFanout\(roomId\)/);
});

test('nothing is stopped while anyone (or a held seat or WHIP feed) remains', function() {
  var guard = body.split('\n')[1];
  assert.match(guard, /room\.viewers\.size \|\| room\.guests\.size \|\| \(room\.whipFeeds && room\.whipFeeds\.size\) \|\| reconnectGrace\.any\(room\)\) return false;/);
  assert.ok(body.indexOf('return false') < body.indexOf('stopBridge'), 'the guard comes first');
});
