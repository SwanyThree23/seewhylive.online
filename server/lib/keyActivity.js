'use strict';
// Key activity: one row per call this server makes to an AI or email provider
// (OpenRouter, OpenAI, ElevenLabs, Resend), for Admin -> Server keys.
//
// Stored per call: provider, feature, whose key (the server's or a creator's
// own), result (ok | refused | failed | no-answer), HTTP status, duration and
// time. Never stored: the key, what was sent, what came back, who asked.
// Kept 180 days.
//
// install() watches global fetch and https.request (the OpenAI SDK goes
// through https.request via node-fetch). It only listens: requests, replies
// and errors pass through unchanged, and a failure in here never breaks a call.

var KEEP_MS = 180 * 24 * 3600 * 1000;
var MAX_ROWS = 200000;

var PROVIDERS = {
  'openrouter.ai': { id: 'openrouter', env: 'OPENROUTER_API_KEY' },
  'api.openai.com': { id: 'openai', env: 'OPENAI_API_KEY' },
  'api.elevenlabs.io': { id: 'elevenlabs', env: 'ELEVENLABS_API_KEY' },
  'api.resend.com': { id: 'resend', env: 'RESEND_API_KEY' },
};
var LABELS = { openrouter: 'OpenRouter', openai: 'OpenAI', elevenlabs: 'ElevenLabs', resend: 'Resend' };

// Path -> feature, in plain words. Unknown paths are "other".
var FEATURES = [
  [/^\/api\/v1\/chat\/completions/, 'AI text'],
  [/^\/api\/v1\/key\b/, 'Connection check'],
  [/^\/v1\/audio\/speech/, 'Voices'],
  [/^\/v1\/audio\/transcriptions/, 'Speech to text'],
  [/^\/v1\/images/, 'Images'],
  [/^\/v1\/models\b/, 'Connection check'],
  [/^\/v1\/chat\/completions/, 'AI text'],
  [/^\/v1\/music/, 'Song audio'],
  [/^\/v1\/text-to-speech/, 'Voices'],
  [/^\/v1\/user\b/, 'Connection check'],
  [/^\/emails/, 'Email'],
  [/^\/domains/, 'Connection check'],
];

function feature(pathname) {
  for (var i = 0; i < FEATURES.length; i++) if (FEATURES[i][0].test(pathname)) return FEATURES[i][1];
  return 'Other';
}

function resultOf(status) {
  if (!status) return 'no-answer';
  if (status < 400) return 'ok';
  if (status < 500) return 'refused';
  return 'failed';
}

// The key in a request's headers, only to compare with the server's own.
function keyIn(headers) {
  if (!headers) return '';
  var get = typeof headers.get === 'function' ? function(n) { return headers.get(n); } : function(n) {
    var ks = Object.keys(headers);
    for (var i = 0; i < ks.length; i++) if (ks[i].toLowerCase() === n) return headers[ks[i]];
    return undefined;
  };
  var v = get('authorization') || get('xi-api-key') || '';
  if (Array.isArray(v)) v = v[0];
  return String(v).replace(/^Bearer\s+/i, '');
}

function create(opts) {
  var db = opts.db;
  var now = opts.now || Date.now;
  var env = opts.env || process.env;
  db.exec('CREATE TABLE IF NOT EXISTS key_activity (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, provider TEXT NOT NULL, feature TEXT NOT NULL, ' +
    'whose TEXT NOT NULL, result TEXT NOT NULL, status INTEGER, ms INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS key_activity_ts ON key_activity(ts)');
  var ins = db.prepare('INSERT INTO key_activity (ts, provider, feature, whose, result, status, ms) VALUES (?, ?, ?, ?, ?, ?, ?)');
  var lastPrune = 0;

  function prune() {
    db.prepare('DELETE FROM key_activity WHERE ts < ?').run(now() - KEEP_MS);
    var n = db.prepare('SELECT COUNT(*) AS n FROM key_activity').get().n;
    if (n > MAX_ROWS) db.prepare('DELETE FROM key_activity WHERE id IN (SELECT id FROM key_activity ORDER BY id ASC LIMIT ?)').run(n - MAX_ROWS);
  }

  // A call that went out: url string/URL, the request headers, then done(status) later.
  function start(url, headers) {
    var u;
    try { u = new URL(String(url)); } catch (e) { return null; }
    var p = PROVIDERS[u.hostname];
    if (!p) return null;
    var key = keyIn(headers);
    var whose = key && env[p.env] && key === env[p.env] ? 'server' : 'creator';
    var t0 = now();
    var finished = false;
    return function done(status) {
      if (finished) return;
      finished = true;
      try {
        ins.run(now(), p.id, feature(u.pathname), whose, resultOf(status), status || null, Math.max(0, now() - t0));
        if (now() - lastPrune > 3600 * 1000) { lastPrune = now(); prune(); }
      } catch (e) { /* the log must never break a call */ }
    };
  }

  function install(targets) {
    var g = targets.global;
    if (g && typeof g.fetch === 'function' && !g.fetch.__keyActivity) {
      var origFetch = g.fetch;
      var wrapped = function(input, init) {
        var done = null;
        try {
          var url = typeof input === 'string' || input instanceof URL ? input : input && input.url;
          done = start(url, (init && init.headers) || (input && input.headers));
        } catch (e) { done = null; }
        var p = origFetch.apply(this, arguments);
        if (!done) return p;
        return p.then(function(res) { done(res && res.status); return res; }, function(err) { done(0); throw err; });
      };
      wrapped.__keyActivity = true;
      g.fetch = wrapped;
    }
    var https = targets.https;
    if (https && !https.request.__keyActivity) {
      var origReq = https.request;
      var wrappedReq = function(a, b) {
        var req = origReq.apply(this, arguments);
        try {
          var o = (typeof a === 'string' || a instanceof URL) ? Object.assign({ href: String(a) }, (b && typeof b === 'object') ? b : {}) : (a || {});
          var href = o.href || ('https://' + (o.hostname || o.host || '').replace(/:\d+$/, '') + (o.path || '/'));
          var done = start(href, o.headers || (typeof req.getHeaders === 'function' ? req.getHeaders() : null));
          if (done) {
            req.once('response', function(res) { done(res.statusCode); });
            req.once('error', function() { done(0); });
            req.once('close', function() { done(0); });
          }
        } catch (e) { /* only listening */ }
        return req;
      };
      wrappedReq.__keyActivity = true;
      https.request = wrappedReq;
    }
  }

  var RANGES = { '24h': 24 * 3600 * 1000, '7d': 7 * 24 * 3600 * 1000, '30d': 30 * 24 * 3600 * 1000, '180d': KEEP_MS };

  // Admin view: filters from fixed lists only.
  function list(q) {
    q = q || {};
    var since = now() - (RANGES[q.range] || RANGES['7d']);
    var where = ['ts >= ?'];
    var args = [since];
    if (LABELS[q.provider]) { where.push('provider = ?'); args.push(q.provider); }
    if (q.result === 'problems') where.push("result != 'ok'");
    else if (/^(ok|refused|failed|no-answer)$/.test(q.result || '')) { where.push('result = ?'); args.push(q.result); }
    var w = ' WHERE ' + where.join(' AND ');
    var rowsQ = db.prepare('SELECT ts, provider, feature, whose, result, status, ms FROM key_activity' + w + ' ORDER BY id DESC LIMIT 100');
    var sumsQ = db.prepare('SELECT provider, COUNT(*) AS calls, SUM(CASE WHEN result = \'ok\' THEN 0 ELSE 1 END) AS problems, ' +
      'CAST(AVG(ms) AS INTEGER) AS avgMs, MAX(ts) AS lastTs FROM key_activity' + w + ' GROUP BY provider');
    var rows = rowsQ.all.apply(rowsQ, args);
    var sums = sumsQ.all.apply(sumsQ, args);
    return {
      range: RANGES[q.range] ? q.range : '7d',
      providers: Object.keys(LABELS).map(function(id) {
        var s = sums.filter(function(x) { return x.provider === id; })[0];
        return { id: id, label: LABELS[id], calls: s ? s.calls : 0, problems: s ? s.problems : 0, avgMs: s ? s.avgMs : null, lastTs: s ? s.lastTs : null };
      }),
      rows: rows.map(function(r) { return Object.assign({ label: LABELS[r.provider] }, r); }),
      keptDays: 180,
    };
  }

  return { start: start, install: install, list: list, prune: prune };
}

module.exports = { create: create, feature: feature, resultOf: resultOf, LABELS: LABELS };
