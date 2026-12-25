// The public status page (/status). Data: GET /api/status (server/lib/statusMonitor.js).
var $ = function(id) { return document.getElementById(id); };
var esc = function(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var OVERALL = { operational: '✓ Everything is working', degraded: '⚠ Some things aren’t working fully', outage: '✕ Something is down', offline: '✕ We can’t reach the service right now' };
var STATE = { up: '● Working', degraded: '▲ Having trouble', down: '✕ Down', unknown: '? Checking', 'not-set-up': '— Not offered yet' };
var cls = function(u) { return u == null ? '' : u >= 99.9 ? 'g' : u >= 99 ? 'w' : u >= 95 ? 's' : 'c'; };
var fmtDay = function(d) { return new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }); };
var fmtTime = function(t) { return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

function render(s) {
  var b = $('banner'); b.className = 'banner ' + s.overall; b.textContent = OVERALL[s.overall] || s.overall;
  var incs = (s.incidents || []);
  $('incidents').innerHTML = incs.map(function(i) {
    return '<div class="card inc"><div class="row"><h3>' + esc(i.title) + '</h3><span class="pill ' + (i.resolvedAt ? 'up' : i.impact === 'major' ? 'down' : 'degraded') + '">' +
      (i.resolvedAt ? '✓ Resolved' : i.impact === 'major' ? '✕ Major' : '▲ Minor') + '</span></div>' +
      (i.updates || []).map(function(u) { return '<div class="upd"><b>' + esc(u.status) + '</b> · <span class="muted">' + esc(fmtTime(u.at)) + '</span><br>' + esc(u.body) + '</div>'; }).join('') + '</div>';
  }).join('');
  $('components').innerHTML = s.components.map(function(c) {
    var bars = c.days.length ? '<div class="bars" role="img" aria-label="' + esc(c.name + ': ' + (c.uptime90d == null ? 'no data' : c.uptime90d + '% up over 90 days')) + '">' +
      c.days.map(function(d) { return '<span class="bar ' + cls(d.uptime) + '" tabindex="-1" data-tip="' + esc(fmtDay(d.day) + ' · ' + (d.uptime == null ? 'No data' : d.uptime + '% up')) + '"></span>'; }).join('') + '</div>' +
      '<div class="axis"><span>90 days ago</span><span>' + (c.uptime90d == null ? '' : c.uptime90d + '% up') + '</span><span>Today</span></div>' +
      '<details><summary>Daily numbers</summary><table><tr><th>Day (UTC)</th><th>Up</th></tr>' +
      c.days.slice().reverse().filter(function(d) { return d.uptime != null; }).map(function(d) { return '<tr><td>' + esc(d.day) + '</td><td>' + d.uptime + '%</td></tr>'; }).join('') + '</table></details>' : '';
    return '<div class="row"><span class="name">' + esc(c.name) + '</span><span class="pill ' + c.state + '">' + (STATE[c.state] || c.state) + '</span></div>' + bars;
  }).join('<hr style="border:0;border-top:1px solid var(--line);margin:4px 0;width:100%">');
  $('updated').textContent = s.updatedAt ? 'Last checked ' + fmtTime(s.updatedAt) + ' · refreshes every minute' : '';
}
function load() {
  fetch('/api/status', { cache: 'no-store' }).then(function(r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(render).catch(function() {
    var b = $('banner'); b.className = 'banner offline'; b.textContent = OVERALL.offline;
  });
}
document.addEventListener('pointerover', function(e) {
  var t = e.target.getAttribute && e.target.getAttribute('data-tip'); var tip = $('tip');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t; tip.style.display = 'block';
  var r = e.target.getBoundingClientRect();
  tip.style.left = Math.max(4, Math.min(window.innerWidth - tip.offsetWidth - 4, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
  tip.style.top = (r.top - tip.offsetHeight - 6) + 'px';
});
load();
setInterval(load, 60000);
