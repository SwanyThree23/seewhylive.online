'use strict';
// MemAvailable from /proc/meminfo, in bytes: what programs can still get,
// counting file cache the system hands back on demand. 0 where there's no
// such file (not Linux) or it can't be read.
function available(text) {
  try {
    var t = text != null ? String(text) : require('fs').readFileSync('/proc/meminfo', 'utf8');
    var m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(t);
    return m ? Number(m[1]) * 1024 : 0;
  } catch (e) { return 0; }
}
// `ps -eo rss=,pcpu=,comm= --sort=-rss` output -> the biggest programs, with
// same-named ones added together (e.g. many worker processes), as text.
function topProcesses(text, n) {
  var by = {};
  String(text || '').split('\n').forEach(function (line) {
    var m = /^\s*(\d+)\s+([\d.]+)\s+(.+?)\s*$/.exec(line);
    if (!m) return;
    var name = m[3].replace(/[^\w.\-:\/ ]/g, '?').slice(0, 32);
    var e = by[name] || (by[name] = { name: name, kb: 0, cpu: 0, count: 0 });
    e.kb += Number(m[1]); e.cpu += Number(m[2]); e.count++;
  });
  var rows = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.kb - a.kb; }).slice(0, n || 10);
  if (!rows.length) return 'No programs listed.';
  return ['MEMORY    CPU   PROGRAM'].concat(rows.map(function (r) {
    var mb = Math.round(r.kb / 1024);
    return (String(mb) + ' MB').padEnd(10) + (r.cpu.toFixed(0) + '%').padEnd(6) + r.name + (r.count > 1 ? ' (x' + r.count + ')' : '');
  })).join('\n');
}
module.exports = { available: available, topProcesses: topProcesses };
