'use strict';
// Where a creator's viewers came from: source site, device and broad region.
// Each visit to a room link adds one to a daily count. Only these buckets are
// stored: no IP address, no full link, no user id, nothing that identifies
// the viewer. The visitor's browser picks the buckets (lib is the allow-list).

var SOURCES = ['direct', 'seewhy', 'youtube', 'tiktok', 'instagram', 'x', 'facebook', 'discord', 'whatsapp', 'telegram', 'reddit', 'twitch', 'google', 'email', 'qr', 'other'];
var DEVICES = ['phone', 'tablet', 'computer'];
var REGIONS = ['americas', 'europe', 'africa', 'asia', 'oceania', 'other'];
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var KEEP_DAYS = 400;

function pick(list, v) { v = String(v || '').toLowerCase(); return list.indexOf(v) !== -1 ? v : list[list.length - 1]; }

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  db.exec('CREATE TABLE IF NOT EXISTS viewer_sources (host_id TEXT NOT NULL, room_id TEXT NOT NULL, day TEXT NOT NULL, source TEXT NOT NULL, ' +
    'device TEXT NOT NULL, region TEXT NOT NULL, visits INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (host_id, room_id, day, source, device, region))');
  db.exec('CREATE INDEX IF NOT EXISTS idx_viewer_sources_host ON viewer_sources (host_id, day)');
  var lastPrune = 0;
  var day = function(ms) { return new Date(ms).toISOString().slice(0, 10); };

  // v: { source, device, region } from the visitor's browser.
  function record(hostId, roomId, v) {
    if (!hostId || !UUID_RE.test(String(roomId))) return false;
    v = v || {};
    var src = String(v.source || '').toLowerCase();
    var row = [String(hostId), String(roomId), day(now()), SOURCES.indexOf(src) !== -1 ? src : 'other', pick(DEVICES, v.device), pick(REGIONS, v.region)];
    db.prepare('INSERT INTO viewer_sources (host_id, room_id, day, source, device, region, visits) VALUES (?,?,?,?,?,?,1) ' +
      'ON CONFLICT (host_id, room_id, day, source, device, region) DO UPDATE SET visits = visits + 1').run(row);
    if (now() - lastPrune > 24 * 3600 * 1000) { lastPrune = now(); db.prepare('DELETE FROM viewer_sources WHERE day < ?').run(day(now() - KEEP_DAYS * 86400000)); }
    return true;
  }

  // Totals for a creator's rooms over the last `days` days.
  function summary(hostId, days) {
    var n = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
    var since = day(now() - (n - 1) * 86400000);
    var by = function(col) {
      return db.prepare('SELECT ' + col + ' AS k, SUM(visits) AS n FROM viewer_sources WHERE host_id = ? AND day >= ? GROUP BY ' + col + ' ORDER BY n DESC')
        .all(String(hostId), since).map(function(r) { return { key: r.k, visits: r.n }; });
    };
    var total = db.prepare('SELECT COALESCE(SUM(visits), 0) AS n FROM viewer_sources WHERE host_id = ? AND day >= ?').get(String(hostId), since).n;
    return { days: n, total: total, sources: by('source'), devices: by('device'), regions: by('region') };
  }

  function purgeUser(hostId) { db.prepare('DELETE FROM viewer_sources WHERE host_id = ?').run(String(hostId)); }

  return { record: record, summary: summary, purgeUser: purgeUser };
}

module.exports = { create: create, SOURCES: SOURCES, DEVICES: DEVICES, REGIONS: REGIONS };
