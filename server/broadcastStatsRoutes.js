'use strict';
// /api/broadcast-stats — a creator's own broadcasts and the numbers behind them.
//   GET /mine?days=30&limit=50   list (newest first)
//   GET /:id                     one broadcast: totals, per-minute samples,
//                                still-watching curve, watch time, sources, devices
// Only the broadcast's host (or an admin) can read it. On plans with basic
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

function isAdmin(user) { return user && (user.role === 'admin' || user.role === 'owner'); }

module.exports = function (stats, getBilling) {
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
    res.json({ days: days, historyDays: allowed, broadcasts: stats.list(req.user.userId, { since: since, limit: req.query.limit }) });
  });

  router.get('/:id', function (req, res) {
    if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'not found' });
    var d = stats.detail(req.params.id);
    if (!d || (String(d.hostId) !== String(req.user.userId) && !isAdmin(req.user))) return res.status(404).json({ error: 'not found' });
    var allowed = historyDays(getBilling && getBilling(), d.hostId);
    if (d.startedAt < Date.now() - allowed * 86400000) return res.status(402).json({ error: 'upgrade to see older broadcasts', historyDays: allowed });
    delete d.hostId;
    res.json(d);
  });

  return router;
};
module.exports.BASIC_DAYS = BASIC_DAYS;
