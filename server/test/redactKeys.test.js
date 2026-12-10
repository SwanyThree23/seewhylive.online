'use strict';

// Stream keys never reach a log: FFmpeg's stderr names the output URL, key
// included, and every fan-out path redacts it before logging.

var test = require('node:test');
var assert = require('node:assert');
var cp = require('child_process');
var fs = require('fs');
var path = require('path');
var rk = require('../lib/redactKeys');

var KEY = 'abcd-1234-efgh-5678-ijkl';

test('redactKeys.redact: known keys and RTMP URL keys become <key>', function() {
  assert.equal(
    rk.redact("Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/" + KEY + "':", [KEY]),
    "Output #0, flv, to 'rtmp://a.rtmp.youtube.com/live2/<key>':");
  // Unknown key: the URL rule still catches it, and stops at ': '.
  assert.equal(
    rk.redact('[flv] rtmps://live-api-s.facebook.com:443/rtmp/FB-1-0-Ab?s_bl=1: Input/output error'),
    '[flv] rtmps://live-api-s.facebook.com:443/rtmp/<key>: Input/output error');
  // A known key outside any URL.
  assert.equal(rk.redact('key=' + KEY + ' rejected', [KEY]), 'key=<key> rejected');
  // Text without keys is unchanged.
  assert.equal(rk.redact('frame=  30 fps=30 q=-1.0', [KEY]), 'frame=  30 fps=30 q=-1.0');
});

test('redactKeys.outputKeys: the key of each FLV output only', function() {
  assert.deepEqual(rk.outputKeys([
    '-re', '-i', 'rtmp://127.0.0.1:1935/live/room',
    '-c', 'copy', '-f', 'flv', 'rtmp://a.rtmp.youtube.com/live2/' + KEY,
    '-c', 'copy', '-f', 'flv', 'rtmp://live.twitch.tv/app/live_1_x',
    '-c', 'copy', '-f', 'hls', '/var/www/html/hls/room/index.m3u8'
  ]), [KEY, 'live_1_x']);
});

test('redactKeys.stream: a key split across chunks is still redacted', async function() {
  var s = rk.stream([KEY]);
  var out = '';
  s.on('data', function(d) { out += d; });
  var line = 'rtmp://live.example.com/app/' + KEY + ': Input/output error\n';
  // Split inside the key, and leave a last line with no newline (flushed at end).
  s.write(line.slice(0, 35));
  s.write(line.slice(35));
  s.write('last line ' + KEY);
  s.end();
  await new Promise(function(r) { s.on('end', r); });
  assert.ok(!out.includes(KEY.slice(4)), 'no part of the key: ' + out);
  assert.equal(out, 'rtmp://live.example.com/app/<key>: Input/output error\nlast line <key>');
});

var HAVE_FFMPEG = cp.spawnSync('ffmpeg', ['-version']).status === 0;

test('redactKeys: real FFmpeg failing to connect names the key; the redacted stream does not',
  { skip: !HAVE_FFMPEG && 'ffmpeg not installed', timeout: 20000 }, async function() {
    // Nothing listens on port 9: the connection fails and FFmpeg reports the URL.
    var url = 'rtmp://127.0.0.1:9/live/' + KEY;
    var ff = cp.spawn('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=5',
      '-t', '1', '-c:v', 'libx264', '-f', 'flv', url], { stdio: ['ignore', 'ignore', 'pipe'] });
    var raw = '';
    var clean = '';
    ff.stderr.on('data', function(d) { raw += d; });
    var red = ff.stderr.pipe(rk.stream(rk.outputKeys(['-f', 'flv', url])));
    red.on('data', function(d) { clean += d; });
    await new Promise(function(r) { red.on('end', r); });
    assert.ok(raw.includes(KEY), 'FFmpeg names the key in its error (the leak): ' + raw);
    assert.ok(!clean.includes(KEY), 'redacted: ' + clean);
    assert.ok(clean.includes('/live/<key>'), clean);
  });

test('redactKeys: every fan-out path redacts FFmpeg stderr before logging', function() {
  var root = path.join(__dirname, '..');
  var rtmp = fs.readFileSync(path.join(root, 'rtmp.js'), 'utf8');
  assert.ok(!/\.stderr\.pipe\((current\.)?logStream/.test(rtmp), 'rtmp.js pipes raw stderr to its log');
  assert.equal((rtmp.match(/stderr\.pipe\(redactKeys\.stream\(/g) || []).length, 2, 'rtmp.js start + restart');

  var routes = fs.readFileSync(path.join(root, 'routes.js'), 'utf8');
  assert.ok(/ffmpeg\.stderr\.pipe\(redactKeys\.stream\(keys\)\)\.on\('data'/.test(routes), 'routes.js fan-out');
  assert.ok(!/ffmpeg\.stderr\.on\('data'/.test(routes), 'routes.js reads raw stderr');

  var fanout = fs.readFileSync(path.join(root, 'rtmpFanoutRoutes.js'), 'utf8');
  assert.ok(/stderr\.pipe\(redactKeys\.stream\(\[plainKey\]\)\)/.test(fanout), 'rtmpFanoutRoutes.js');
  assert.ok(!/ffmpegProcess\.stderr\.on\('data'/.test(fanout), 'rtmpFanoutRoutes.js reads raw stderr');
});
