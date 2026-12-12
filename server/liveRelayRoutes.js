'use strict';
// /api/live-destinations — add, stop and retry single destinations while
// you're live (lib/liveRelays.js). Host only, keys never returned.
//
//   GET    /:roomId              the room's destinations and their state
//   POST   /:roomId              { dest_id } (saved on the Multistream page)
//                                or { url, key, label }; orientation
//                                'landscape' | 'portrait', portrait_mode 'fit' | 'crop'
//   DELETE /:roomId/:id          stop one; the others keep going
//   POST   /:roomId/:id/retry    try one that gave up again

var express = require('express');
var { rateLimit } = require('express-rate-limit');
var requireAuth = require('./middleware/auth');
var db = require('./db');
var destinationKeys = require('./lib/destinationKeys');
var logger = require('./lib/logger');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var router = express.Router();

var addLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyGenerator: function (req) { return req.user ? String(req.user.userId || req.user.id) : req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { ok: false, error: 'Too many changes in a short time. Wait a few minutes.' }
});

function uid(req) { return String(req.user.userId || req.user.id || ''); }

function relaysOf(req) { return req.app.locals.liveRelays; }

// Owner of the room, without claiming it (reads must not create rooms).
function hostOf(req, roomId) {
  var pi = req.app.locals.personalIngest;
  return pi ? pi.roomHost(roomId) : null;
}

function noStore(req, res, next) { res.set('Cache-Control', 'no-store'); next(); }

function roomParam(req, res, next) {
  req.roomId = String(req.params.roomId || '').toLowerCase();
  if (!UUID_RE.test(req.roomId)) return res.status(400).json({ ok: false, error: 'invalid room' });
  if (!relaysOf(req)) return res.status(503).json({ ok: false, error: 'not available' });
  next();
}

function hostOnly(req, res, next) {
  var me = uid(req);
  if (req.user.role === 'admin' || (me && hostOf(req, req.roomId) === me)) return next();
  return res.status(403).json({ ok: false, error: 'Only the host can change where this room streams.' });
}

router.get('/:roomId', requireAuth, noStore, roomParam, hostOnly, function (req, res) {
  res.json({ ok: true, relays: relaysOf(req).list(req.roomId) });
});

router.post('/:roomId', requireAuth, noStore, roomParam, addLimit, async function (req, res) {
  var me = uid(req);
  if (!me || me.indexOf('anon') === 0) return res.status(401).json({ ok: false, error: 'Sign in to stream to other platforms.' });
  var ages = req.app.locals.ageAssurance;
  if (req.user.role !== 'admin' && (!ages || !ages.status(me).canBroadcast)) {
    return res.status(403).json({ ok: false, error: 'You need to be verified as 21+ to stream to other platforms.', ageRequired: 21 });
  }
  var claim = req.app.locals.claimRoomHost;
  if (req.user.role !== 'admin' && !(typeof claim === 'function' && claim(req.roomId, me))) {
    return res.status(403).json({ ok: false, error: 'Only the host can change where this room streams.' });
  }
  var relays = relaysOf(req);
  var billing = req.app.locals.billing;
  var cap = billing ? billing.limit(me, 'destinations') : Infinity;
  var active = relays.list(req.roomId).filter(function (r) { return r.state !== 'stopped'; }).length;
  if (billing && billing.note) billing.note(me, 'destinations', active + 1);
  if (active + 1 > cap) {
    return res.status(402).json({ ok: false, upgrade: true, error: 'Your plan streams to ' + cap + ' destination' + (cap === 1 ? '' : 's') + ' at once. Upgrade for more.' });
  }
  var b = req.body || {};
  var d;
  if (b.dest_id) {
    var saved = null;
    try { saved = await destinationKeys.resolve(db, me, b.dest_id); } catch (e) { saved = null; }
    if (!saved) return res.status(404).json({ ok: false, error: 'That saved destination has no stream key yet. Add one on the Where you stream page.' });
    d = { url: saved.url, key: saved.key, label: b.label || saved.label, destId: b.dest_id };
  } else {
    d = { url: b.url, key: destinationKeys.cleanStreamKey(b.key), label: b.label };
  }
  d.orientation = b.orientation;
  d.portraitMode = b.portrait_mode;
  d.ownerId = me;
  var out = await relays.add(req.roomId, d);
  if (!out.ok) return res.status(out.status || 400).json({ ok: false, error: out.error });
  logger.info('[live-destinations] added', { roomId: req.roomId, platform: out.relay.platform, orientation: out.relay.orientation });
  res.status(201).json({ ok: true, relay: out.relay });
});

router.delete('/:roomId/:id', requireAuth, noStore, roomParam, hostOnly, function (req, res) {
  var ok = relaysOf(req).remove(req.roomId, String(req.params.id));
  if (!ok) return res.status(404).json({ ok: false, error: 'not found' });
  res.json({ ok: true });
});

router.post('/:roomId/:id/retry', requireAuth, noStore, roomParam, hostOnly, function (req, res) {
  var r = relaysOf(req).retry(req.roomId, String(req.params.id));
  if (!r) return res.status(409).json({ ok: false, error: 'That destination is already running.' });
  res.json({ ok: true, relay: r });
});

module.exports = router;
