'use strict';
// Launch checklist for admins (GET /api/admin/launch).
//
// Three kinds of item:
// - auto:  read from the running server (settings present, backups, disk,
//          reboot needed). Settings are yes/no only: never their values.
// - proof: something that really happened on this server, recorded the first
//          time it does (2+ cameras on one stage, an OBS/encoder connected,
//          a stream sent to another platform). Counts and times only: no
//          user, room or key is stored.
// - check: steps only a person can confirm (a test on two phones, a setting
//          in another service). An admin ticks them; who and when is kept.

var fs = require('fs');

var PROOFS = {
  'multi-camera': 'Two or more cameras on one stage',
  'obs-in': 'OBS or another encoder connected',
  'costream-out': 'A show sent to another platform'
};
var CHECKS = {
  'two-phone-test': 'Two-phone test: host on one phone, guest on another (one on mobile data)',
  'obs-test': 'OBS test: stream from OBS shows in the room with sound',
  'stripe-key-rolled': 'Old live Stripe key rolled in the Stripe dashboard',
  'live-payments-ok': 'Real payments on purpose (a new, unleaked live key)',
  'resend-domain': 'Sending domain verified in Resend',
  'supabase-smtp': 'Sign-in emails sent through your own email service (Supabase custom SMTP)',
  'supabase-leaked-pw': 'Supabase: leaked-password protection on',
  'uptime-monitor': 'Outside uptime monitor watching /api/health',
  'recording-audio': 'A recording plays back every guest\u2019s voice'
};

function create(deps) {
  var db = deps.db;
  var now = deps.now || Date.now;
  var exists = deps.exists || function(p) { try { return fs.existsSync(p); } catch (e) { return false; } };
  var readText = deps.readText || function(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } };
  db.exec('CREATE TABLE IF NOT EXISTS launch_proof (kind TEXT PRIMARY KEY, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE IF NOT EXISTS launch_checks (id TEXT PRIMARY KEY, done INTEGER NOT NULL, by_name TEXT, at INTEGER NOT NULL)');

  var lastWrite = {};
  // Something real happened. Cheap to call often: at most one write a minute per kind.
  function note(kind, n) {
    if (!PROOFS[kind]) return;
    n = Math.max(1, parseInt(n, 10) || 1);
    var t = now();
    var row = db.prepare('SELECT * FROM launch_proof WHERE kind = ?').get(kind);
    if (row && n <= row.best && lastWrite[kind] && t - lastWrite[kind] < 60000) return;
    lastWrite[kind] = t;
    if (!row) db.prepare('INSERT INTO launch_proof (kind, first_at, last_at, count, best) VALUES (?,?,?,1,?)').run(kind, t, t, n);
    else db.prepare('UPDATE launch_proof SET last_at = ?, count = count + 1, best = MAX(best, ?) WHERE kind = ?').run(t, n, kind);
  }
  function setCheck(id, done, byName) {
    if (!CHECKS[id]) return false;
    db.prepare('INSERT INTO launch_checks (id, done, by_name, at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET done = excluded.done, by_name = excluded.by_name, at = excluded.at')
      .run(id, done ? 1 : 0, String(byName || '').slice(0, 60), now());
    return true;
  }

  // opts: { stripeMode, pgUp, turnOk, ingestOk, backup: {at, ok, uploaded}, diskFreePct, s3, resendDomain: 'verified'|'pending'|null }
  function report(env, opts) {
    env = env || {}; opts = opts || {};
    var has = function(k) { return !!String(env[k] || '').trim(); };
    var proofs = {}; db.prepare('SELECT * FROM launch_proof').all().forEach(function(r) { proofs[r.kind] = r; });
    var checks = {}; db.prepare('SELECT * FROM launch_checks').all().forEach(function(r) { checks[r.id] = r; });
    var groups = [];
    var group = function(title) { var g = { title: title, items: [] }; groups.push(g); return g; };
    var item = function(g, id, label, state, how, extra) { g.items.push(Object.assign({ id: id, label: label, state: state, how: state === 'ok' ? null : how }, extra || {})); };
    var check = function(g, id, how, also) {
      var c = checks[id];
      var ok = !!(c && c.done) || !!also;
      item(g, id, CHECKS[id], ok ? 'ok' : 'todo', how, { kind: 'check', ticked: !!(c && c.done), by: c && c.done ? c.by_name : null, at: c && c.done ? c.at : null, auto: !!also && !(c && c.done) });
    };
    var proof = function(g, kind, how) {
      var p = proofs[kind];
      item(g, kind, PROOFS[kind], p ? 'ok' : 'todo', how, { kind: 'proof', firstAt: p ? p.first_at : null, lastAt: p ? p.last_at : null, count: p ? p.count : 0, best: p ? p.best : 0 });
    };

    var pay = group('Payments');
    var mode = opts.stripeMode;
    if (mode === 'live') {
      var meant = checks['live-payments-ok'] && checks['live-payments-ok'].done;
      item(pay, 'stripe-mode', 'Payments are in LIVE mode: real cards are charged', meant ? 'ok' : 'warn',
        'If this isn\u2019t on purpose, paste your test keys in Admin \u2192 Server keys \u2192 Payments and restart. If it is, tick "Real payments on purpose" below.', { kind: 'auto' });
      check(pay, 'live-payments-ok', 'Tick only if the live key is new and was never shared.');
    } else {
      item(pay, 'stripe-mode', mode === 'test' ? 'Payments in test mode (no real money moves)' : 'Payments not connected', mode === 'test' ? 'ok' : 'todo',
        'Paste your Stripe keys in Admin \u2192 Server keys \u2192 Payments.', { kind: 'auto' });
    }
    check(pay, 'stripe-key-rolled', 'Stripe dashboard \u2192 Developers \u2192 API keys \u2192 roll the secret key.');

    var live = group('Real shows on this server');
    proof(live, 'multi-camera', 'Go live and bring a second phone on stage with its camera on.');
    proof(live, 'obs-in', 'Stream from OBS (More \u2192 Push to TV shows the server and key). If OBS says "Failed to connect", open TCP 1935 in the hPanel firewall.');
    proof(live, 'costream-out', 'Add a destination (YouTube, Twitch\u2026) and go live.');
    check(live, 'two-phone-test', 'Host on one phone, guest on the other, one of them on mobile data, both see and hear each other.');
    check(live, 'obs-test', 'The OBS picture and sound show in the room and on the watch page.');
    check(live, 'recording-audio', 'Record a short show with two guests and play it back.');

    var srv = group('Server');
    item(srv, 'postgres', 'Database connected', opts.pgUp ? 'ok' : 'todo', 'Set SUPABASE_DB_URL and restart.', { kind: 'auto' });
    item(srv, 'turn', 'TURN relay for guests on strict networks', opts.turnOk ? 'ok' : 'todo', 'Run coturn and set TURN_URL and TURN_SECRET.', { kind: 'auto' });
    item(srv, 'ingest', 'OBS ingest set up', opts.ingestOk ? 'ok' : 'todo', 'Set up MediaMTX on port 1935 (see docs).', { kind: 'auto' });
    var b = opts.backup || {};
    var fresh = b.ok && b.at && now() - Date.parse(b.at) < 8 * 86400000;
    item(srv, 'backup', b.at ? 'Database backup ' + (b.ok ? 'made ' + String(b.at).slice(0, 10) : 'failed') : 'Database backup', fresh ? 'ok' : 'todo',
      b.ok === false ? 'The last backup failed: check the server log.' : 'A backup runs weekly after a restart; check back later.', { kind: 'auto' });
    item(srv, 's3', 'Off-server storage for replays and backups (S3)', opts.s3 ? 'ok' : 'todo',
      'Paste your bucket and keys in Admin \u2192 Server keys \u2192 Storage, then restart. Until then they live only on this server\u2019s disk.', { kind: 'auto' });
    item(srv, 'cdn', 'CDN for big audiences', has('HLS_CDN_BASE') ? 'ok' : 'todo',
      'Put a CDN (Bunny, Cloudflare\u2026) in front of /hls/ and set HLS_CDN_BASE. Optional until audiences grow.', { kind: 'auto', optional: true });
    var disk = opts.diskFreePct;
    item(srv, 'disk', 'Disk space' + (disk != null ? ' (' + disk + '% free)' : ''), disk == null || disk >= 20 ? 'ok' : 'warn', 'Delete old recordings or grow the disk.', { kind: 'auto' });
    // nginx isn't updated by the deploy. Only judged when its file is readable.
    var ngx = readText(opts.nginxConf || '/etc/nginx/nginx.conf');
    if (ngx != null) {
      var current = /location\s+\/l\//.test(ngx) && /hls_auth/.test(ngx);
      item(srv, 'nginx', current ? 'Web server (nginx) settings up to date' : 'Web server (nginx) settings are out of date', current ? 'ok' : 'todo',
        'Shared links show no preview until this is done. hPanel \u2192 VPS \u2192 Browser terminal, then paste the block from docs/NGINX.md (it keeps a backup and checks the file before using it).', { kind: 'auto' });
    }
    var reboot = exists('/var/run/reboot-required');
    item(srv, 'reboot', reboot ? 'Server needs a reboot for system updates' : 'No reboot pending', reboot ? 'warn' : 'ok',
      'Pick a quiet time, then: sudo reboot. pm2 brings the app back.', { kind: 'auto' });

    var mon = group('Email and alerts');
    item(mon, 'resend-key', 'Email sending set up', has('RESEND_API_KEY') ? 'ok' : 'todo', 'Set RESEND_API_KEY.', { kind: 'auto' });
    check(mon, 'resend-domain', 'Resend \u2192 Domains \u2192 add the DNS records in hPanel until it says Verified.', opts.resendDomain === 'verified');
    check(mon, 'supabase-smtp', 'Supabase\u2019s built-in email sends only a few sign-in emails an hour. Supabase \u2192 Authentication \u2192 Emails \u2192 SMTP Settings: host smtp.resend.com, port 465, user resend, password your Resend key, sender no-reply@seewhylive.online. See docs/EMAIL.md.');
    item(mon, 'alerts', 'Crash alerts sent to you', has('ERROR_ALERT_WEBHOOK') ? 'ok' : 'todo', 'Paste a Discord or Slack webhook link in Admin \u2192 Server keys \u2192 Alerts.', { kind: 'auto' });
    check(mon, 'uptime-monitor', 'A free monitor (UptimeRobot, Better Stack\u2026) on https://api.seewhylive.online/api/health every 5 minutes.');
    check(mon, 'supabase-leaked-pw', 'Supabase \u2192 Authentication \u2192 Passwords \u2192 turn on leaked-password protection.');

    var all = [].concat.apply([], groups.map(function(g) { return g.items; })).filter(function(i) { return !i.optional; });
    var done = all.filter(function(i) { return i.state === 'ok'; }).length;
    return { done: done, total: all.length, warnings: all.filter(function(i) { return i.state === 'warn'; }).length, groups: groups };
  }

  return { note: note, setCheck: setCheck, report: report, purge: function() { db.exec('DELETE FROM launch_proof; DELETE FROM launch_checks;'); } };
}

module.exports = { create: create, PROOFS: PROOFS, CHECKS: CHECKS };
