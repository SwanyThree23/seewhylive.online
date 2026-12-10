'use strict';

// Key-bearing API responses are never cached; other routes are untouched.

var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var NO_STORE_RE = require('../lib/noStore').NO_STORE_RE;

test('noStore: every route that returns a key is matched', function() {
  [
    '/api/ingest-credentials',
    '/api/ingest-credentials/rotate',
    '/api/keys/save', '/api/keys/delete', '/api/keys/meta/u1',
    '/api/rtmp/destinations', '/api/rtmp/destinations/11111111-1111-4111-8111-111111111111', '/api/rtmp/add-destination',
    '/api/streams/11111111-1111-4111-8111-111111111111/ingest',
    '/api/streams/11111111-1111-4111-8111-111111111111/rotate-key'
  ].forEach(function(p) { assert.ok(NO_STORE_RE.test(p), p); });
});

test('noStore: other routes keep their own caching', function() {
  [
    '/api/streams/abc', '/api/streams/abc/participants', '/api/growth/top',
    '/api/vod/abc/index.m3u8', '/api/ingest-credentialsx', '/api/keysmith'
  ].forEach(function(p) { assert.ok(!NO_STORE_RE.test(p), p); });
});

test('noStore: index.js applies it before the routes', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var mw = src.indexOf("if (NO_STORE_RE.test(req.path)) res.set('Cache-Control', 'no-store');");
  assert.ok(mw > 0);
  assert.ok(mw < src.indexOf("app.get('/api/ingest-credentials'"), 'before the key routes');
  assert.ok(mw < src.indexOf("apiRoutes = require('./routes')"), 'before routes.js');
});
