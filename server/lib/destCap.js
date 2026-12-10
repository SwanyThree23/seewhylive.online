'use strict';

// Plan cap on how many other platforms a host streams to at once. Shared by
// the in-room go-live fan-out; /api/fanout-start refuses outright instead,
// because there nothing else is at stake. Going live never fails on the cap:
// the extra destinations are left out and the host is told why.

function capDestinations(list, cap) {
  var all = Array.isArray(list) ? list : [];
  var n = (typeof cap === 'number' && cap >= 0) ? cap : Infinity;
  if (all.length <= n) return { kept: all, dropped: 0, message: null };
  var dropped = all.length - n;
  return {
    kept: all.slice(0, n),
    dropped: dropped,
    message: 'Your plan streams to ' + n + ' other platform' + (n === 1 ? '' : 's') + ' at once, so ' +
      dropped + ' ' + (dropped === 1 ? 'was' : 'were') + ' left out. Upgrade for more.'
  };
}

module.exports = { capDestinations: capDestinations };
