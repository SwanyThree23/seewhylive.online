'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var at = require('../lib/audienceToken');
var ia = require('../lib/ingestAuth');

var ROOM = '6990f5f2-4823-453e-a1fc-dc9d00000001';
var OTHER = '6990f5f2-4823-453e-a1fc-dc9d00000002';

test('audience token: sign/verify round trip, bound to the room', function() {
  var t = at.create('s3cret');
  var out = t.sign(ROOM, { ttlSeconds: 3600 });
  assert.ok(at.looksLikeToken(out.token));
  var p = t.verify(out.token, ROOM);
  assert.strictEqual(p.r, ROOM);
  assert.strictEqual(p.exp - p.iat, 3600);
  assert.strictEqual(t.verify(out.token, OTHER), null);
});

test('audience token: tampering, other secrets and garbage fail', function() {
  var t = at.create('s3cret');
  var tok = t.sign(ROOM).token;
  var parts = tok.split('.');
  var forged = Buffer.from(JSON.stringify({ r: OTHER, iat: 1, exp: 9999999999 })).toString('base64url');
  assert.strictEqual(t.verify(forged + '.' + parts[1], OTHER), null);
  assert.strictEqual(at.create('other').verify(tok, ROOM), null);
  ['', 'x', 'a.b.c', null, 42, tok + 'x', 'x'.repeat(700)].forEach(function(bad) {
    assert.strictEqual(t.verify(bad, ROOM), null);
  });
});

test('audience token: expiry, TTL clamp and revocation (notBefore)', function() {
  var t = at.create('s3cret');
  var now = Date.UTC(2026, 0, 1);
  var p = t.sign(ROOM, { ttlSeconds: 120, now: now }).payload;
  var tok = t.sign(ROOM, { ttlSeconds: 120, now: now }).token;
  assert.ok(t.verify(tok, ROOM, { now: now + 119000 }));
  assert.strictEqual(t.verify(tok, ROOM, { now: now + 120000 }), null);
  assert.strictEqual(t.sign(ROOM, { ttlSeconds: 1, now: now }).payload.exp - p.iat, 60);
  assert.strictEqual(t.sign(ROOM, { ttlSeconds: 999999999, now: now }).payload.exp - p.iat, at.MAX_TTL_S);
  var nb = Math.floor(now / 1000) + 1;
  assert.strictEqual(t.verify(tok, ROOM, { now: now + 5000, notBefore: nb }), null);
  var fresh = t.sign(ROOM, { now: nb * 1000 }).token;
  assert.ok(t.verify(fresh, ROOM, { now: nb * 1000 + 5000, notBefore: nb }));
});

test('audience token: origin binding', function() {
  var t = at.create('s3cret');
  var p = t.verify(t.sign(ROOM, { origin: 'https://Example.com/blog/post?x=1' }).token, ROOM);
  assert.strictEqual(p.o, 'https://example.com');
  assert.throws(function() { t.sign(ROOM, { origin: 'javascript:alert(1)' }); });
  assert.throws(function() { t.sign('bad room!', {}); });
  assert.throws(function() { at.create(''); });
});

test('looksLikeToken tells tokens from ingest keys and JWTs', function() {
  assert.strictEqual(at.looksLikeToken('a'.repeat(40)), false);           // ingest key
  assert.strictEqual(at.looksLikeToken('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.' + 'a'.repeat(43)), false); // JWT (3 parts)
});

test('ingestAuth: remote RTMP reads of gated rooms need a token; loopback is always allowed', async function() {
  var lookup = async function() { return null; };
  var gated = function(id) { return id === ROOM; };
  var opts = { isGated: gated, readTokenOk: function(id, t) { return id === ROOM && t === 'good'; } };
  var remote = '203.0.113.9';
  assert.strictEqual((await ia.decide({ action: 'read', path: 'live/' + OTHER, ip: remote }, lookup, opts)).allow, true);
  var d = await ia.decide({ action: 'read', path: 'live/' + ROOM, ip: remote }, lookup, opts);
  assert.deepStrictEqual([d.allow, d.reason], [false, 'gated-read']);
  assert.strictEqual((await ia.decide({ action: 'playback', path: 'live/' + ROOM, ip: remote, query: 't=bad' }, lookup, opts)).allow, false);
  assert.strictEqual((await ia.decide({ action: 'read', path: 'live/' + ROOM, ip: remote, query: 't=good' }, lookup, opts)).reason, 'read-token');
  assert.strictEqual((await ia.decide({ action: 'read', path: 'live/' + ROOM, ip: '127.0.0.1' }, lookup, opts)).allow, true);
  // Without the gate callback (old callers) reads stay open.
  assert.strictEqual((await ia.decide({ action: 'read', path: 'live/' + ROOM, ip: remote }, lookup)).allow, true);
});

test('player options parsing', async function() {
  var o = await import(path.join(__dirname, '..', '..', 'frontend', 'src', 'embed', 'options.js'));
  var a = o.parseOptions({ pathname: '/embed/' + ROOM, search: '?t=abc.DEF_-x&latency=low&muted=0' });
  assert.deepStrictEqual(a, { roomId: ROOM, token: 'abc.DEF_-x', autoplay: true, muted: false, controls: true, latency: 'low', preview: false, chat: 'closed' });
  assert.strictEqual(o.parseOptions({ pathname: '/embed/' + ROOM, search: '?chat=0' }).chat, 'off');
  assert.strictEqual(o.parseOptions({ pathname: '/embed/' + ROOM, search: '?chat=open' }).chat, 'open');
  assert.strictEqual(o.splitText(2, 14), '🎤 2 on stage · 👁 14 watching');
  assert.strictEqual(o.splitText(0, 3), '👁 3 watching');
  var b = o.parseOptions({ pathname: '/embed/..%2F..', search: '?t=<script>&autoplay=0&controls=0' });
  assert.strictEqual(b.roomId, '');
  assert.strictEqual(b.token, 'script');
  assert.strictEqual(b.autoplay, false);
  assert.strictEqual(b.controls, false);
  assert.strictEqual(b.latency, 'normal');
  assert.strictEqual(o.sameOriginOk(null, 'https://a.com'), true);
  assert.strictEqual(o.sameOriginOk('https://a.com', 'https://a.com'), true);
  assert.strictEqual(o.sameOriginOk('https://a.com', 'https://evil.com'), false);
});

test('nginx: /hls/ is gated, /embed/ is framable, MediaMTX HLS is loopback-only', function() {
  var conf = fs.readFileSync(path.join(__dirname, '..', '..', 'nginx', 'nginx.conf'), 'utf8');
  var hls = conf.slice(conf.indexOf('location /hls/'), conf.indexOf('}', conf.indexOf('types {')));
  assert.match(hls, /auth_request \/_hls_auth;/);
  var auth = conf.slice(conf.indexOf('location = /_hls_auth'));
  assert.match(auth, /proxy_no_cache\s+\$http_authorization/);
  var embed = conf.slice(conf.indexOf('location /embed/'), conf.indexOf('}', conf.indexOf('location /embed/')));
  assert.match(embed, /add_header/);                // stops server-level X-Frame-Options inheriting
  assert.doesNotMatch(embed, /X-Frame-Options/);
  var mtx = fs.readFileSync(path.join(__dirname, '..', '..', 'deploy', 'mediamtx.yml'), 'utf8');
  assert.match(mtx, /^hlsAddress: 127\.0\.0\.1:8888$/m);
  assert.doesNotMatch(mtx, /action: read/);
});
