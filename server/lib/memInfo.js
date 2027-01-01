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
module.exports = { available: available };
