'use strict';

// lib/childReaper: FFmpeg children must not outlive the server, whether it
// exits (crash path) or is SIGKILLed (swept on the next start) — and a sweep
// must never touch another live server's children or a reused pid.
// Uses `sleep` as the child: the reaper does not care what the child runs.

var test = require('node:test');
var assert = require('node:assert');
var cp = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');

var REAPER = path.join(__dirname, '..', 'lib', 'childReaper.js');
var LINUX = fs.existsSync('/proc/self/stat');

function alive(pid) {
  try {
    // A zombie still answers kill(0); it counts as dead here.
    var stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2)[0] !== 'Z';
  } catch (e) { return false; }
}

function waitFor(fn, ms) {
  var end = Date.now() + (ms || 3000);
  return new Promise(function(resolve) {
    (function poll() {
      if (fn() || Date.now() > end) return resolve(fn());
      setTimeout(poll, 50);
    })();
  });
}

// A "server": installs the reaper, starts a tracked sleep, prints its pid,
// then does what `then` says.
function server(dir, then) {
  var code = 'var r = require(' + JSON.stringify(REAPER) + '); r.install();' +
    'var c = r.spawn("sleep", ["60"], { stdio: "ignore" });' +
    'console.log(c.pid);' + then;
  return cp.spawn(process.execPath, ['-e', code], {
    env: Object.assign({}, process.env, { CHILD_PID_DIR: dir }),
    stdio: ['ignore', 'pipe', 'inherit']
  });
}

function childPid(proc) {
  return new Promise(function(resolve) {
    proc.stdout.once('data', function(d) { resolve(Number(String(d).trim())); });
  });
}

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'reaper-')); }

test('childReaper: a crashing server takes its FFmpeg children with it', { skip: !LINUX }, async function() {
  var dir = tmp();
  var srv = server(dir, 'setTimeout(function(){ throw new Error("boom"); }, 100);');
  var pid = await childPid(srv);
  assert.ok(alive(pid), 'child started');
  await new Promise(function(r) { srv.once('exit', r); });
  assert.equal(await waitFor(function() { return !alive(pid); }), true, 'child killed on exit');
  assert.deepEqual(fs.readdirSync(dir), [], 'pid file removed');
});

test('childReaper: children of a SIGKILLed server are swept on the next start', { skip: !LINUX }, async function() {
  var dir = tmp();
  var srv = server(dir, 'setInterval(function(){}, 1000);');
  var pid = await childPid(srv);
  srv.kill('SIGKILL');
  await new Promise(function(r) { srv.once('exit', r); });
  await new Promise(function(r) { setTimeout(r, 200); });
  assert.ok(alive(pid), 'SIGKILL leaves the child running (the problem)');

  var out = cp.execFileSync(process.execPath, ['-e',
    'console.log(require(' + JSON.stringify(REAPER) + ').reapStale())'],
    { env: Object.assign({}, process.env, { CHILD_PID_DIR: dir }) });
  assert.equal(String(out).trim(), '1');
  assert.equal(await waitFor(function() { return !alive(pid); }), true, 'orphan killed');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('childReaper: a sweep never touches a live server\'s children', { skip: !LINUX }, async function() {
  var dir = tmp();
  // Like index.js: SIGTERM → process.exit, which runs the 'exit' handler.
  var srv = server(dir, 'setInterval(function(){}, 1000); process.on("SIGTERM", function(){ process.exit(0); });');
  var pid = await childPid(srv);
  try {
    var out = cp.execFileSync(process.execPath, ['-e',
      'console.log(require(' + JSON.stringify(REAPER) + ').reapStale())'],
      { env: Object.assign({}, process.env, { CHILD_PID_DIR: dir }) });
    assert.equal(String(out).trim(), '0');
    assert.ok(alive(pid), 'other server\'s child still running');
    assert.deepEqual(fs.readdirSync(dir), [String(pid)], 'its pid file kept');
  } finally {
    srv.kill('SIGTERM');
    await new Promise(function(r) { srv.once('exit', r); });
  }
  assert.equal(await waitFor(function() { return !alive(pid); }, 10000), true, "child stopped with its server (slow CI machines get 10 s)");
});

test('childReaper: a reused pid (different start time) is left alone', { skip: !LINUX }, async function() {
  var dir = tmp();
  var other = cp.spawn('sleep', ['60'], { stdio: 'ignore' });
  try {
    // Recorded as ours by an owner that is gone, but with another start time.
    fs.writeFileSync(path.join(dir, String(other.pid)), '1 999999999 1');
    process.env.CHILD_PID_DIR = dir;
    var reaper = require(REAPER);
    assert.equal(reaper.reapStale(), 0);
    assert.ok(alive(other.pid), 'unrelated process untouched');
    assert.deepEqual(fs.readdirSync(dir), [], 'stale pid file cleared');
  } finally {
    delete process.env.CHILD_PID_DIR;
    other.kill('SIGKILL');
  }
});

test('childReaper: every in-server FFmpeg spawn goes through the reaper', function() {
  var root = path.join(__dirname, '..');
  ['rtmp.js', 'routes.js', 'rtmpFanoutRoutes.js', 'mediasoup-rtmp-bridge.js', 'lib/isoRecorder.js', 'index.js'].forEach(function(f) {
    var src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/require\(['"]child_process['"]\)\.spawn\(|\{\s*spawn\s*\}\s*=\s*require\(['"]child_process['"]\)|spawn\s*=\s*require\(['"]child_process['"]\)\.spawn;/.test(src),
      f + ' spawns without childReaper');
  });
});

test('childReaper: a command that cannot start neither crashes nor hangs callers', async function() {
  var reaper = require(REAPER);
  var c = reaper.spawn('no-such-ffmpeg-binary', ['-version'], { stdio: 'ignore' });
  var exit = await new Promise(function(resolve) { c.on('exit', function(code, sig) { resolve([code, sig]); }); });
  assert.equal(c.pid, undefined);
  assert.ok(typeof exit[0] === 'number' && exit[0] !== 0, 'non-zero exit code: ' + exit[0]);
  assert.equal(exit[1], null);
});
