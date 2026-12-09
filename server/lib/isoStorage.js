'use strict';
// Supabase Storage for per-guest recording chunks: a private bucket, upload
// by stream, short-lived signed download URLs. create() returns null when
// storage isn't configured (or ISO_STORAGE=local): chunks then stay on disk.
var fs = require('fs');

function create(opts) {
  if (opts.mode === 'local') return null;
  var host = '';
  try { host = opts.url ? new URL(opts.url).hostname : ''; } catch (e) { host = ''; }
  if (!host || !opts.key) return null;
  var https = opts.https || require('https');
  var bucket = opts.bucket || 'recordings';
  var key = opts.key;

  function request(method, urlPath, body, headers) {
    return new Promise(function(resolve, reject) {
      var h = Object.assign({ apikey: key, Authorization: 'Bearer ' + key }, headers || {});
      var req = https.request({ hostname: host, port: 443, path: urlPath, method: method, headers: h }, function(res) {
        var chunks = [];
        res.on('data', function(c) { chunks.push(c); });
        res.on('end', function() { resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }); });
      });
      req.on('error', reject);
      if (body && typeof body.pipe === 'function') body.pipe(req); else req.end(body || undefined);
    });
  }
  function enc(p) { return p.split('/').map(encodeURIComponent).join('/'); }

  var bucketReady = null;
  // Create the private bucket once (an existing bucket answers 400/409: fine).
  function ensureBucket() {
    if (!bucketReady) {
      bucketReady = request('POST', '/storage/v1/bucket', JSON.stringify({ id: bucket, name: bucket, public: false }), { 'Content-Type': 'application/json' })
        .then(function(r) { if (r.status >= 500) throw new Error('bucket HTTP ' + r.status); return true; })
        .catch(function(e) { bucketReady = null; throw e; });
    }
    return bucketReady;
  }

  function upload(localPath, objectKey) {
    var size = fs.statSync(localPath).size;
    return ensureBucket().then(function() {
      return request('POST', '/storage/v1/object/' + bucket + '/' + enc(objectKey), fs.createReadStream(localPath),
        { 'Content-Type': 'video/x-matroska', 'Content-Length': size, 'x-upsert': 'true' });
    }).then(function(r) {
      if (r.status >= 300) throw new Error('storage HTTP ' + r.status);
      if (!opts.keepLocal) { try { fs.unlinkSync(localPath); } catch (e) {} }
      return { storage: 'supabase' };
    });
  }

  // Signed URL (absolute) that downloads as `filename`.
  function signedUrl(objectKey, filename, seconds) {
    return request('POST', '/storage/v1/object/sign/' + bucket + '/' + enc(objectKey), JSON.stringify({ expiresIn: seconds || 600 }), { 'Content-Type': 'application/json' })
      .then(function(r) {
        var j = {};
        try { j = JSON.parse(r.body); } catch (e) {}
        var signed = j.signedURL || j.signedUrl;
        if (r.status >= 300 || !signed) throw new Error('sign HTTP ' + r.status);
        return 'https://' + host + '/storage/v1' + signed + (signed.indexOf('?') >= 0 ? '&' : '?') + 'download=' + encodeURIComponent(filename);
      });
  }

  return { upload: upload, signedUrl: signedUrl, bucket: bucket, host: host };
}

module.exports = { create: create };
