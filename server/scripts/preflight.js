#!/usr/bin/env node
'use strict';
// Broadcast preflight: checks everything Go Live, OBS ingest, platform fanout
// and guest co-streaming depend on, on THIS machine. Run on the VPS:
//
//   cd /opt/seewhy/server && npm run preflight
//   npm run preflight -- --no-publish     # skip the loopback media test
//   npm run preflight -- --json           # machine-readable output
//
// Optional real-platform test (pushes a 12 s test pattern; the key is never
// printed — put the URL in the environment, not on the command line):
//   PREFLIGHT_PUSH_URL='rtmp://a.rtmp.youtube.com/live2/<key>' npm run preflight
//
// Exit code: 0 when nothing failed, 1 otherwise.

var path = require('path');
var fs = require('fs');
var os = require('os');
var net = require('net');
var http = require('http');
var dgram = require('dgram');
var crypto = require('crypto');
var cp = require('child_process');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), override: true });
var pf = require('../lib/preflight');

var args = process.argv.slice(2);
var JSON_OUT = args.indexOf('--json') !== -1;
var NO_PUBLISH = args.indexOf('--no-publish') !== -1;
var PORT = Number(process.env.PORT || 3001);
var MTX_API = process.env.PREFLIGHT_MTX_API || 'http://127.0.0.1:9997';
var HLS_BASE = process.env.PREFLIGHT_HLS || 'http://127.0.0.1:8888';
var RTMP_HOST = '127.0.0.1';
var RTMP_PORT = Number(process.env.RTMP_INGEST_PORT || 1935);

var results = [];
function add(r) { results.push(r); if (!JSON_OUT) print(r); }
function print(r) {
  var icon = r.status === 'pass' ? '✔' : r.status === 'warn' ? '⚠' : '✖';
  var color = r.status === 'pass' ? '\x1b[32m' : r.status === 'warn' ? '\x1b[33m' : '\x1b[31m';
  var tty = process.stdout.isTTY;
  console.log((tty ? color : '') + icon + ' ' + r.name + (tty ? '\x1b[0m' : '') + ' — ' + r.detail);
  if (r.fix && r.status !== 'pass') console.log('    → ' + r.fix);
}
function section(t) { if (!JSON_OUT) console.log('\n' + t); }

function run(cmd, argv, timeout) {
  var r = cp.spawnSync(cmd, argv, { encoding: 'utf8', timeout: timeout || 10000 });
  if (r.error) return null;
  return (r.stdout || '') + (r.stderr || '');
}

// Follows up to 3 redirects, carrying cookies (MediaMTX's HLS server answers
// the first request with a 302 ?cookieCheck=1 before serving the playlist).
function httpReq(method, url, body, headers, timeout, hops) {
  hops = hops || 0;
  return new Promise(function(resolve) {
    var u = new URL(url);
    var data = body ? JSON.stringify(body) : null;
    var req = http.request({ method: method, hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      headers: Object.assign(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}, headers || {}),
      timeout: timeout || 4000 }, function(res) {
      var chunks = '';
      res.on('data', function(c) { chunks += c; });
      res.on('end', function() {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3 && method === 'GET') {
          var cookie = (res.headers['set-cookie'] || []).map(function(c) { return c.split(';')[0]; }).join('; ');
          var next = new URL(res.headers.location, url).toString();
          resolve(httpReq('GET', next, null, Object.assign({}, headers || {}, cookie ? { Cookie: cookie } : {}), timeout, hops + 1));
          return;
        }
        resolve({ status: res.statusCode, body: chunks });
      });
    });
    req.on('timeout', function() { req.destroy(); resolve(null); });
    req.on('error', function() { resolve(null); });
    if (data) req.write(data);
    req.end();
  });
}

function tcpOpen(host, port) {
  return new Promise(function(resolve) {
    var s = net.connect({ host: host, port: port, timeout: 3000 });
    s.on('connect', function() { s.destroy(); resolve(true); });
    s.on('timeout', function() { s.destroy(); resolve(false); });
    s.on('error', function() { resolve(false); });
  });
}

function udpBindable(port) {
  return new Promise(function(resolve) {
    var s = dgram.createSocket('udp4');
    s.once('error', function() { try { s.close(); } catch (e) {} resolve(false); });
    s.bind(port, '127.0.0.1', function() { s.close(function() { resolve(true); }); });
  });
}

function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

function probe(url) {
  var out = run('ffprobe', ['-v', 'error', '-rw_timeout', '8000000', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', url], 20000);
  if (!out) return [];
  try {
    var j = JSON.parse(out.slice(out.indexOf('{')));
    return (j.streams || []).map(function(s) { return s.codec_type + ':' + s.codec_name; });
  } catch (e) { return []; }
}

function testPattern(url, seconds) {
  return cp.spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-re',
    '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', String(seconds),
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-g', '60', '-b:v', '2500k',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
    '-f', 'flv', url], { stdio: ['ignore', 'ignore', 'pipe'] });
}

(async function main() {
  section('Environment (server/.env)');
  add(pf.checkNode(process.version));
  pf.checkEnv(process.env).forEach(add);

  section('FFmpeg');
  var ver = run('ffmpeg', ['-hide_banner', '-version']);
  pf.checkFfmpeg(ver, ver ? run('ffmpeg', ['-hide_banner', '-encoders']) : '', ver ? run('ffmpeg', ['-hide_banner', '-protocols']) : '').forEach(add);
  add(run('ffprobe', ['-version'])
    ? pf.result('ffprobe', 'pass', 'available')
    : pf.result('ffprobe', 'warn', 'not found', 'Install ffmpeg (ships ffprobe) — used by stream status and this preflight.'));

  section('MediaMTX');
  var info = await httpReq('GET', MTX_API + '/v3/info');
  var mtxVersion = null;
  if (info && info.status === 200) { try { mtxVersion = JSON.parse(info.body).version; } catch (e) {} }
  if (!mtxVersion) { var bin = run('mediamtx', ['--version']); mtxVersion = bin ? bin.trim().split('\n')[0] : null; }
  add(pf.checkMediamtxVersion(mtxVersion));
  var rtmpUp = await tcpOpen(RTMP_HOST, RTMP_PORT);
  add(rtmpUp
    ? pf.result('RTMP port ' + RTMP_PORT, 'pass', 'MediaMTX is accepting connections')
    : pf.result('RTMP port ' + RTMP_PORT, 'fail', 'nothing listening on ' + RTMP_HOST + ':' + RTMP_PORT, 'Start MediaMTX with deploy/mediamtx.yml (systemctl status mediamtx).'));

  section('Backend ingest auth (/api/rtmp/authorize)');
  var secret = process.env.RTMP_CALLBACK_SECRET || '';
  var authUrl = 'http://127.0.0.1:' + PORT + '/api/rtmp/authorize' + (secret ? '?secret=' + encodeURIComponent(secret) : '');
  var probeId = crypto.randomUUID();
  var denyRemote = await httpReq('POST', authUrl, { action: 'publish', path: 'live/' + probeId, query: '', ip: '203.0.113.9', protocol: 'rtmp' });
  if (!denyRemote) {
    add(pf.result('Backend reachable', 'fail', 'no answer on 127.0.0.1:' + PORT, 'Is the server running? pm2 status seewhy-server'));
  } else {
    add(pf.result('Backend reachable', 'pass', 'port ' + PORT));
    add(denyRemote.status === 401
      ? pf.result('Keyless remote publish refused', 'pass', 'fails closed (401)')
      : pf.result('Keyless remote publish refused', 'fail', 'answered ' + denyRemote.status, 'Anyone could publish to your ingest. Check RTMP_CALLBACK_SECRET and that routes.js is current.'));
    var allowLocal = await httpReq('POST', authUrl, { action: 'publish', path: 'live/' + probeId, query: 'src=sfu', ip: '127.0.0.1', protocol: 'rtmp' });
    add(allowLocal && allowLocal.status === 200
      ? pf.result('In-app bridge publish allowed', 'pass', 'loopback publish accepted with the callback secret')
      : pf.result('In-app bridge publish allowed', 'fail', 'answered ' + (allowLocal ? allowLocal.status : 'nothing'), 'The backend rejects its own bridge: RTMP_CALLBACK_SECRET in server/.env must match what the running server loaded (restart it after editing .env).'));
    if (secret && process.env.NODE_ENV === 'production') {
      var noSecret = await httpReq('POST', 'http://127.0.0.1:' + PORT + '/api/rtmp/authorize', { action: 'publish', path: 'live/' + probeId, query: 'src=sfu', ip: '127.0.0.1', protocol: 'rtmp' });
      add(noSecret && noSecret.status === 401
        ? pf.result('Callback without secret refused', 'pass', '401')
        : pf.result('Callback without secret refused', 'fail', 'answered ' + (noSecret ? noSecret.status : 'nothing'), 'The authorize endpoint accepts calls without the secret.'));
    }
  }

  section('Database');
  if (process.env.SUPABASE_DB_URL) {
    var db = null;
    try { db = require('../db'); } catch (e) { db = null; }
    var pg = db ? await Promise.race([db.query('SELECT 1 AS ok').then(function() { return true; }, function(e) { return e.message; }), wait(6000).then(function() { return 'timeout'; })]) : 'db module failed to load';
    add(pg === true
      ? pf.result('Postgres', 'pass', 'SELECT 1 ok')
      : pf.result('Postgres', 'fail', String(pg).slice(0, 120), 'Check SUPABASE_DB_URL and that this VPS can reach the database (Supabase → Database → Network restrictions).'));
    try { if (db && db.pool && db.pool.end) db.pool.end(); } catch (e) {}
  } else {
    add(pf.result('Postgres', 'fail', 'skipped — SUPABASE_DB_URL not set', 'See SUPABASE_DB_URL above.'));
  }

  section('Bridge resources');
  var freeUdp = 0;
  for (var i = 0; i < 5; i++) { if (await udpBindable(50000 + 2 * Math.floor(Math.random() * 4999))) freeUdp += 1; }
  add(freeUdp >= 4
    ? pf.result('Bridge UDP ports 50000-59998', 'pass', freeUdp + '/5 sampled ports free')
    : pf.result('Bridge UDP ports 50000-59998', 'warn', 'only ' + freeUdp + '/5 sampled ports free', 'Another service uses this range; the bridge retries other pairs but may fail under load.'));
  var logDir = process.env.BRIDGE_LOG_DIR || '/var/log/seewhy';
  var writable = false;
  try { fs.mkdirSync(logDir, { recursive: true }); fs.accessSync(logDir, fs.constants.W_OK); writable = true; } catch (e) {}
  add(writable
    ? pf.result('Bridge log dir', 'pass', logDir)
    : pf.result('Bridge log dir', 'warn', logDir + ' not writable — logs go to ' + os.tmpdir(), 'mkdir -p ' + logDir + ' && chown <pm2 user> ' + logDir));
  add(pf.result('mediasoup UDP 40000-49999', 'warn', 'cannot be checked from inside the server', 'Make sure the VPS firewall / cloud security group allows inbound UDP 40000-49999, or browsers cannot send video.'));

  section('Media round trip');
  if (NO_PUBLISH) {
    add(pf.result('Loopback publish → read', 'warn', 'skipped (--no-publish)'));
  } else if (!ver || !rtmpUp) {
    add(pf.result('Loopback publish → read', 'fail', 'skipped — ffmpeg or MediaMTX missing (see above)'));
  } else {
    var testId = crypto.randomUUID();
    var testUrl = 'rtmp://' + RTMP_HOST + ':' + RTMP_PORT + '/live/' + testId;
    var pub = testPattern(testUrl + '?src=sfu', 12);
    var pubErr = '';
    pub.stderr.on('data', function(c) { pubErr = (pubErr + c).slice(-400); });
    await wait(4000);
    var codecs = probe(testUrl);
    var r = pf.checkLoopbackProbe(codecs);
    if (r.status === 'fail' && pubErr) r.detail += ' (publisher: ' + pubErr.trim().split('\n').pop().slice(0, 120) + ')';
    add(r);
    var hls = await httpReq('GET', HLS_BASE + '/live/' + testId + '/index.m3u8', null, null, 8000);
    add(hls && hls.status === 200
      ? pf.result('HLS playback', 'pass', 'playlist served for the test stream')
      : pf.result('HLS playback', 'warn', 'no playlist at ' + HLS_BASE + '/live/<id>/index.m3u8 (' + (hls ? hls.status : 'no answer') + ')', 'Viewers on the HLS fallback will not get video. Check hls: yes / hlsAddress in mediamtx.yml and the nginx /hls proxy.'));
    try { pub.kill('SIGTERM'); } catch (e) {}
  }

  var pushUrl = process.env.PREFLIGHT_PUSH_URL;
  if (pushUrl) {
    section('Real destination push');
    if (!/^rtmps?:\/\//i.test(pushUrl)) {
      add(pf.result('Destination push', 'fail', 'PREFLIGHT_PUSH_URL must start with rtmp:// or rtmps://'));
    } else {
      var push = testPattern(pushUrl, 12);
      var pushErr = '';
      var exited = null;
      push.stderr.on('data', function(c) { pushErr = (pushErr + c).slice(-600); });
      push.on('exit', function(code) { exited = code; });
      await wait(10000);
      var redacted = pf.redactUrl(pushUrl);
      var lastErr = pushErr.split(pushUrl).join(redacted).trim().split('\n').pop();
      if (exited === null) {
        add(pf.result('Destination push', 'pass', 'streamed 10 s to ' + redacted + ' — check the platform dashboard shows the test pattern'));
        try { push.kill('SIGTERM'); } catch (e) {}
      } else {
        add(pf.result('Destination push', 'fail', 'ffmpeg exited (' + exited + '): ' + String(lastErr || 'no output').slice(0, 160), 'Check the stream key and that outbound TCP 1935 (rtmp) / 443 (rtmps) is allowed.'));
      }
    }
  }

  var s = pf.summarize(results);
  if (JSON_OUT) {
    console.log(JSON.stringify({ ok: s.ok, summary: s, results: results }, null, 2));
  } else {
    console.log('\n' + (s.ok ? 'READY' : 'NOT READY') + ' — ' + s.pass + ' passed, ' + s.warn + ' warnings, ' + s.fail + ' failed');
  }
  process.exit(s.ok ? 0 : 1);
})().catch(function(e) {
  console.error('preflight crashed:', e && e.message);
  process.exit(2);
});
