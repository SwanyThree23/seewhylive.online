'use strict';
// Watches the apps PM2 runs on this server, so a crash loop is noticed.
//
// `pm2 jlist` prints every app's full settings, secrets included. Only the
// name, status, restart count, memory and CPU are kept; the rest is dropped
// at once and never logged or returned.
//
// A crash loop: an app restarting more than LOOP_RESTARTS times between two
// checks (5 minutes apart), or stuck in "errored". PM2's own manager ("God
// daemon") growing past DAEMON_WARN_MB is reported too: a crash loop makes it
// grow until the server runs out of memory.

var LOOP_RESTARTS = 20;
var DAEMON_WARN_MB = 1024;

function summarize(jlistText) {
  var list;
  try { list = JSON.parse(String(jlistText || '').trim() || '[]'); } catch (e) { return null; }
  if (!Array.isArray(list)) return null;
  return list.map(function(p) {
    var env = (p && p.pm2_env) || {};
    var mon = (p && p.monit) || {};
    return {
      name: String((p && p.name) || env.name || '?').replace(/[^\w .-]/g, '').slice(0, 40),
      status: String(env.status || 'unknown').replace(/[^a-z-]/g, '').slice(0, 20),
      restarts: Number(env.restart_time) || 0,
      memMb: Math.round((Number(mon.memory) || 0) / 1048576),
      cpu: Math.round(Number(mon.cpu) || 0),
    };
  });
}

// PM2's own manager processes ("PM2 v7.1.4: God Daemon ..."), total MB.
function daemonMb(psText) {
  var kb = 0;
  String(psText || '').split('\n').forEach(function(l) {
    var m = /^\s*(\d+)\s+PM2 v[\d.]+: God/.exec(l);
    if (m) kb += Number(m[1]);
  });
  return Math.round(kb / 1024);
}

// Names of apps in a crash loop, comparing two summaries.
function looping(prev, cur) {
  var before = {};
  (prev || []).forEach(function(a) { before[a.name] = a.restarts; });
  return (cur || []).filter(function(a) {
    if (a.status === 'errored') return true;
    return before[a.name] !== undefined && a.restarts - before[a.name] > LOOP_RESTARTS;
  }).map(function(a) { return a.name; });
}

// For the admin "PM2 apps" action: one line per app.
function formatList(jlistText) {
  var apps = summarize(jlistText);
  if (!apps) return 'Could not read the PM2 app list.';
  if (!apps.length) return 'PM2 runs no apps.';
  return apps.map(function(a) {
    return (a.status === 'online' ? '\u2705 ' : '\u26a0\ufe0f ') + a.name + '  ' + a.status + '  \u00b7  ' + a.restarts + ' restarts  \u00b7  ' + a.memMb + ' MB  \u00b7  ' + a.cpu + '% CPU';
  }).join('\n') + '\n\nA restart count that keeps climbing means that app is crashing. Stop it with "pm2 stop <name>" then "pm2 save".';
}

module.exports = { summarize: summarize, daemonMb: daemonMb, looping: looping, formatList: formatList, LOOP_RESTARTS: LOOP_RESTARTS, DAEMON_WARN_MB: DAEMON_WARN_MB };
