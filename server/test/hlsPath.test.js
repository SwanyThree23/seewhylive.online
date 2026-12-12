'use strict';
// /api/hls/authorize judges nginx's raw $request_uri while nginx serves the
// normalised path, so only canonical paths may name a room.
const test = require('node:test');
const assert = require('node:assert');
const { roomOf } = require('../lib/hlsPath');
const R = '6990f5f2-4823-453e-a1fc-dc9d0000eaa1';

test('canonical HLS paths name their room', () => {
  assert.strictEqual(roomOf('/hls/live/' + R + '/index.m3u8'), R);
  assert.strictEqual(roomOf('/hls/' + R + '/index.m3u8'), R);
  assert.strictEqual(roomOf('/hls/live/' + R + '/seg_12.mp4?t=abc.def'), R);
  assert.strictEqual(roomOf('/hls/' + R + '.m3u8'), R, 'flat layout');
});

test('paths nginx would rewrite to another folder are refused', () => {
  for (const p of [
    '/hls/live/../live/' + R + '/index.m3u8',
    '/hls/x/../' + R + '/index.m3u8',
    '/hls/live//' + R + '/index.m3u8',
    '/hls//live/' + R + '/index.m3u8',
    '/hls/live/./' + R + '/index.m3u8',
    '/hls/live/%2e%2e/live/' + R + '/index.m3u8',
    '/hls/%6Cive/' + R + '/index.m3u8',
    '/hls/live/' + R + '/..',
    '/hls/live\\..\\' + R,
    '',
    '/other/' + R,
  ]) assert.strictEqual(roomOf(p), null, p);
});

test('authorize uses it', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  const i = src.indexOf("app.get('/api/hls/authorize'");
  const body = src.slice(i, src.indexOf('\n});', i));
  assert.match(body, /require\('\.\/lib\/hlsPath'\)\.roomOf\(uri\)/);
});
