'use strict';
// Key-shaped samples are built at run time so no token-like literal sits in the repo.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var safetyLib = require('../lib/safety');
var g = safetyLib.guardSecrets;

var mix = function(n) { var s = ''; for (var i = 0; i < n; i++) s += 'a7Kq'[i % 4]; return s; };
var five = ['ab1c', 'd2ef', 'g3hi', 'j4kl', 'm5no'].join('-');

test('stream keys and ingest URLs with a key are hidden', function() {
  [
    'my key is ' + five,
    'use rtmp://a.example.com/live2/' + mix(20),
    'rtmp://ingest.example.com/live?key=' + mix(12),
    'live_' + '123456' + '_' + mix(24),
    'stream_key=' + mix(10),
  ].forEach(function(t) {
    var r = g(t);
    assert.strictEqual(r.hidden, true, t);
    assert.match(r.text, /\[key hidden\]/);
    assert.doesNotMatch(r.text, new RegExp(mix(10)));
  });
});

test('API keys are hidden', function() {
  ['sk' + '-' + mix(30), 'sk' + '_live_' + mix(24), 'sk' + '-or-v1-' + mix(40), 'AK' + 'IA' + 'ABCDEFGHIJ234567', 'gh' + 'p_' + mix(36), 'AI' + 'za' + mix(35), 'here: ' + mix(40) + '9']
    .forEach(function(t) { assert.strictEqual(g(t).hidden, true, t); });
});

test('ordinary chat, room links and video links pass untouched', function() {
  [
    'gg that was 21 points, see you at 9pm',
    'join https://seewhylive.online/?room=2c5a971c-de8b-492a-af7d-8d2da88e9f32',
    '2c5a971c-de8b-492a-af7d-8d2da88e9f32',
    'watch https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'server is rtmp://seewhylive.online/live',
    'supercalifragilisticexpialidociousandmore words',
  ].forEach(function(t) {
    var r = g(t);
    assert.strictEqual(r.hidden, false, t);
    assert.strictEqual(r.text, t);
  });
});

test('room chat, lounge and DMs run the guard for every role, and log no value', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var n = (src.match(/safetyLib\.guardSecrets\(/g) || []).length;
  assert.ok(n >= 4, 'room chat, lounge, DM thread and DM request: ' + n);
  // The room-chat check sits before the role-gated contact guard.
  var at = src.indexOf('var _sg = safetyLib.guardSecrets(message)');
  assert.ok(at > 0 && at < src.indexOf("var _cg = safetyLib.guardChat(message)"));
  assert.match(src, /safety\.audit\(userId, 'chat_guard', userId, roomId, 'secret'\)/);
});
