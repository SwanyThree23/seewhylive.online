'use strict';

// /api/bluesky — link a Bluesky account, post with a link back, auto-post on
// going live. The app password goes in once (POST /link) and never comes back.

var express = require('express');
var requireAuth = require('../middleware/auth');

module.exports = function(bsky) {
  var router = express.Router();

  // Per-user limits (in memory): linking 5 / 15 min, posting 10 / hour.
  var hits = new Map();
  function limited(key, max, windowMs) {
    var t = Date.now();
    var list = (hits.get(key) || []).filter(function(x) { return t - x < windowMs; });
    if (list.length >= max) { hits.set(key, list); return true; }
    list.push(t); hits.set(key, list);
    return false;
  }

  function uid(req) {
    var id = req.user && (req.user.id || req.user.userId);
    return id && id !== 'anon' ? String(id) : null;
  }

  function fields(b) {
    return {
      text: String(b.text || '').slice(0, 2000),
      url: b.url ? String(b.url).slice(0, 500) : '',
      title: b.title ? String(b.title).slice(0, 120) : '',
      image: typeof b.image === 'string' && b.image ? b.image.slice(0, 1400000) : null,
      alt: b.alt ? String(b.alt).slice(0, 1000) : '',
    };
  }

  function fail(res, e) {
    if (e && e.isBluesky) return res.status(e.status || 400).json({ error: e.message });
    return res.status(500).json({ error: 'Something went wrong. Try again.' });
  }

  router.use(requireAuth);
  router.use(function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    if (!uid(req)) return res.status(401).json({ error: 'Sign in first.' });
    next();
  });

  router.get('/', function(req, res) {
    try { res.json(bsky.status(uid(req))); } catch (e) { fail(res, e); }
  });

  router.post('/link', async function(req, res) {
    if (limited('link:' + uid(req), 5, 15 * 60 * 1000)) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });
    var b = req.body || {};
    try { res.json(await bsky.link(uid(req), b.handle, b.appPassword)); } catch (e) { fail(res, e); }
  });

  router.delete('/link', function(req, res) {
    try { res.json(bsky.unlink(uid(req))); } catch (e) { fail(res, e); }
  });

  router.patch('/settings', function(req, res) {
    try { res.json(bsky.setAutoPost(uid(req), !!(req.body && req.body.autoPost))); } catch (e) { fail(res, e); }
  });

  router.post('/post', async function(req, res) {
    if (limited('post:' + uid(req), 10, 60 * 60 * 1000)) return res.status(429).json({ error: 'That\u2019s a lot of posts. Try again later.' });
    var b = req.body || {};
    try {
      res.json(await bsky.post(uid(req), Object.assign(fields(b), { source: b.source === 'clip' ? 'clip' : 'manual' })));
    } catch (e) { fail(res, e); }
  });

  // Recent posts with reach (Bluesky's counts + clicks back to the site).
  router.get('/posts', async function(req, res) {
    if (limited('stats:' + uid(req), 30, 60 * 1000)) return res.status(429).json({ error: 'One moment.' });
    try { res.json({ posts: await bsky.posts(uid(req)) }); } catch (e) { fail(res, e); }
  });

  router.post('/schedule', function(req, res) {
    if (limited('sched:' + uid(req), 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'That\u2019s a lot of posts. Try again later.' });
    var b = req.body || {};
    try { res.json(bsky.schedule(uid(req), Object.assign(fields(b), { runAt: Number(b.runAt) }))); } catch (e) { fail(res, e); }
  });
  router.get('/scheduled', function(req, res) {
    try { res.json({ scheduled: bsky.scheduled(uid(req)) }); } catch (e) { fail(res, e); }
  });
  router.delete('/scheduled/:id', function(req, res) {
    try { res.json(bsky.cancel(uid(req), String(req.params.id || '').slice(0, 20))); } catch (e) { fail(res, e); }
  });

  return router;
};
