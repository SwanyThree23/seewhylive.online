'use strict';

// Keeps FFmpeg children from outliving the server.
//
// A child started with spawn() keeps running when Node dies: after a crash
// (uncaughtException → process.exit) or a SIGKILL/OOM kill it is re-parented
// to init and goes on holding the room's local RTMP path, or pushing a dead
// feed to YouTube/Twitch. So:
//   - spawn() here starts and tracks a child; every tracked child is
//     SIGKILLed when this process exits for any reason that runs 'exit'.
//   - each tracked child also gets a pid file; on the next start, reapStale()
//     kills those a hard-killed server could not, checking the process is
//     still the same one (start time) before touching it.

var childProcess = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');

var live = new Map(); // pid -> ChildProcess
var installed = false;
var log = null; // set by install()

function pidDir() {
  return process.env.CHILD_PID_DIR || path.join(os.tmpdir(), 'seewhy-children');
}

// Kernel start time of pid (clock ticks since boot), or '' where /proc is
// missing (non-Linux) or the process is gone. Pid + start time names one
// process for good, even after the pid is reused.
function startTime(pid) {
  try {
    var stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
    // Field 2 (comm) may hold spaces/parens: fields resume after the last ')'.
    // starttime is field 22, i.e. index 19 of the fields that follow it.
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] || '';
  } catch (e) {
    return '';
  }
}

function track(child) {
  if (!child || !child.pid) return child; // spawn failed (e.g. ENOENT): nothing to track
  var pid = child.pid;
  var file = path.join(pidDir(), String(pid));
  live.set(pid, child);
  try {
    fs.mkdirSync(pidDir(), { recursive: true });
    // "<child start> <owner pid> <owner start>": another live server's
    // children are never swept, only those whose owner is gone.
    fs.writeFileSync(file, [startTime(pid), process.pid, startTime(process.pid)].join(' '));
  } catch (e) { /* no pid file: still killed on exit, just not swept after SIGKILL */ }
  child.once('exit', function() {
    live.delete(pid);
    try { fs.unlinkSync(file); } catch (e) {}
  });
  return child;
}

function spawn(cmd, args, opts) {
  var child = childProcess.spawn(cmd, args, opts);
  // A ChildProcess 'error' with no listener throws, and takes the server down
  // (e.g. ffmpeg missing: ENOENT). And when the start itself fails, Node fires
  // 'error' and 'close' but never 'exit', which every caller waits on to
  // restart or clean up, so a failed start is reported as an exit too.
  child.on('error', function(err) {
    if (log) log.error('[childReaper] ' + cmd + ': ' + err.message);
    if (!child.pid && !child._reaperExited) {
      child._reaperExited = true;
      child.emit('exit', typeof err.errno === 'number' ? err.errno : 1, null);
    }
  });
  return track(child);
}

// Synchronous: safe inside process.on('exit').
function killAll() {
  live.forEach(function(child, pid) {
    try { process.kill(pid, 'SIGKILL'); } catch (e) {}
    try { fs.unlinkSync(path.join(pidDir(), String(pid))); } catch (e) {}
  });
  live.clear();
}

// Kill children a previous server left behind. Returns how many were killed.
function reapStale() {
  var dir = pidDir();
  var names;
  try { names = fs.readdirSync(dir); } catch (e) { return 0; }
  var killed = 0;
  names.forEach(function(name) {
    var pid = Number(name);
    if (!Number.isInteger(pid) || pid <= 1 || live.has(pid)) return;
    var file = path.join(dir, name);
    var rec = [];
    try { rec = fs.readFileSync(file, 'utf8').trim().split(' '); } catch (e) {}
    var childStart = rec[0], ownerPid = Number(rec[1]), ownerStart = rec[2];
    // Owner still running (another server on this host, or a test run): not ours.
    if (ownerPid && ownerPid !== process.pid && ownerStart && startTime(ownerPid) === ownerStart) return;
    // Only a process with the recorded start time is the child that was started.
    if (childStart && startTime(pid) === childStart) {
      try { process.kill(pid, 'SIGKILL'); killed += 1; } catch (e) {}
    }
    try { fs.unlinkSync(file); } catch (e) {}
  });
  return killed;
}

// Call once at server start.
function install(logger) {
  if (installed) return;
  installed = true;
  log = logger || null;
  process.on('exit', killAll);
  var n = reapStale();
  if (n && logger) logger.warn('[childReaper] killed ' + n + ' FFmpeg process(es) left by a previous run');
}

module.exports = { spawn: spawn, track: track, killAll: killAll, reapStale: reapStale, install: install, _live: live };
