'use strict';
// Broadcast preflight — pure checks (no I/O) used by scripts/preflight.js.
// Each check returns { name, status: 'pass'|'warn'|'fail', detail, fix? }.

var MIN_MEDIAMTX = '1.8.0';
// mediasoup, Supabase and the rest of server/ need Node 22 (CI runs 22).
var MIN_NODE = '22.0.0';
var DEFAULT_ANNOUNCED_IP = '2.24.194.112'; // mediasoup.js fallback

function result(name, status, detail, fix) {
  var r = { name: name, status: status, detail: detail };
  if (fix) r.fix = fix;
  return r;
}

// "v1.9.3", "1.9.3", "mediamtx v1.12.0" → [1, 9, 3]; null if none.
function parseVersion(s) {
  var m = /v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(s || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}

function versionAtLeast(have, min) {
  var a = parseVersion(have);
  var b = parseVersion(min);
  if (!a || !b) return false;
  for (var i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return true;
}

// Environment for the live pipeline. `env` is process.env (after .env load).
function checkEnv(env) {
  var out = [];
  var prod = env.NODE_ENV === 'production';
  out.push(prod
    ? result('NODE_ENV', 'pass', 'production')
    : result('NODE_ENV', 'warn', String(env.NODE_ENV || '(unset)'), 'Set NODE_ENV=production on the VPS (pm2 config does this).'));

  var jwt = String(env.JWT_SECRET || '');
  if (!jwt) out.push(result('JWT_SECRET', 'fail', 'not set', 'Set JWT_SECRET (openssl rand -hex 32). Sign-in and every socket role depend on it.'));
  else if (jwt.length < 32) out.push(result('JWT_SECRET', 'warn', 'only ' + jwt.length + ' characters', 'Use at least 32 random characters.'));
  else out.push(result('JWT_SECRET', 'pass', 'set (' + jwt.length + ' chars)'));

  var cb = String(env.RTMP_CALLBACK_SECRET || '');
  if (!cb) {
    out.push(result('RTMP_CALLBACK_SECRET', prod ? 'fail' : 'warn', 'not set',
      'Set RTMP_CALLBACK_SECRET (openssl rand -hex 24) in server/.env AND in MediaMTX\'s environment, with MTX_AUTHHTTPADDRESS=http://127.0.0.1:3001/api/rtmp/authorize?secret=<value>. Without it every RTMP publish is refused in production.'));
  } else if (cb.length < 24) {
    out.push(result('RTMP_CALLBACK_SECRET', 'warn', 'only ' + cb.length + ' characters', 'Use at least 24 random characters.'));
  } else {
    out.push(result('RTMP_CALLBACK_SECRET', 'pass', 'set'));
  }

  var vs = String(env.VAULT_SECRET || '');
  out.push(/^[0-9a-f]{64}$/i.test(vs)
    ? result('VAULT_SECRET', 'pass', 'set (64 hex)')
    : result('VAULT_SECRET', 'fail', vs ? 'must be 64 hex characters' : 'not set',
      'Set VAULT_SECRET to 64 hex chars (openssl rand -hex 32). Saved stream keys (platform + guest co-stream) are encrypted with it — keep it stable or saved keys become unreadable.'));

  var ip = String(env.MEDIASOUP_ANNOUNCED_IP || '');
  if (!ip) out.push(result('MEDIASOUP_ANNOUNCED_IP', 'warn', 'not set — falls back to ' + DEFAULT_ANNOUNCED_IP, 'Set it to this VPS\'s public IPv4 so browsers can reach the SFU.'));
  else if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) out.push(result('MEDIASOUP_ANNOUNCED_IP', prod ? 'fail' : 'warn', ip + ' is a private address', 'Browsers outside this network cannot connect. Use the public IPv4.'));
  else out.push(result('MEDIASOUP_ANNOUNCED_IP', 'pass', ip));

  out.push(env.SUPABASE_DB_URL
    ? result('SUPABASE_DB_URL', 'pass', 'set')
    : result('SUPABASE_DB_URL', 'fail', 'not set', 'Set the direct Postgres URI (Supabase → Project Settings → Database). Stream keys for OBS ingest are looked up there.'));

  if (env.COSTREAM_ALLOW_HOSTS) {
    out.push(result('COSTREAM_ALLOW_HOSTS', prod ? 'warn' : 'pass',
      prod ? 'set but ignored in production' : 'dev allow-list: ' + env.COSTREAM_ALLOW_HOSTS,
      prod ? 'Remove it from the production .env — it is a test-only switch.' : undefined));
  }

  var pub = String(env.RTMP_PUBLIC_HOST || '');
  out.push(pub
    ? result('RTMP_PUBLIC_HOST', 'pass', pub)
    : result('RTMP_PUBLIC_HOST', 'warn', 'not set — OBS will be shown the site hostname', 'Set it if RTMP is served from a different hostname than the website (e.g. behind Cloudflare, which does not proxy port 1935).'));
  return out;
}

// `ffmpeg -hide_banner -encoders` and `-protocols` output.
function checkFfmpeg(versionLine, encoders, protocols) {
  var out = [];
  if (!versionLine) {
    out.push(result('ffmpeg', 'fail', 'not found on PATH', 'apt-get install -y ffmpeg'));
    return out;
  }
  out.push(result('ffmpeg', 'pass', String(versionLine).split('\n')[0].slice(0, 80)));
  var enc = String(encoders || '');
  out.push(/\blibx264\b/.test(enc)
    ? result('ffmpeg libx264', 'pass', 'H.264 encoder available')
    : result('ffmpeg libx264', 'fail', 'missing', 'The bridge encodes H.264 with libx264. Install a full build: apt-get install -y ffmpeg (Debian/Ubuntu builds include it).'));
  out.push(/\baac\b/.test(enc)
    ? result('ffmpeg aac', 'pass', 'AAC encoder available')
    : result('ffmpeg aac', 'fail', 'missing', 'Install an ffmpeg build with the native aac encoder.'));
  var proto = String(protocols || '');
  out.push(/\brtmp\b/.test(proto)
    ? result('ffmpeg rtmp', 'pass', 'rtmp output supported')
    : result('ffmpeg rtmp', 'fail', 'missing', 'ffmpeg was built without RTMP support.'));
  out.push(/\brtmps\b/.test(proto) || /\btls\b/.test(proto)
    ? result('ffmpeg rtmps', 'pass', 'rtmps (TLS) supported — needed for Facebook and Kick')
    : result('ffmpeg rtmps', 'warn', 'no TLS support', 'Facebook and Kick require rtmps://. Install an ffmpeg build with gnutls or openssl.'));
  return out;
}

function checkMediamtxVersion(version) {
  if (!version) return result('MediaMTX version', 'warn', 'unknown (API not reachable and binary not on PATH)', 'Needs v' + MIN_MEDIAMTX + '+ for authMethod: http. Check with: mediamtx --version');
  return versionAtLeast(version, MIN_MEDIAMTX)
    ? result('MediaMTX version', 'pass', String(version))
    : result('MediaMTX version', 'fail', String(version) + ' is older than v' + MIN_MEDIAMTX, 'Upgrade MediaMTX — older versions ignore authMethod: http and the ingest auth in deploy/mediamtx.yml.');
}

// codecs: ffprobe stream list like ['video:h264', 'audio:aac'].
function checkLoopbackProbe(codecs) {
  var list = Array.isArray(codecs) ? codecs : [];
  var v = list.some(function(c) { return /^video:h264/.test(c); });
  var a = list.some(function(c) { return /^audio:aac/.test(c); });
  if (v && a) return result('Loopback publish → read', 'pass', 'H.264 + AAC round-tripped through MediaMTX');
  if (!list.length) return result('Loopback publish → read', 'fail', 'nothing could be read back', 'MediaMTX refused or dropped the publish. Check its log; if it says "authentication failed", MediaMTX is missing the ?secret= on MTX_AUTHHTTPADDRESS or the backend on port 3001 is down.');
  return result('Loopback publish → read', 'fail', 'read back ' + list.join(', '), 'Expected video:h264 + audio:aac.');
}

function checkNode(version) {
  return versionAtLeast(version, MIN_NODE)
    ? result('Node.js', 'pass', String(version))
    : result('Node.js', 'fail', String(version || 'unknown') + ' (needs ' + MIN_NODE + '+)',
      'Install Node 22: curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs, then cd server && npm rebuild and pm2 restart seewhy-server --update-env.');
}

function redactUrl(url) {
  return String(url || '').replace(/\/[^/]*$/, '/<key>');
}

function summarize(results) {
  var s = { pass: 0, warn: 0, fail: 0 };
  results.forEach(function(r) { s[r.status] = (s[r.status] || 0) + 1; });
  s.ok = s.fail === 0;
  return s;
}

module.exports = {
  MIN_MEDIAMTX: MIN_MEDIAMTX,
  MIN_NODE: MIN_NODE,
  checkNode: checkNode,
  parseVersion: parseVersion,
  versionAtLeast: versionAtLeast,
  checkEnv: checkEnv,
  checkFfmpeg: checkFfmpeg,
  checkMediamtxVersion: checkMediamtxVersion,
  checkLoopbackProbe: checkLoopbackProbe,
  redactUrl: redactUrl,
  summarize: summarize,
  result: result
};
