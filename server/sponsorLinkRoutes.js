'use strict';
// /api/sponsor-links       (signed in) make, list and revoke your live sponsor links
// /api/sponsor-live        (public)    X-Sponsor-Token: <token>; what the link shows: live counts, no revenue,
//                                      nothing that identifies a viewer
var express = require('express');
var { rateLimit } = require('express-rate-limit');
var requireAuth = require('./middleware/auth');

function signedIn(req, res, next) {
  if (!req.user || !req.user.userId || String(req.user.userId).indexOf('anon') === 0) return res.status(401).json({ error: 'sign in required' });
  res.set('Cache-Control', 'private, no-store');
  next();
}

module.exports = function (links, stats) {
  var manage = express.Router();
  manage.use(express.json({ limit: '4kb' }));
  manage.use(requireAuth, signedIn);
  manage.get('/', function (req, res) { res.json({ links: links.list(req.user.userId) }); });
  manage.post('/', rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }), function (req, res) {
    var out = links.make(req.user.userId, { label: req.body && req.body.label, days: req.body && req.body.days });
    if (out.error) return res.status(400).json(out);
    res.status(201).json(out);
  });
  manage.delete('/:id', function (req, res) {
    if (!links.revoke(req.user.userId, req.params.id)) return res.status(404).json({ error: 'not found' });
    res.json({ ok: true });
  });

  var view = express.Router();
  view.use(rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));
  // The token comes in a header (the page reads it from the URL fragment), so it
  // never lands in access logs or Referer headers.
  view.get('/', function (req, res) {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.set('Referrer-Policy', 'no-referrer');
    var l = links.resolve(req.get('x-sponsor-token'));
    if (!l) return res.status(404).json({ error: 'This link has expired or was turned off.' });
    var snap = stats.liveFor(l.hostId);
    res.json(Object.assign({ label: l.label, expiresAt: l.expiresAt, asOf: Date.now() }, snap));
  });

  return { manage: manage, view: view };
};
