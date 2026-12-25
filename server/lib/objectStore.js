'use strict';
// S3-compatible object storage (AWS S3, Cloudflare R2, Backblaze B2, Wasabi,
// DigitalOcean Spaces, MinIO) for replays and recordings, so they don't fill
// the server's disk and downloads go straight from the bucket.
//
// Only what's needed: PUT a file (streamed), DELETE, HEAD, and presigned GET
// links. AWS Signature Version 4, no SDK. Off unless S3_BUCKET and keys are
// set. Keys are read from the environment and never logged or returned.
//
// Settings (server .env):
//   S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY   required
//   S3_ENDPOINT   https://… for non-AWS providers (R2: https://<acct>.r2.cloudflarestorage.com)
//   S3_REGION     default us-east-1 (R2: auto)
//   S3_PREFIX     key prefix, default "seewhy/"
//   S3_FORCE_PATH_STYLE=1   bucket in the path (default when S3_ENDPOINT is set)

var crypto = require('crypto');
var fs = require('fs');

var KEY_RE = /^[A-Za-z0-9_.\/-]{1,900}$/; // plain characters only: no encoding ambiguity

function hmac(key, s) { return crypto.createHmac('sha256', key).update(s, 'utf8').digest(); }
function sha256hex(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
// RFC 3986, as SigV4 wants: everything but unreserved characters.
function enc(s) { return encodeURIComponent(String(s)).replace(/[!'()*]/g, function(c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }); }
function encPath(key) { return String(key).split('/').map(enc).join('/'); }
function amzDate(d) { return d.toISOString().replace(/[:-]|\.\d{3}/g, ''); } // 20130524T000000Z

function config(env) {
  env = env || process.env;
  var bucket = String(env.S3_BUCKET || '').trim();
  var id = String(env.S3_ACCESS_KEY_ID || '').trim();
  var secret = String(env.S3_SECRET_ACCESS_KEY || '').trim();
  if (!bucket || !id || !secret) return null;
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  var region = String(env.S3_REGION || '').trim() || 'us-east-1';
  var endpoint = String(env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  if (endpoint && !/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(endpoint)) return null;
  var pathStyle = env.S3_FORCE_PATH_STYLE === '1' || (!!endpoint && env.S3_FORCE_PATH_STYLE !== '0');
  var base, host;
  if (!endpoint) endpoint = 'https://s3.' + region + '.amazonaws.com';
  var u = new URL(endpoint);
  if (pathStyle) { host = u.host; base = u.protocol + '//' + u.host + '/' + bucket; }
  else { host = bucket + '.' + u.host; base = u.protocol + '//' + host; }
  var prefix = String(env.S3_PREFIX == null ? 'seewhy/' : env.S3_PREFIX).replace(/^\/+/, '');
  return { bucket: bucket, id: id, secret: secret, region: region, host: host, base: base, prefix: prefix };
}

function signingKey(cfg, day) {
  return hmac(hmac(hmac(hmac('AWS4' + cfg.secret, day), cfg.region), 's3'), 'aws4_request');
}

// Signed request headers for method + key. headers: extra headers to sign (lowercase names).
function signHeaders(cfg, method, key, headers, date) {
  var d = date || new Date();
  var t = amzDate(d), day = t.slice(0, 8);
  var h = Object.assign({ host: cfg.host, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': t }, headers || {});
  var names = Object.keys(h).map(function(n) { return n.toLowerCase(); }).sort();
  var lower = {}; Object.keys(h).forEach(function(n) { lower[n.toLowerCase()] = String(h[n]).trim().replace(/\s+/g, ' '); });
  var canonPath = new URL(cfg.base + '/' + encPath(key)).pathname;
  var canonical = [method, canonPath, '', names.map(function(n) { return n + ':' + lower[n] + '\n'; }).join(''), names.join(';'), lower['x-amz-content-sha256']].join('\n');
  var scope = day + '/' + cfg.region + '/s3/aws4_request';
  var sts = ['AWS4-HMAC-SHA256', t, scope, sha256hex(canonical)].join('\n');
  var sig = crypto.createHmac('sha256', signingKey(cfg, day)).update(sts, 'utf8').digest('hex');
  var out = {}; names.forEach(function(n) { if (n !== 'host') out[n] = lower[n]; });
  out.authorization = 'AWS4-HMAC-SHA256 Credential=' + cfg.id + '/' + scope + ', SignedHeaders=' + names.join(';') + ', Signature=' + sig;
  return out;
}

// A link anyone can GET until it expires. opts: { expiresSec, filename, inline, contentType, date }
function presign(cfg, key, opts) {
  opts = opts || {};
  var d = opts.date || new Date();
  var t = amzDate(d), day = t.slice(0, 8);
  var scope = day + '/' + cfg.region + '/s3/aws4_request';
  var q = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': cfg.id + '/' + scope,
    'X-Amz-Date': t,
    'X-Amz-Expires': String(Math.max(1, Math.min(604800, opts.expiresSec || 600))),
    'X-Amz-SignedHeaders': 'host',
  };
  if (opts.filename) {
    var safe = String(opts.filename).replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 80) || 'download';
    q['response-content-disposition'] = (opts.inline ? 'inline' : 'attachment') + '; filename="' + safe + '"';
  }
  if (opts.contentType) q['response-content-type'] = opts.contentType;
  var qs = Object.keys(q).sort().map(function(k) { return enc(k) + '=' + enc(q[k]); }).join('&');
  var url = new URL(cfg.base + '/' + encPath(key));
  var canonical = ['GET', url.pathname, qs, 'host:' + cfg.host + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  var sts = ['AWS4-HMAC-SHA256', t, scope, sha256hex(canonical)].join('\n');
  var sig = crypto.createHmac('sha256', signingKey(cfg, day)).update(sts, 'utf8').digest('hex');
  return url.origin + url.pathname + '?' + qs + '&X-Amz-Signature=' + sig;
}

function create(env, deps) {
  var cfg = config(env);
  var f = (deps && deps.fetch) || globalThis.fetch;
  function keyFor(name) {
    var k = cfg.prefix + String(name);
    if (!KEY_RE.test(k) || k.indexOf('..') >= 0) throw new Error('bad key');
    return k;
  }
  function failure(op, r) { return new Error('storage ' + op + ' failed (HTTP ' + r.status + ')'); }
  return {
    enabled: !!cfg,
    keyFor: keyFor,
    // Stream a local file up. → key
    put: async function(name, file, contentType) {
      var key = keyFor(name);
      var size = fs.statSync(file).size;
      var h = signHeaders(cfg, 'PUT', key, { 'content-length': String(size), 'content-type': contentType || 'application/octet-stream' });
      var r = await f(cfg.base + '/' + encPath(key), { method: 'PUT', headers: h, body: fs.createReadStream(file), duplex: 'half' });
      if (!r.ok) { await r.text().catch(function() {}); throw failure('upload', r); }
      await r.text().catch(function() {});
      return key;
    },
    head: async function(key) {
      var r = await f(cfg.base + '/' + encPath(key), { method: 'HEAD', headers: signHeaders(cfg, 'HEAD', key) });
      if (r.status === 404) return null;
      if (!r.ok) throw failure('check', r);
      return { bytes: Number(r.headers.get('content-length')) || 0 };
    },
    del: async function(key) {
      var r = await f(cfg.base + '/' + encPath(key), { method: 'DELETE', headers: signHeaders(cfg, 'DELETE', key) });
      await r.text().catch(function() {});
      if (!r.ok && r.status !== 404) throw failure('delete', r);
    },
    url: function(key, opts) { return presign(cfg, key, opts); },
  };
}

module.exports = { create: create, config: config, presign: presign, signHeaders: signHeaders };
