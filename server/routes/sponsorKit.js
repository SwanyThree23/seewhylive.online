'use strict';

var express = require('express');
var router = express.Router();
var db = require('../db');
var { requireAuth } = require('../middleware/auth');

var AUDIENCE_DAYS = 30;
var analytics = null;
try { analytics = require('../analytics'); } catch (e) {}

// GET /api/sponsor-kit/me  — authenticated, returns full kit data for the calling user
router.get('/me', requireAuth, async function(req, res) {
  try {
    var userId = req.user.id;
    var tenantId = req.tenantId || null;

    var userRow = await db.query(
      'SELECT id, display_name, avatar_url, bio, follower_count, created_at FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId]
    );
    var user = userRow.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });

    var streamsQ = await db.query(
      'SELECT id, title, peak_viewers, viewer_count, started_at, ended_at, category FROM streams WHERE creator_id = $1' +
        (tenantId ? ' AND tenant_id = $2' : '') +
        ' ORDER BY peak_viewers DESC NULLS LAST LIMIT 10',
      tenantId ? [userId, tenantId] : [userId]
    );
    var topStreams = streamsQ.rows;

    var statsQ = await db.query(
      'SELECT COUNT(*) AS stream_count, SUM(peak_viewers) AS total_peak, AVG(peak_viewers) AS avg_peak FROM streams WHERE creator_id = $1' +
        (tenantId ? ' AND tenant_id = $2' : ''),
      tenantId ? [userId, tenantId] : [userId]
    );
    var pgStats = statsQ.rows[0] || {};

    var analyticsData = null;
    if (analytics) {
      // getCreatorAnalytics takes 'today' | 'week' | 'month'; '30d' threw and every kit showed zeros.
      try { analyticsData = analytics.getCreatorAnalytics(userId, 'month', tenantId); } catch (e) {}
    }

    var engagementRate = 0;
    if (pgStats.avg_peak > 0 && analyticsData && analyticsData.avgViewersPerStream > 0) {
      engagementRate = Math.min(100, Math.floor((analyticsData.avgViewersPerStream / pgStats.avg_peak) * 100));
    }

    // Last 30 days of broadcasts, from lib/broadcastStats (null until the first one).
    var audience = null;
    var bs = req.app && req.app.locals && req.app.locals.broadcastStats;
    if (bs && bs.summary) {
      try { audience = bs.summary(userId, Date.now() - AUDIENCE_DAYS * 86400000); if (!audience.broadcasts) audience = null; } catch (e) { audience = null; }
    }

    res.json({
      audienceDays: AUDIENCE_DAYS,
      audience: audience,
      creator: {
        id: user.id,
        displayName: user.display_name || 'Creator',
        avatarUrl: user.avatar_url || null,
        bio: user.bio || '',
        followerCount: user.follower_count || 0,
        memberSince: user.created_at
      },
      stats: {
        totalStreams: parseInt(pgStats.stream_count || 0, 10),
        avgPeakViewers: Math.floor(pgStats.avg_peak || 0),
        allTimePeakViewers: analyticsData ? analyticsData.peakViewers : 0,
        avgViewersPerStream: analyticsData ? analyticsData.avgViewersPerStream : 0,
        totalRevenueCents: analyticsData ? analyticsData.creatorCents : 0,
        engagementRate: engagementRate,
        revenueByType: analyticsData ? analyticsData.byType : {}
      },
      topStreams: topStreams.slice(0, 5).map(function(s) {
        return {
          id: s.id,
          title: s.title || 'Untitled',
          peakViewers: s.peak_viewers || 0,
          category: s.category || 'General',
          date: s.started_at
        };
      })
    });
  } catch (e) {
    console.error('[sponsor-kit/me]', e.message);
    res.status(500).json({ error: 'server_error' });
  }
});

// GET /api/sponsor-kit/user/:userId  — public, safe fields only (no revenue)
router.get('/user/:userId', async function(req, res) {
  try {
    var userId = req.params.userId;
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return res.status(400).json({ error: 'invalid_id' });

    var userRow = await db.query(
      'SELECT id, display_name, avatar_url, bio, follower_count, created_at FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId]
    );
    var user = userRow.rows[0];
    if (!user) return res.status(404).json({ error: 'not_found' });

    var statsQ = await db.query(
      'SELECT COUNT(*) AS stream_count, AVG(peak_viewers) AS avg_peak, MAX(peak_viewers) AS all_time_peak FROM streams WHERE creator_id = $1',
      [userId]
    );
    var pgStats = statsQ.rows[0] || {};

    var topStreamsQ = await db.query(
      'SELECT title, peak_viewers, category, started_at FROM streams WHERE creator_id = $1 ORDER BY peak_viewers DESC NULLS LAST LIMIT 5',
      [userId]
    );

    res.json({
      creator: {
        displayName: user.display_name || 'Creator',
        avatarUrl: user.avatar_url || null,
        bio: user.bio || '',
        followerCount: user.follower_count || 0,
        memberSince: user.created_at
      },
      stats: {
        totalStreams: parseInt(pgStats.stream_count || 0, 10),
        avgPeakViewers: Math.floor(pgStats.avg_peak || 0),
        allTimePeakViewers: parseInt(pgStats.all_time_peak || 0, 10)
      },
      topStreams: topStreamsQ.rows.map(function(s) {
        return {
          title: s.title || 'Untitled',
          peakViewers: s.peak_viewers || 0,
          category: s.category || 'General',
          date: s.started_at
        };
      })
    });
  } catch (e) {
    console.error('[sponsor-kit/user]', e.message);
    res.status(500).json({ error: 'server_error' });
  }
});

module.exports = router;
