'use strict';
// Public status page data (GET /api/status, frontend/status.html).
//
// Every minute the server checks its parts and writes one row to
// status_samples: 1 = working, 0 = not working, NULL = not set up on this
// server. A minute with no row at all means the server itself was down, so
// it counts as down for every part. Admins post incidents with updates.
// Nothing private is shown: no counts of people, no hostnames, no errors.

var COMPONENTS = [
  { id: 'app', name: 'Website & live rooms' },
  { id: 'db', name: 'Accounts & data' },
  { id: 'video', name: 'Video & audio' },
  { id: 'obs', name: 'OBS / encoder streaming' }
];
var DAY = 86400000;
var KEEP_DAYS = 90;
var STATES = ['investigating', 'identified', 'monitoring', 'resolved'];

// deps: { db, now, checks: { db(), video(), obs() -> Promise<true|false|null> } }
function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS status_samples (minute INTEGER PRIMARY KEY, app INTEGER, db INTEGER, video INTEGER, obs INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS status_incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, impact TEXT NOT NULL, components TEXT, ' +
    'status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, resolved_at INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS status_updates (id INTEGER PRIMARY KEY AUTOINCREMENT, incident_id INTEGER NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL)');

  var latest = { app: 1, db: null, video: null, obs: null, at: 0 };
  function withTimeout(p, ms) {
    return Promise.race([Promise.resolve().then(p).then(function(v) { return v === null || v === undefined ? null : (v ? 1 : 0); }, function() { return 0; }),
      new Promise(function(r) { setTimeout(function() { r(0); }, ms); })]);
  }
  function sample() {
    var c = deps.checks || {};
    return Promise.all(['db', 'video', 'obs'].map(function(k) { return c[k] ? withTimeout(c[k], 4000) : Promise.resolve(null); })).then(function(v) {
      var minute = Math.floor(now() / 60000);
      latest = { app: 1, db: v[0], video: v[1], obs: v[2], at: now() };
      db.prepare('INSERT OR REPLACE INTO status_samples (minute, app, db, video, obs) VALUES (?,1,?,?,?)').run(minute, v[0], v[1], v[2]);
      if (minute % 60 === 0) db.prepare('DELETE FROM status_samples WHERE minute < ?').run(minute - KEEP_DAYS * 1440);
      return latest;
    });
  }

  // Uptime per component per day. A day's denominator is the minutes since
  // monitoring began (or since midnight UTC for today), so a server that was
  // off shows as down for those minutes.
  function days(n) {
    var t = now();
    var first = db.prepare('SELECT MIN(minute) AS m FROM status_samples').get().m;
    var out = [];
    var today0 = Math.floor(t / DAY) * DAY;
    for (var i = n - 1; i >= 0; i--) {
      var d0 = today0 - i * DAY, d1 = Math.min(d0 + DAY, t);
      var m0 = Math.floor(d0 / 60000), m1 = Math.floor(d1 / 60000);
      if (first == null || m1 <= first) { out.push({ day: new Date(d0).toISOString().slice(0, 10), expected: 0 }); continue; }
      var from = Math.max(m0, first);
      var r = db.prepare('SELECT COUNT(*) AS n, SUM(app) AS app, SUM(CASE WHEN db IS NULL THEN 1 ELSE db END) AS db, SUM(CASE WHEN video IS NULL THEN 1 ELSE video END) AS video, ' +
        'SUM(CASE WHEN obs IS NULL THEN 1 ELSE obs END) AS obs, SUM(CASE WHEN obs IS NULL THEN 0 ELSE 1 END) AS obsSet, SUM(CASE WHEN db IS NULL THEN 0 ELSE 1 END) AS dbSet, SUM(CASE WHEN video IS NULL THEN 0 ELSE 1 END) AS videoSet ' +
        'FROM status_samples WHERE minute >= ? AND minute < ?').get(from, m1);
      // The minute in progress may not be sampled yet: allow one.
      var expected = Math.max(r.n, m1 - from - 1);
      out.push({ day: new Date(d0).toISOString().slice(0, 10), expected: expected, n: r.n, app: r.app || 0, db: r.db || 0, video: r.video || 0, obs: r.obs || 0,
        set: { db: r.dbSet > 0, video: r.videoSet > 0, obs: r.obsSet > 0 } });
    }
    return out;
  }
  function pct(up, exp) { return exp > 0 ? Math.max(0, Math.min(100, Math.round(up / exp * 10000) / 100)) : null; }

  function incidentView(r, withUpdates) {
    var v = { id: r.id, title: r.title, impact: r.impact, status: r.status, components: r.components ? r.components.split(',') : [], createdAt: r.created_at, updatedAt: r.updated_at, resolvedAt: r.resolved_at };
    if (withUpdates) v.updates = db.prepare('SELECT status, body, at FROM status_updates WHERE incident_id = ? ORDER BY at DESC, id DESC').all(r.id);
    return v;
  }
  function incidents(sinceDays) {
    var since = now() - (sinceDays || 14) * DAY;
    return db.prepare('SELECT * FROM status_incidents WHERE resolved_at IS NULL OR resolved_at > ? ORDER BY created_at DESC LIMIT 30').all(since).map(function(r) { return incidentView(r, true); });
  }

  function publicStatus() {
    var d = days(KEEP_DAYS);
    var open = incidents(14).filter(function(i) { return !i.resolvedAt; });
    var fresh = now() - latest.at < 3 * 60000;
    var comps = COMPONENTS.map(function(c) {
      var cur = c.id === 'app' ? 1 : latest[c.id];
      var setUp = c.id === 'app' || d.some(function(x) { return x.set && x.set[c.id]; }) || cur !== null;
      var hit = open.filter(function(i) { return i.components.indexOf(c.id) !== -1; });
      var state = !setUp ? 'not-set-up' : !fresh ? 'unknown' : cur === 0 ? 'down' : hit.some(function(i) { return i.impact === 'major'; }) ? 'down' : hit.length ? 'degraded' : 'up';
      var sum = function(list) { var u = 0, e = 0; list.forEach(function(x) { if (x.expected) { u += x[c.id]; e += x.expected; } }); return pct(u, e); };
      return { id: c.id, name: c.name, state: state, uptime24h: setUp ? sum(d.slice(-1)) : null, uptime90d: setUp ? sum(d) : null,
        days: setUp ? d.map(function(x) { return { day: x.day, uptime: pct(x[c.id], x.expected) }; }) : [] };
    });
    var states = comps.filter(function(c) { return c.state !== 'not-set-up'; }).map(function(c) { return c.state; });
    var overall = states.indexOf('down') !== -1 ? 'outage' : states.indexOf('degraded') !== -1 || states.indexOf('unknown') !== -1 ? 'degraded' : 'operational';
    return { overall: overall, components: comps, incidents: incidents(14), updatedAt: latest.at || null };
  }

  // History: incidents over the last 90 days, newest first, grouped by month,
  // with how long each lasted, plus each month's uptime per part.
  function history() {
    var since = now() - KEEP_DAYS * DAY;
    var rows = db.prepare('SELECT * FROM status_incidents WHERE created_at > ? ORDER BY created_at DESC LIMIT 200').all(since);
    var d = days(KEEP_DAYS);
    var months = {};
    var month = function(ms) { return new Date(ms).toISOString().slice(0, 7); };
    d.forEach(function(x) {
      var k = x.day.slice(0, 7);
      var m = months[k] || (months[k] = { month: k, incidents: [], sums: { expected: 0, app: 0, db: 0, video: 0, obs: 0 }, set: {} });
      m.sums.expected += x.expected || 0;
      COMPONENTS.forEach(function(c) { m.sums[c.id] += x[c.id] || 0; if (c.id === 'app' || (x.set && x.set[c.id])) m.set[c.id] = true; });
    });
    rows.forEach(function(r) {
      var k = month(r.created_at);
      var m = months[k] || (months[k] = { month: k, incidents: [], sums: { expected: 0 }, set: {} });
      var v = incidentView(r, true);
      v.minutes = r.resolved_at ? Math.max(1, Math.round((r.resolved_at - r.created_at) / 60000)) : null;
      m.incidents.push(v);
    });
    var list = Object.keys(months).sort().reverse().map(function(k) {
      var m = months[k];
      return { month: k, incidents: m.incidents, uptime: COMPONENTS.map(function(c) {
        return { id: c.id, name: c.name, uptime: m.set[c.id] ? pct(m.sums[c.id] || 0, m.sums.expected) : null };
      }) };
    }).filter(function(m) { return m.incidents.length || m.uptime.some(function(u) { return u.uptime != null; }); });
    return { days: KEEP_DAYS, months: list, total: rows.length };
  }

  function bad(msg) { var e = new Error(msg); e.status = 400; return e; }
  function createIncident(o) {
    var title = String(o.title || '').trim().slice(0, 140);
    if (!title) throw bad('Give the incident a short title.');
    var impact = o.impact === 'major' ? 'major' : 'minor';
    var comps = (Array.isArray(o.components) ? o.components : []).filter(function(c) { return COMPONENTS.some(function(x) { return x.id === c; }); });
    var body = String(o.body || '').trim().slice(0, 2000) || 'We are looking into it.';
    var t = now();
    var id = db.prepare('INSERT INTO status_incidents (title, impact, components, status, created_at, updated_at) VALUES (?,?,?,?,?,?)').run(title, impact, comps.join(','), 'investigating', t, t).lastInsertRowid;
    db.prepare('INSERT INTO status_updates (incident_id, status, body, at) VALUES (?,?,?,?)').run(id, 'investigating', body, t);
    return incidentView(db.prepare('SELECT * FROM status_incidents WHERE id = ?').get(id), true);
  }
  function updateIncident(id, o) {
    var r = db.prepare('SELECT * FROM status_incidents WHERE id = ?').get(Number(id));
    if (!r) { var e = new Error('Not found.'); e.status = 404; throw e; }
    var status = STATES.indexOf(o.status) !== -1 ? o.status : r.status;
    var body = String(o.body || '').trim().slice(0, 2000);
    if (!body) throw bad('Write a short update.');
    var t = now();
    db.prepare('UPDATE status_incidents SET status = ?, updated_at = ?, resolved_at = ? WHERE id = ?').run(status, t, status === 'resolved' ? t : null, r.id);
    db.prepare('INSERT INTO status_updates (incident_id, status, body, at) VALUES (?,?,?,?)').run(r.id, status, body, t);
    return incidentView(db.prepare('SELECT * FROM status_incidents WHERE id = ?').get(r.id), true);
  }

  var timer = null;
  function start() {
    if (timer) return;
    // First check after boot has settled (video workers start asynchronously).
    timer = setTimeout(function() {
      sample().catch(function() {});
      timer = setInterval(function() { sample().catch(function() {}); }, 60000);
      if (timer.unref) timer.unref();
    }, 30000);
    if (timer.unref) timer.unref();
  }
  function stop() { if (timer) { clearTimeout(timer); clearInterval(timer); } timer = null; }

  return { sample: sample, publicStatus: publicStatus, history: history, createIncident: createIncident, updateIncident: updateIncident, incidents: incidents, start: start, stop: stop, COMPONENTS: COMPONENTS, STATES: STATES };
}

module.exports = { create: create, COMPONENTS: COMPONENTS };
