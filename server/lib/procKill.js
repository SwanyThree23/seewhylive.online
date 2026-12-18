'use strict';
// Stop an FFmpeg child for good: SIGTERM first (lets it close the RTMP
// connection cleanly), SIGKILL if it is still running after graceMs.
//
// FFmpeg reading RTP or RTMP that has stopped arriving can sit in a blocking
// read and never act on SIGTERM. Without the SIGKILL the process kept
// publishing the program feed (and holding its ports) after the host pressed
// End. Safe to call on a process that already exited or is null.

var DEFAULT_GRACE_MS = 3000;

function running(p) {
  return !!p && p.exitCode == null && p.signalCode == null;
}

function stop(p, graceMs) {
  if (!running(p)) return false;
  try { p.kill('SIGTERM'); } catch (e) { return false; }
  var t = setTimeout(function() {
    if (running(p)) { try { p.kill('SIGKILL'); } catch (e) { /* gone */ } }
  }, graceMs == null ? DEFAULT_GRACE_MS : graceMs);
  if (t.unref) t.unref();
  if (typeof p.once === 'function') p.once('exit', function() { clearTimeout(t); });
  return true;
}

module.exports = { stop: stop, running: running, DEFAULT_GRACE_MS: DEFAULT_GRACE_MS };
