'use strict';
// Monthly goals for a workspace: standing targets (streams, hours, viewers,
// follows, earnings) and this month's progress toward them, from the same
// SQLite rows the dashboard's overview reads (broadcasts, creator_earnings,
// stamped with workspace_id by lib/workspaceData.js). Who may read or set
// them is decided in routes/workspaces.js.

var cd = require('./creatorDashboard');

var METRICS = ['broadcasts', 'hoursStreamed', 'viewers', 'follows', 'watchHours', 'earningsCents'];
var MONEY = ['earningsCents'];
var MAX = { broadcasts: 1000, hoursStreamed: 1000, viewers: 10000000, follows: 10000000, watchHours: 10000000, earningsCents: 1000000000 };

function hasTable(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

// { metric: positive number | null } -> { goals } or { error }. Unknown keys are refused.
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid_goals' };
  var out = {};
  var keys = Object.keys(input);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i], v = input[k];
    if (METRICS.indexOf(k) === -1) return { error: 'invalid_goals' };
    if (v == null || v === '' || v === 0) continue;
    var n = Number(v);
    if (!isFinite(n) || n < 0 || n > MAX[k]) return { error: 'invalid_goals' };
    n = k === 'hoursStreamed' || k === 'watchHours' ? Math.round(n * 10) / 10 : Math.round(n);
    if (n > 0) out[k] = n;
  }
  return { goals: out };
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS workspace_goals (workspace_id TEXT PRIMARY KEY, goals TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL)');
  var getRow = db.prepare('SELECT goals, updated_by, updated_at FROM workspace_goals WHERE workspace_id = ?');
  var put = db.prepare('INSERT INTO workspace_goals (workspace_id, goals, updated_by, updated_at) VALUES (?, ?, ?, ?)' +
    ' ON CONFLICT(workspace_id) DO UPDATE SET goals = excluded.goals, updated_by = excluded.updated_by, updated_at = excluded.updated_at');

  function goals(wsId) {
    var r = getRow.get(String(wsId));
    if (!r) return {};
    try { var g = JSON.parse(r.goals); return g && typeof g === 'object' ? g : {}; } catch (e) { return {}; }
  }

  function set(wsId, userId, input) {
    var v = validate(input);
    if (v.error) return v;
    var before = goals(wsId);
    put.run(String(wsId), JSON.stringify(v.goals), String(userId), now());
    return { goals: v.goals, before: before };
  }

  // Totals for [since, until) in ms.
  function totals(wsId, since, until, withEarnings) {
    var out = { broadcasts: 0, hoursStreamed: 0, viewers: 0, follows: 0, watchHours: 0 };
    if (hasTable(db, 'broadcasts')) {
      var t = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(MIN(COALESCE(ended_at, ?), ?) - started_at), 0) AS ms, COALESCE(SUM(watch_seconds), 0) AS ws,' +
        ' COALESCE(SUM(unique_viewers), 0) AS uv, COALESCE(SUM(follows), 0) AS fol FROM broadcasts WHERE workspace_id = ? AND started_at >= ? AND started_at < ?')
        .get(now(), until, String(wsId), since, until);
      out = { broadcasts: t.n, hoursStreamed: Math.round(Math.max(0, t.ms) / 360000) / 10, viewers: t.uv, follows: t.fol, watchHours: Math.round(t.ws / 360) / 10 };
    }
    if (withEarnings && hasTable(db, 'creator_earnings')) {
      out.earningsCents = db.prepare("SELECT COALESCE(SUM(creator_cents), 0) AS c FROM creator_earnings WHERE workspace_id = ? AND payment_type != 'payout' AND created_at >= ? AND created_at < ?")
        .get(String(wsId), since, until).c;
    }
    return out;
  }

  // month: 'YYYY-MM' (default: the current month in tzMin). Returns the goals,
  // the month's totals, and how far through the month we are (0..1).
  function progress(wsId, q) {
    var query = q || {};
    var withEarnings = !!query.withEarnings;
    var tz = query.tzMin;
    var month = query.month || cd.monthKey(now(), tz);
    var win = cd.monthWindow(month, tz);
    if (!win) return { error: 'invalid_month' };
    var g = goals(wsId);
    if (!withEarnings) MONEY.forEach(function (k) { delete g[k]; });
    var t = now();
    var elapsed = t <= win.since ? 0 : t >= win.until ? 1 : (t - win.since) / (win.until - win.since);
    return { month: month, goals: g, totals: totals(wsId, win.since, win.until, withEarnings), elapsed: Math.round(elapsed * 1000) / 1000 };
  }

  return { goals: goals, set: set, progress: progress, totals: totals };
}

module.exports = { create: create, validate: validate, METRICS: METRICS, MONEY: MONEY };
