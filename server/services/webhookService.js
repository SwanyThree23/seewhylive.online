'use strict';
var crypto   = require('crypto');
var https    = require('https');
var http     = require('http');
var dns      = require('dns');
var urlLib   = require('url');
var Database = require('better-sqlite3');

// Block private/loopback ranges at delivery time to prevent DNS-rebinding SSRF.
// Registration already validates the URL hostname; this guard covers the case
// where the DNS record is changed after registration.
var _DELIVER_SSRF_RE = /^(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|::1$|::$|::ffff:|f[cd][0-9a-f]{2}:|fe80:)/i;
var logger;
try { logger = require('../logger'); } catch (_) { logger = console; }

var DB_PATH = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';
var _db = null;

function getDb() {
  if (_db) return _db;
  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.exec(
    'CREATE TABLE IF NOT EXISTS outbound_webhooks (' +
    '  id         TEXT PRIMARY KEY,' +
    '  tenant_id  TEXT NOT NULL DEFAULT \'\',' +
    '  host_id    TEXT NOT NULL,' +
    '  url        TEXT NOT NULL,' +
    '  secret     TEXT NOT NULL,' +
    '  events     TEXT NOT NULL DEFAULT \'[]\',' +
    '  active     INTEGER NOT NULL DEFAULT 1,' +
    '  created_at INTEGER NOT NULL' +
    ')'
  );
  _db.exec('CREATE INDEX IF NOT EXISTS idx_owh_host ON outbound_webhooks(host_id, tenant_id)');
  // The last delivery's result, so the creator can see whether it's working.
  ['last_status TEXT', 'last_at INTEGER'].forEach(function(col) {
    try { _db.exec('ALTER TABLE outbound_webhooks ADD COLUMN ' + col); } catch (_e) { /* already there */ }
  });
  return _db;
}

function signPayload(secret, body) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

// Saves how a delivery went: 'ok 200', 'http 500', 'unreachable', 'blocked', 'timeout'.
function record(row, status, cb) {
  try { if (row.id) getDb().prepare('UPDATE outbound_webhooks SET last_status = ?, last_at = ? WHERE id = ?').run(status, Math.floor(Date.now() / 1000), row.id); } catch (_e) { /* best effort */ }
  if (cb) cb(status);
}

function deliver(row, body, sig, event, cb) {
  var finished = false;
  var done = function(status) { if (finished) return; finished = true; record(row, status, cb); };
  try {
    var parsed = urlLib.parse(row.url);
    if (!parsed.hostname) return done('blocked');
    var isHttps = parsed.protocol === 'https:';
    // Resolve first, then block private IPs before connecting (DNS-rebinding guard)
    dns.lookup(parsed.hostname, function(lookupErr, address) {
      if (lookupErr || !address) return done('unreachable');
      if (_DELIVER_SSRF_RE.test(address)) return done('blocked');
      try {
        var mod = isHttps ? https : http;
        var opts = {
          hostname: address,  // connect to resolved IP — no second lookup
          port:     parsed.port || (isHttps ? 443 : 80),
          path:     parsed.path || '/',
          method:   'POST',
          headers: {
            'Content-Type':       'application/json',
            'Content-Length':     Buffer.byteLength(body),
            'x-seewhy-signature': sig,
            'x-seewhy-event':     event,
            'User-Agent':         'SeeWhyLIVE-Webhooks/1.0',
            'Host':               parsed.host,
          },
          timeout: 8000,
        };
        if (isHttps) opts.servername = parsed.hostname;  // TLS SNI + cert CN check
        var req = mod.request(opts, function(res) { res.resume(); done((res.statusCode >= 200 && res.statusCode < 300 ? 'ok ' : 'http ') + res.statusCode); });
        req.on('error',   function() { done('unreachable'); });
        req.on('timeout', function() { done('timeout'); try { req.destroy(); } catch (_e) {} });
        req.write(body);
        req.end();
      } catch (_e) { done('unreachable'); }
    });
  } catch (_e) { done('unreachable'); }
}

// One link only, whatever events it's set for (the Test button). cb(status).
function fireOne(row, event, payload, cb) {
  var body = JSON.stringify({ event: event, ts: Math.floor(Date.now() / 1000), data: payload || {} });
  deliver(row, body, signPayload(row.secret, body), event, cb);
}

// Fire webhooks for a given host+tenant+event — synchronous DB read, async HTTP sends
function fireWebhooks(hostId, tenantId, event, payload) {
  if (!hostId) return;
  var rows;
  try {
    rows = getDb().prepare(
      'SELECT id, url, secret, events FROM outbound_webhooks ' +
      'WHERE host_id = ? AND tenant_id = ? AND active = 1'
    ).all(hostId, tenantId || '');
  } catch (e) {
    logger.warn('[webhookService] DB read error: ' + e.message);
    return;
  }
  if (!rows || !rows.length) return;

  var body = JSON.stringify({
    event: event,
    ts:    Math.floor(Date.now() / 1000),
    data:  payload || {},
  });

  rows.forEach(function(row) {
    var events;
    try { events = JSON.parse(row.events); } catch (_) { events = []; }
    if (!Array.isArray(events) || (!events.includes(event) && !events.includes('*'))) return;
    var sig = signPayload(row.secret, body);
    deliver(row, body, sig, event);
  });
}

// CRUD helpers used by the route
function listByHost(hostId, tenantId) {
  return getDb().prepare(
    'SELECT id, url, events, active, created_at, last_status, last_at FROM outbound_webhooks ' +
    'WHERE host_id = ? AND tenant_id = ? ORDER BY created_at DESC'
  ).all(hostId, tenantId || '');
}

function countByHost(hostId, tenantId) {
  return (getDb().prepare(
    'SELECT COUNT(*) as c FROM outbound_webhooks WHERE host_id = ? AND tenant_id = ?'
  ).get(hostId, tenantId || '') || {}).c || 0;
}

function create(id, tenantId, hostId, url, secret, events, now) {
  getDb().prepare(
    'INSERT INTO outbound_webhooks (id, tenant_id, host_id, url, secret, events, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  ).run(id, tenantId || '', hostId, url, secret, JSON.stringify(events), now);
}

function getOne(id, hostId, tenantId) {
  return getDb().prepare(
    'SELECT id, url, secret FROM outbound_webhooks WHERE id = ? AND host_id = ? AND tenant_id = ?'
  ).get(id, hostId, tenantId || '');
}

function getFull(id, hostId, tenantId) {
  return getDb().prepare('SELECT id, url, secret, events FROM outbound_webhooks WHERE id = ? AND host_id = ? AND tenant_id = ?').get(id, hostId, tenantId || '');
}

function setActive(id, active) {
  getDb().prepare('UPDATE outbound_webhooks SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
}

function setEvents(id, events) {
  getDb().prepare('UPDATE outbound_webhooks SET events = ? WHERE id = ?').run(JSON.stringify(events), id);
}

function remove(id, hostId, tenantId) {
  return getDb().prepare(
    'DELETE FROM outbound_webhooks WHERE id = ? AND host_id = ? AND tenant_id = ?'
  ).run(id, hostId, tenantId || '').changes;
}

module.exports = {
  fireWebhooks: fireWebhooks,
  fireOne:      fireOne,
  listByHost:   listByHost,
  countByHost:  countByHost,
  create:       create,
  getOne:       getOne,
  getFull:      getFull,
  setActive:    setActive,
  setEvents:    setEvents,
  remove:       remove,
};
