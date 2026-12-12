// Pure helpers for the agency team dashboard (tested in server/test).

// SVG path for a single-series sparkline of viewer counts.
export function sparkPath(samples, w, h) {
  var v = (samples || []).map(function (x) { return Math.max(0, Number(x) || 0); });
  if (v.length < 2) return '';
  var max = Math.max.apply(null, v) || 1, pad = 2;
  return v.map(function (y, i) {
    var px = (i / (v.length - 1)) * w;
    var py = h - pad - (y / max) * (h - pad * 2);
    return (i ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
  }).join(' ');
}

// "3 watching" / "1 watching" / "No one watching yet"
export function watchingLabel(n) {
  n = Math.max(0, Math.round(Number(n) || 0));
  return n ? n.toLocaleString('en-US') + ' watching' : 'No one watching yet';
}

// "Live 2d ago" style hint for creators who are not live.
export function lastLiveLabel(ms, now) {
  if (!ms) return 'No broadcasts in 30 days';
  var d = Math.floor(((now || Date.now()) - ms) / 86400000);
  return d < 1 ? 'Live today' : d === 1 ? 'Live yesterday' : 'Live ' + d + 'd ago';
}

// What to tell someone the dashboard refused.
export function accessMessage(status) {
  if (status === 401) return 'Sign in to see your team.';
  if (status === 403) return "Only this workspace's owner or admins can see the team dashboard.";
  if (status === 503) return "We couldn't check your access just now. Try again in a minute.";
  return '';
}
