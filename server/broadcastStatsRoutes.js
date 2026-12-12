'use strict';
// /api/broadcast-stats — a creator's own broadcasts and the numbers behind them.
//   GET /mine?days=30&limit=50   list (newest first)
//   GET /:id                     one broadcast: totals, per-minute samples,
//                                still-watching curve, watch time, sources, devices
// Only the broadcast's host, or the owner/admin of the workspace the host
// belongs to (checked in the database), can read it. On plans with basic
// analytics the history goes back BASIC_DAYS, when plan limits are switched on.
var express = require('express');
var requireAuth = require('./middleware/auth');

var BASIC_DAYS = 7;
var MAX_DAYS = 365;
var ID_RE = /^b_[0-9a-f]{16}$/;

function historyDays(billing, userId) {
  if (!billing || !billing.entitlements) return MAX_DAYS;
  var e = billing.entitlements(userId);
  return e.enforced && e.features && e.features.analytics === 'basic' ? BASIC_DAYS : MAX_DAYS;
}

// Shadow mode: a creator looked at broadcasts older than their plan's history.
function noteHistory(billing, userId, rows) {
  if (!billing || !billing.note || !rows || !rows.length) return;
  var oldest = rows.reduce(function (m, r) { return Math.min(m, r.startedAt || Infinity); }, Infinity);
  if (isFinite(oldest)) billing.note(userId, 'analyticsDays', Math.ceil((Date.now() - oldest) / 86400000));
}

// A workspace manager may read broadcasts of creators in that workspace only.
function makeCanManage(given) {
  var pg = null, access = null;
  return async function (req, hostId) {
    var u = req.user || {};
    if (u.role !== 'admin' && u.role !== 'owner') return false;
    if (!pg) { pg = given || require('./db'); access = require('./lib/workspaceAccess').create({ db: pg }); }
    if (!(await access.isManager(req.tenantId, u.userId))) return false;
    var r = await pg.query('SELECT 1 FROM users WHERE id::text = $1 AND tenant_id::text = $2 AND deleted_at IS NULL', [String(hostId), String(req.tenantId)]);
    return !!(r && r.rows && r.rows.length);
  };
}

module.exports = function (stats, getBilling, pg) {
  var canManage = makeCanManage(pg);
  var router = express.Router();
  router.use(requireAuth);
  router.use(function (req, res, next) {
    if (!req.user || !req.user.userId || String(req.user.userId).indexOf('anon') === 0) return res.status(401).json({ error: 'sign in required' });
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.get('/mine', function (req, res) {
    var allowed = historyDays(getBilling && getBilling(), req.user.userId);
    var days = Math.min(allowed, Math.max(1, parseInt(req.query.days, 10) || 30));
    var since = Date.now() - days * 86400000;
    var rows = stats.list(req.user.userId, { since: since, limit: req.query.limit });
    noteHistory(getBilling && getBilling(), req.user.userId, rows);
    res.json({ days: days, historyDays: allowed, broadcasts: rows });
  });

  router.get('/:id', async function (req, res) {
    if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'not found' });
    var d = stats.detail(req.params.id);
    if (!d) return res.status(404).json({ error: 'not found' });
    if (String(d.hostId) !== String(req.user.userId)) {
      var ok = false;
      try { ok = await canManage(req, d.hostId); } catch (_) { ok = false; }
      if (!ok) return res.status(404).json({ error: 'not found' });
    }
    var allowed = historyDays(getBilling && getBilling(), d.hostId);
    if (String(d.hostId) === String(req.user.userId)) noteHistory(getBilling && getBilling(), d.hostId, [d]);
    if (d.startedAt < Date.now() - allowed * 86400000) return res.status(402).json({ error: 'upgrade to see older broadcasts', historyDays: allowed });
    delete d.hostId;
    res.json(d);
  });

  return router;
};
module.exports.BASIC_DAYS = BASIC_DAYS;
