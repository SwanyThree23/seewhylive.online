'use strict';

// GET /api/youtube/search?q= — YouTube video search for the stream video
// picker. The Data API key stays on the server (YOUTUBE_API_KEY): it used to
// ship in the browser bundle as VITE_YOUTUBE_API_KEY, where anyone could copy
// it and spend its quota.

var express = require('express');
var { rateLimit } = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

var YT_SEARCH = 'https://www.googleapis.com/youtube/v3/search';

function create(opts) {
  opts = opts || {};
  var fetchImpl = opts.fetch || fetch;
  var getKey = opts.getKey || function() { return process.env.YOUTUBE_API_KEY || ''; };
  var log = opts.logger || { warn: function() {} };
  var router = express.Router();

  // Each search costs 100 quota units of the server's daily 10,000.
  var limiter = rateLimit({
    windowMs: 60 * 1000,
    max: opts.perMinute || 20,
    keyGenerator: function(req) { return req.user ? 'u:' + req.user.id : 'ip:' + req.ip; },
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: { error: 'Too many searches — try again in a minute.' }
  });

  router.get('/search', requireAuth, limiter, async function(req, res) {
    var q = String(req.query.q || '').trim().slice(0, 100);
    if (!q) return res.json({ items: [] });
    var key = getKey();
    if (!key) return res.status(503).json({ error: 'YouTube search is not set up on this server', available: false });
    var url = YT_SEARCH + '?part=snippet&type=video&maxResults=9&safeSearch=strict&q=' + encodeURIComponent(q) + '&key=' + encodeURIComponent(key);
    try {
      var r = await fetchImpl(url);
      var data = await r.json().catch(function() { return {}; });
      if (!r.ok) {
        // Never echo Google's error body: it can name the key's project.
        log.warn('[youtube/search] upstream ' + r.status);
        return res.status(502).json({ error: 'YouTube search is unavailable right now' });
      }
      res.json({
        items: (data.items || []).filter(function(it) { return it && it.id && it.id.videoId; }).map(function(it) {
          var sn = it.snippet || {};
          return {
            id: it.id.videoId,
            title: sn.title || '',
            channel: sn.channelTitle || '',
            thumb: (sn.thumbnails && sn.thumbnails.default && sn.thumbnails.default.url) || ''
          };
        })
      });
    } catch (e) {
      log.warn('[youtube/search] ' + e.message);
      res.status(502).json({ error: 'YouTube search is unavailable right now' });
    }
  });

  return router;
}

module.exports = { create: create };
