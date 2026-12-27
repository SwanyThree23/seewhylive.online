'use strict';
// One clean sound file per person: their ISO recording chunks for one take,
// joined and re-encoded to Opus (.ogg) starting at 0:00. Re-encoding fixes
// the timestamp jumps live RTP leaves in the chunks (which otherwise give
// editors files that claim to be hours long). Opus encodes ~100x realtime.
var spawn = require('child_process').spawn;

var TIMEOUT_MS = 6 * 60 * 1000;
var MAX_RUNNING = 2;
var MAX_INPUTS = 120;               // 10 hours of 5-minute chunks
var running = 0;

function audioName(base) { return String(base || 'recording').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80) + '.ogg'; }

function args(inputs) {
  var a = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
  var fc = '';
  inputs.forEach(function(inp, i) { a.push('-i', inp); fc += '[' + i + ':a:0]'; });
  a.push('-filter_complex', fc + 'concat=n=' + inputs.length + ':v=0:a=1,asetpts=N/SR/TB[a]',
    '-map', '[a]', '-c:a', 'libopus', '-b:a', '96k', '-f', 'ogg', 'pipe:1');
  return a;
}

// Which inputs have a sound track (a person on camera without a mic has none).
function withAudio(inputs, probe, cb) {
  var out = new Array(inputs.length), left = inputs.length;
  if (!left) return cb([]);
  inputs.forEach(function(inp, i) {
    var p;
    try { p = spawn(probe || 'ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', inp], { stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out[i] = false; if (--left === 0) cb(inputs.filter(function(_, j) { return out[j]; })); return; }
    var txt = '';
    var t = setTimeout(function() { try { p.kill('SIGKILL'); } catch (e) {} }, 20000);
    p.stdout.on('data', function(d) { txt += d; });
    p.on('error', function() {});
    p.on('close', function() { clearTimeout(t); out[i] = /\d/.test(txt); if (--left === 0) cb(inputs.filter(function(_, j) { return out[j]; })); });
  });
}

// Streams the .ogg. hooks: start() before the first bytes, data(buf), end(err).
// err.code: busy | none | too-many | timeout | failed. Nothing is sent before an error
// unless bytes were already flowing (then end(err) just closes).
function stream(inputs, hooks, opts) {
  opts = opts || {};
  if (!inputs || !inputs.length) return hooks.end(Object.assign(new Error('nothing'), { code: 'none' }));
  if (inputs.length > MAX_INPUTS) return hooks.end(Object.assign(new Error('too many'), { code: 'too-many' }));
  if (running >= (opts.maxRunning || MAX_RUNNING)) return hooks.end(Object.assign(new Error('busy'), { code: 'busy' }));
  running++;
  withAudio(inputs, opts.ffprobe, function(have) {
    if (!have.length) { running--; return hooks.end(Object.assign(new Error('no sound'), { code: 'none' })); }
    encode(have, hooks, opts);
  });
}

function encode(inputs, hooks, opts) {
  var done = false, started = false, size = 0;
  var ff;
  var finish = function(err) { if (done) return; done = true; running--; clearTimeout(timer); hooks.end(err || null, size); };
  try { ff = spawn(opts.ffmpeg || 'ffmpeg', args(inputs), { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { running--; return hooks.end(Object.assign(e, { code: 'failed' })); }
  var timer = setTimeout(function() { try { ff.kill('SIGKILL'); } catch (e) {} finish(Object.assign(new Error('timeout'), { code: 'timeout' })); }, opts.timeoutMs || TIMEOUT_MS);
  ff.on('error', function(e) { finish(Object.assign(e, { code: 'failed' })); });
  ff.stderr.on('data', function() {});
  ff.stdout.on('data', function(d) {
    if (!started) { started = true; hooks.start(); }
    size += d.length; hooks.data(d);
  });
  ff.on('close', function(code) {
    if (code !== 0 || !size) return finish(Object.assign(new Error('failed'), { code: size ? 'failed' : 'none' }));
    finish(null);
  });
}

module.exports = { stream: stream, withAudio: withAudio, audioName: audioName, args: args, MAX_INPUTS: MAX_INPUTS, _running: function() { return running; } };
