'use strict';
var express    = require('express');
var logger = require('../lib/logger');
var router     = express.Router();
var crypto     = require('crypto');
var requireAuth = require('../middleware/auth');

// SQLite db is passed via app.locals
function db(req) { return req.app.locals.db; }

// ── Tables are created by index.js on startup ──────────────────────────────

// ── Helpers ────────────────────────────────────────────────────────────────
function uid() { return crypto.randomUUID(); }

// ── Series CRUD ────────────────────────────────────────────────────────────

// GET /api/episodes/series  — list all series for the authed user
router.get('/series', requireAuth, function(req, res) {
  try {
    var rows = db(req).prepare(
      'SELECT * FROM ep_series WHERE user_id = ? ORDER BY updated_at DESC'
    ).all(req.user.id);
    res.json(rows);
  } catch (e) {
    logger.error('GET /api/episodes/series', e);
    res.status(500).json({ error: 'db error' });
  }
});

// GET /api/episodes/series/:id
router.get('/series/:id', requireAuth, function(req, res) {
  try {
    var row = db(req).prepare(
      'SELECT * FROM ep_series WHERE id = ? AND user_id = ?'
    ).get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'not found' });
    res.json(row);
  } catch (e) {
    logger.error('GET /api/episodes/series/:id', e);
    res.status(500).json({ error: 'db error' });
  }
});

// POST /api/episodes/series  — create a new series
router.post('/series', requireAuth, function(req, res) {
  try {
    var b = req.body;
    var id = uid();
    var now = Date.now();
    db(req).prepare(`
      INSERT INTO ep_series (id, user_id, title, emoji, genre, color, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user.id,
      (b.title || 'Untitled Series').slice(0, 120),
      (b.emoji || '🎬').slice(0, 8),
      (b.genre || 'Drama').slice(0, 60),
      (b.color || '#7B2D8B').slice(0, 20),
      (b.description || '').slice(0, 500),
      now, now
    );
    var row = db(req).prepare('SELECT * FROM ep_series WHERE id = ?').get(id);
    res.status(201).json(row);
  } catch (e) {
    logger.error('POST /api/episodes/series', e);
    res.status(500).json({ error: 'db error' });
  }
});

// PATCH /api/episodes/series/:id
router.patch('/series/:id', requireAuth, function(req, res) {
  try {
    var existing = db(req).prepare(
      'SELECT id FROM ep_series WHERE id = ? AND user_id = ?'
    ).get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    var b = req.body;
    var now = Date.now();
    db(req).prepare(`
      UPDATE ep_series SET
        title       = COALESCE(?, title),
        emoji       = COALESCE(?, emoji),
        genre       = COALESCE(?, genre),
        color       = COALESCE(?, color),
        description = COALESCE(?, description),
        updated_at  = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.title       != null ? String(b.title).slice(0, 120)       : null,
      b.emoji       != null ? String(b.emoji).slice(0, 8)         : null,
      b.genre       != null ? String(b.genre).slice(0, 60)        : null,
      b.color       != null ? String(b.color).slice(0, 20)        : null,
      b.description != null ? String(b.description).slice(0, 500) : null,
      now,
      req.params.id, req.user.id
    );
    var row = db(req).prepare('SELECT * FROM ep_series WHERE id = ?').get(req.params.id);
    res.json(row);
  } catch (e) {
    logger.error('PATCH /api/episodes/series/:id', e);
    res.status(500).json({ error: 'db error' });
  }
});

// DELETE /api/episodes/series/:id  — also deletes all episodes in it
router.delete('/series/:id', requireAuth, function(req, res) {
  try {
    var existing = db(req).prepare(
      'SELECT id FROM ep_series WHERE id = ? AND user_id = ?'
    ).get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    db(req).prepare('DELETE FROM ep_episodes WHERE series_id = ? AND user_id = ?')
      .run(req.params.id, req.user.id);
    db(req).prepare('DELETE FROM ep_series WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user.id);
    res.json({ ok: true });
  } catch (e) {
    logger.error('DELETE /api/episodes/series/:id', e);
    res.status(500).json({ error: 'db error' });
  }
});

// ── Episodes CRUD ──────────────────────────────────────────────────────────

// GET /api/episodes/series/:seriesId/episodes
router.get('/series/:seriesId/episodes', requireAuth, function(req, res) {
  try {
    // verify series ownership
    var series = db(req).prepare(
      'SELECT id FROM ep_series WHERE id = ? AND user_id = ?'
    ).get(req.params.seriesId, req.user.id);
    if (!series) return res.status(404).json({ error: 'series not found' });
    var rows = db(req).prepare(
      'SELECT * FROM ep_episodes WHERE series_id = ? ORDER BY season ASC, ep_number ASC'
    ).all(req.params.seriesId);
    res.json(rows);
  } catch (e) {
    logger.error('GET episodes', e);
    res.status(500).json({ error: 'db error' });
  }
});

// POST /api/episodes/series/:seriesId/episodes
router.post('/series/:seriesId/episodes', requireAuth, function(req, res) {
  try {
    var series = db(req).prepare(
      'SELECT id FROM ep_series WHERE id = ? AND user_id = ?'
    ).get(req.params.seriesId, req.user.id);
    if (!series) return res.status(404).json({ error: 'series not found' });
    var b = req.body;
    var id = uid();
    var now = Date.now();
    db(req).prepare(`
      INSERT INTO ep_episodes
        (id, series_id, user_id, season, ep_number, title, script,
         thumbnail_emoji, duration_estimate, locked, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.seriesId,
      req.user.id,
      parseInt(b.season, 10)  || 1,
      parseInt(b.ep_number, 10) || 1,
      (b.title || 'Untitled Episode').slice(0, 120),
      (b.script || '').slice(0, 50000),
      (b.thumbnail_emoji || '🎬').slice(0, 8),
      (b.duration_estimate || '10 min').slice(0, 20),
      b.locked ? 1 : 0,
      (b.status === 'published' ? 'published' : 'draft'),
      now, now
    );
    // bump series updated_at
    db(req).prepare('UPDATE ep_series SET updated_at = ? WHERE id = ?')
      .run(now, req.params.seriesId);
    var row = db(req).prepare('SELECT * FROM ep_episodes WHERE id = ?').get(id);
    res.status(201).json(row);
  } catch (e) {
    logger.error('POST episode', e);
    res.status(500).json({ error: 'db error' });
  }
});

// PATCH /api/episodes/:episodeId
router.patch('/:episodeId', requireAuth, function(req, res) {
  try {
    var existing = db(req).prepare(
      'SELECT id, series_id FROM ep_episodes WHERE id = ? AND user_id = ?'
    ).get(req.params.episodeId, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    var b = req.body;
    var now = Date.now();
    db(req).prepare(`
      UPDATE ep_episodes SET
        season           = COALESCE(?, season),
        ep_number        = COALESCE(?, ep_number),
        title            = COALESCE(?, title),
        script           = COALESCE(?, script),
        thumbnail_emoji  = COALESCE(?, thumbnail_emoji),
        duration_estimate = COALESCE(?, duration_estimate),
        locked           = COALESCE(?, locked),
        status           = COALESCE(?, status),
        updated_at       = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.season           != null ? parseInt(b.season, 10)                            : null,
      b.ep_number        != null ? parseInt(b.ep_number, 10)                         : null,
      b.title            != null ? String(b.title).slice(0, 120)                     : null,
      b.script           != null ? String(b.script).slice(0, 50000)                 : null,
      b.thumbnail_emoji  != null ? String(b.thumbnail_emoji).slice(0, 8)            : null,
      b.duration_estimate != null ? String(b.duration_estimate).slice(0, 20)        : null,
      b.locked           != null ? (b.locked ? 1 : 0)                               : null,
      b.status           != null ? (b.status === 'published' ? 'published' : 'draft') : null,
      now,
      req.params.episodeId, req.user.id
    );
    db(req).prepare('UPDATE ep_series SET updated_at = ? WHERE id = ?')
      .run(now, existing.series_id);
    var row = db(req).prepare('SELECT * FROM ep_episodes WHERE id = ?').get(req.params.episodeId);
    res.json(row);
  } catch (e) {
    logger.error('PATCH episode', e);
    res.status(500).json({ error: 'db error' });
  }
});

// DELETE /api/episodes/:episodeId
router.delete('/:episodeId', requireAuth, function(req, res) {
  try {
    var existing = db(req).prepare(
      'SELECT id, series_id FROM ep_episodes WHERE id = ? AND user_id = ?'
    ).get(req.params.episodeId, req.user.id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    db(req).prepare('DELETE FROM ep_episodes WHERE id = ? AND user_id = ?')
      .run(req.params.episodeId, req.user.id);
    db(req).prepare('UPDATE ep_series SET updated_at = ? WHERE id = ?')
      .run(Date.now(), existing.series_id);
    res.json({ ok: true });
  } catch (e) {
    logger.error('DELETE episode', e);
    res.status(500).json({ error: 'db error' });
  }
});

// ── Twist polls ────────────────────────────────────────────────────────────
// The episode's owner opens a poll; signed-in viewers vote once each (they
// can change their vote while it is open); the owner picks the winner.
var rateLimit = require('express-rate-limit');
var twistVoteLimit = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'slow down' } });
var twistReadLimit = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'slow down' } });

function realUser(req) {
  var id = req.user && (req.user.id || req.user.userId);
  return id && !String(id).startsWith('anon') ? String(id) : null;
}
function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }

function twistView(d, episodeId, viewerId) {
  var p = d.prepare('SELECT * FROM ep_twist_polls WHERE episode_id = ?').get(episodeId);
  if (!p) return null;
  var counts = {};
  d.prepare('SELECT option_id, COUNT(*) AS n FROM ep_twist_votes WHERE episode_id = ? GROUP BY option_id').all(episodeId)
    .forEach(function(r) { counts[r.option_id] = r.n; });
  var mine = viewerId ? d.prepare('SELECT option_id FROM ep_twist_votes WHERE episode_id = ? AND voter_id = ?').get(episodeId, viewerId) : null;
  var ep = d.prepare('SELECT e.title, e.season, e.ep_number, s.title AS series_title FROM ep_episodes e LEFT JOIN ep_series s ON s.id = e.series_id WHERE e.id = ?').get(episodeId) || {};
  var options = [];
  try { options = JSON.parse(p.options); } catch (e) {}
  var total = 0;
  options = options.map(function(o) { var n = counts[o.id] || 0; total += n; return { id: o.id, text: o.text, votes: n }; });
  return {
    episodeId: episodeId, question: p.question, options: options, total: total,
    winnerId: p.winner_id || null, open: !!p.open, myVote: mine ? mine.option_id : null,
    isOwner: viewerId === p.owner_id,
    episode: { title: ep.title || '', season: ep.season || 1, ep: ep.ep_number || 1, series: ep.series_title || '' },
  };
}

function ownEpisode(req) {
  var uid = realUser(req);
  if (!uid) return null;
  return db(req).prepare('SELECT id FROM ep_episodes WHERE id = ? AND user_id = ?').get(req.params.episodeId, uid) ? uid : null;
}

// Owner: create or update the poll (2–4 options). Removing an option drops its votes.
router.put('/:episodeId/twist', requireAuth, function(req, res) {
  try {
    var uid = ownEpisode(req);
    if (!uid) return res.status(404).json({ error: 'not found' });
    var b = req.body || {};
    var question = cleanText(b.question, 120);
    var seen = {};
    var options = (Array.isArray(b.options) ? b.options : []).map(function(o) {
      return { id: cleanText(o && o.id, 40).replace(/[^A-Za-z0-9_-]/g, '') || crypto.randomBytes(4).toString('hex'), text: cleanText(o && o.text, 80) };
    }).filter(function(o) { if (!o.text || seen[o.id]) return false; seen[o.id] = 1; return true; });
    if (options.length < 2 || options.length > 4) return res.status(400).json({ error: 'A twist poll needs 2 to 4 options' });
    var d = db(req);
    var keep = options.map(function(o) { return o.id; });
    d.transaction(function() {
      d.prepare(`INSERT INTO ep_twist_polls (episode_id, owner_id, question, options, winner_id, open, updated_at)
        VALUES (?, ?, ?, ?, NULL, 1, ?)
        ON CONFLICT(episode_id) DO UPDATE SET question = excluded.question, options = excluded.options, winner_id = NULL, open = 1, updated_at = excluded.updated_at`)
        .run(req.params.episodeId, uid, question, JSON.stringify(options), Date.now());
      var drop = d.prepare('DELETE FROM ep_twist_votes WHERE episode_id = ? AND option_id NOT IN (' + keep.map(function() { return '?'; }).join(',') + ')');
      drop.run.apply(drop, [req.params.episodeId].concat(keep));
    })();
    res.json(twistView(d, req.params.episodeId, uid));
  } catch (e) {
    logger.error('PUT twist', e);
    res.status(500).json({ error: 'db error' });
  }
});

// Owner: pick the winning twist (closes voting).
router.post('/:episodeId/twist/winner', requireAuth, function(req, res) {
  try {
    var uid = ownEpisode(req);
    if (!uid) return res.status(404).json({ error: 'not found' });
    var d = db(req);
    var view = twistView(d, req.params.episodeId, uid);
    if (!view) return res.status(404).json({ error: 'no poll' });
    var optionId = String((req.body || {}).optionId || '');
    if (!view.options.some(function(o) { return o.id === optionId; })) return res.status(400).json({ error: 'unknown option' });
    d.prepare('UPDATE ep_twist_polls SET winner_id = ?, open = 0, updated_at = ? WHERE episode_id = ?').run(optionId, Date.now(), req.params.episodeId);
    res.json(twistView(d, req.params.episodeId, uid));
  } catch (e) {
    logger.error('POST twist winner', e);
    res.status(500).json({ error: 'db error' });
  }
});

router.delete('/:episodeId/twist', requireAuth, function(req, res) {
  try {
    if (!ownEpisode(req)) return res.status(404).json({ error: 'not found' });
    var d = db(req);
    d.prepare('DELETE FROM ep_twist_votes WHERE episode_id = ?').run(req.params.episodeId);
    d.prepare('DELETE FROM ep_twist_polls WHERE episode_id = ?').run(req.params.episodeId);
    res.json({ ok: true });
  } catch (e) {
    logger.error('DELETE twist', e);
    res.status(500).json({ error: 'db error' });
  }
});

// Anyone signed in can see a poll (live counts) from its share link.
router.get('/:episodeId/twist', requireAuth, twistReadLimit, function(req, res) {
  try {
    var uid = realUser(req);
    if (!uid) return res.status(401).json({ error: 'sign in required' });
    var view = twistView(db(req), String(req.params.episodeId).slice(0, 64), uid);
    if (!view) return res.status(404).json({ error: 'no poll' });
    res.json(view);
  } catch (e) {
    logger.error('GET twist', e);
    res.status(500).json({ error: 'db error' });
  }
});

// Signed-in viewers vote (one vote each, changeable while open).
router.post('/:episodeId/twist/vote', requireAuth, twistVoteLimit, function(req, res) {
  try {
    var uid = realUser(req);
    if (!uid) return res.status(401).json({ error: 'sign in required' });
    var d = db(req);
    var view = twistView(d, String(req.params.episodeId).slice(0, 64), uid);
    if (!view) return res.status(404).json({ error: 'no poll' });
    if (view.isOwner) return res.status(403).json({ error: 'The creator can\'t vote on their own twist' });
    if (!view.open) return res.status(409).json({ error: 'Voting is closed' });
    var optionId = String((req.body || {}).optionId || '');
    if (!view.options.some(function(o) { return o.id === optionId; })) return res.status(400).json({ error: 'unknown option' });
    d.prepare(`INSERT INTO ep_twist_votes (episode_id, voter_id, option_id, at) VALUES (?, ?, ?, ?)
      ON CONFLICT(episode_id, voter_id) DO UPDATE SET option_id = excluded.option_id, at = excluded.at`)
      .run(view.episodeId, uid, optionId, Date.now());
    res.json(twistView(d, view.episodeId, uid));
  } catch (e) {
    logger.error('POST twist vote', e);
    res.status(500).json({ error: 'db error' });
  }
});

module.exports = router;
