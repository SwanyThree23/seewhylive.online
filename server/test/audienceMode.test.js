'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var am = require('../lib/audienceMode');

var base = { role: 'viewer', rtcViewers: 250, max: 250, hlsAgeMs: 2000, gated: false, cdn: '', roomId: 'room-1' };
function d(o) { return am.decide(Object.assign({}, base, o)); }

test('direct WebRTC until the room is past the limit', function() {
  assert.strictEqual(d({ rtcViewers: 249 }), null);
  assert.deepStrictEqual(d({}), { mode: 'hls', url: '/hls/live/room-1/index.m3u8', cdn: false, auth: false });
});

test('never for people on camera, co-hosts or hosts; never when off', function() {
  ['guest', 'cohost', 'host', 'owner', 'admin'].forEach(function(r) { assert.strictEqual(d({ role: r }), null, r); });
  assert.strictEqual(d({ max: 0 }), null);
});

test('only when the HLS feed is actually being written', function() {
  assert.strictEqual(d({ hlsAgeMs: -1 }), null, 'no playlist');
  assert.strictEqual(d({ hlsAgeMs: 15000 }), null, 'stale playlist');
  assert.ok(d({ hlsAgeMs: 14999 }));
});

test('CDN only for public rooms; gated rooms use the checked origin path', function() {
  assert.deepStrictEqual(d({ cdn: 'https://cdn.example.com' }), { mode: 'hls', url: 'https://cdn.example.com/hls/live/room-1/index.m3u8', cdn: true, auth: false });
  assert.deepStrictEqual(d({ cdn: 'https://cdn.example.com', gated: true }), { mode: 'hls', url: '/hls/live/room-1/index.m3u8', cdn: false, auth: true });
});

test('settings: limit default/off, CDN base must be a plain https URL', function() {
  assert.strictEqual(am.limit({}), 250);
  assert.strictEqual(am.limit({ AUDIENCE_RTC_MAX: '0' }), 0);
  assert.strictEqual(am.limit({ AUDIENCE_RTC_MAX: '40' }), 40);
  assert.strictEqual(am.limit({ AUDIENCE_RTC_MAX: 'abc' }), 250);
  assert.strictEqual(am.cdnBase({ HLS_CDN_BASE: 'https://cdn.example.com/' }), 'https://cdn.example.com');
  assert.strictEqual(am.cdnBase({ HLS_CDN_BASE: 'https://x.b-cdn.net/sw' }), 'https://x.b-cdn.net/sw');
  ['http://cdn.example.com', 'javascript:alert(1)', 'https://cdn.example.com/a?b=c', 'https://cdn"x', ''].forEach(function(v) { assert.strictEqual(am.cdnBase({ HLS_CDN_BASE: v }), '', v); });
  assert.strictEqual(am.playlistPath('a b'), '/hls/live/a%20b/index.m3u8');
});

test('wiring: HLS viewers get no media-server transport; authorize marks public rooms cacheable; nginx caches only those', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /if \(socket\.data\.watchHls\) \{ if \(ack\) ack\(\{ error: 'watching_hls' \}\); return; \}/);
  assert.match(src, /if \(!_isRoomGated\(roomId\)\) \{ res\.set\('X-Hls-Cache', 'public'\); return res\.status\(204\)\.end\(\); \}/);
  assert.match(src, /if \(_watch\) viewerAck\.watch = _watch;/);
  var ngx = fs.readFileSync(path.join(__dirname, '..', '..', 'nginx', 'nginx.conf'), 'utf8');
  assert.match(ngx, /auth_request_set \$hls_public \$upstream_http_x_hls_cache;/);
  assert.match(ngx, /default\s+"private, no-store";/);
  assert.ok(ngx.indexOf('add_header Cache-Control no-cache always;') === -1);
});
