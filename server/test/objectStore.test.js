'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var store = require('../lib/objectStore');
var replayShop = require('../lib/replayShop');

// Reference signatures from AWS's own botocore (S3SigV4QueryAuth / S3SigV4Auth),
// same keys, same clock (2026-12-25T08:30:00Z), so the hand-written signing is
// checked against the real thing.
var KEYS = { S3_BUCKET: 'my-bucket', S3_ACCESS_KEY_ID: 'AKIDEXAMPLE', S3_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
var D = new Date(Date.UTC(2026, 11, 25, 8, 30, 0));
var EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
var R2 = store.config(Object.assign({ S3_ENDPOINT: 'https://acct123.r2.cloudflarestorage.com', S3_REGION: 'auto' }, KEYS));
var AWS = store.config(Object.assign({ S3_REGION: 'eu-west-2' }, KEYS));

test('presigned GET matches botocore (path style and AWS virtual host)', function() {
  var sig = function(u) { return new URL(u).searchParams.get('X-Amz-Signature'); };
  assert.strictEqual(sig(store.presign(R2, 'seewhy/replays/Ab_C-12x1.mp4', { date: D, expiresSec: 600, filename: 'My show.mp4' })), 'e101a1cb0cd062531ea4a360d37a60fb7abe21fe1e88d2fe8f900fe8e4663ff5');
  assert.strictEqual(sig(store.presign(AWS, 'seewhy/replays/abc.mp4', { date: D, expiresSec: 600, filename: 'My show.mp4' })), 'ae3bdb2d66ba3dc7fbfc9ed7db4d877bdf8cebbb1b4aef9e796ba5275c8cd09f');
  var u = new URL(store.presign(R2, 'seewhy/replays/x.mp4', { date: D }));
  assert.strictEqual(u.host, 'acct123.r2.cloudflarestorage.com'); assert.strictEqual(u.pathname, '/my-bucket/seewhy/replays/x.mp4');
  assert.strictEqual(new URL(store.presign(AWS, 'a.mp4', { date: D })).host, 'my-bucket.s3.eu-west-2.amazonaws.com');
});

test('header-signed PUT matches botocore', function() {
  var h = { 'content-length': '12345', 'content-type': 'video/mp4', 'x-amz-content-sha256': EMPTY };
  assert.match(store.signHeaders(R2, 'PUT', 'seewhy/replays/Ab_C-12x1.mp4', h, D).authorization, /Signature=aed68d93707b249206c65f83d4fbe79476e8ac62c625cf7febfc4e170e278f26$/);
  assert.match(store.signHeaders(AWS, 'PUT', 'seewhy/replays/abc.mp4', h, D).authorization, /Signature=05db8ac106f4edc1f5e67885e2cbb4255549809012e389371aa3b646aa84439c$/);
  var real = store.signHeaders(AWS, 'PUT', 'a.mp4', { 'content-length': '1' }, D);
  assert.strictEqual(real['x-amz-content-sha256'], 'UNSIGNED-PAYLOAD', 'uploads stream without hashing the whole file first');
  assert.ok(JSON.stringify(real).indexOf(KEYS.S3_SECRET_ACCESS_KEY) === -1, 'the secret never appears in a request');
});

test('config: off without bucket + keys; rejects bad bucket/endpoint; keys stay plain', function() {
  assert.strictEqual(store.config({}), null);
  assert.strictEqual(store.config({ S3_BUCKET: 'b-1', S3_ACCESS_KEY_ID: 'a' }), null);
  assert.strictEqual(store.config(Object.assign({}, KEYS, { S3_BUCKET: 'Bad_Bucket!' })), null);
  assert.strictEqual(store.config(Object.assign({}, KEYS, { S3_ENDPOINT: 'https://x.com/path?q' })), null);
  assert.strictEqual(store.create({}).enabled, false);
  var s = store.create(KEYS);
  assert.strictEqual(s.keyFor('replays/abc.mp4'), 'seewhy/replays/abc.mp4');
  assert.throws(function() { s.keyFor('replays/../../etc'); });
  assert.throws(function() { s.keyFor('replays/a b.mp4'); });
  assert.strictEqual(new URL(store.presign(R2, 'k', { date: D, filename: 'a"; evil=.mp4' })).searchParams.get('response-content-disposition'), 'attachment; filename="a evil.mp4"');
});

function fakeStore() {
  var objects = new Map(), fail = { put: false };
  return {
    objects: objects, fail: fail, enabled: true,
    put: async function(name, file) { if (fail.put) throw new Error('storage upload failed (HTTP 503)'); var k = 'seewhy/' + name; objects.set(k, fs.readFileSync(file)); return k; },
    del: async function(k) { objects.delete(k); },
    url: function(k, o) { return 'https://bucket.example/' + k + '?sig=1&inline=' + (o && o.inline ? 1 : 0); },
  };
}

test('replayShop: upload frees the disk, failures stay on disk and the sweep retries, links point at the bucket, delete removes it', async function() {
  var Database = require('better-sqlite3');
  var db = new Database(':memory:');
  var dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-')); fs.mkdirSync(path.join(dataDir, 'replays'));
  var st = fakeStore();
  var shop = replayShop.create({ db: db, dataDir: dataDir, secret: 's', store: st, sweepMs: 0 });
  var mk = function(id) {
    fs.writeFileSync(path.join(dataDir, 'replays', id + '.mp4'), 'MP4-' + id); fs.writeFileSync(path.join(dataDir, 'replays', id + '-preview.mp4'), 'PV-' + id);
    db.prepare("INSERT INTO replay_recordings (id, room_id, host_id, title, status, file, preview_file, bytes, started_at, ended_at, active, price_cents) VALUES (?,?,?,?,'ready',?,?,1,1,2,1,499)").run(id, 'r', 'host1', 'Show', id + '.mp4', id + '-preview.mp4');
  };
  mk('AAAAAAAAAAAA');
  st.fail.put = true;
  assert.strictEqual(await shop.upload('AAAAAAAAAAAA'), false);
  assert.ok(fs.existsSync(path.join(dataDir, 'replays', 'AAAAAAAAAAAA.mp4')), 'kept on disk');
  var l = new URL('http://x' + shop.ownLink('host1', 'AAAAAAAAAAAA').url);
  assert.ok(shop.ownFile('AAAAAAAAAAAA', l.searchParams.get('e'), l.searchParams.get('t')).file, 'still served from disk meanwhile');
  st.fail.put = false; mk('BBBBBBBBBBBB');
  assert.strictEqual(await shop.sweep(), 2);
  assert.deepStrictEqual(fs.readdirSync(path.join(dataDir, 'replays')), [], 'disk freed');
  assert.strictEqual(st.objects.get('seewhy/replays/AAAAAAAAAAAA.mp4').toString(), 'MP4-AAAAAAAAAAAA');
  var d = shop.ownFile('AAAAAAAAAAAA', l.searchParams.get('e'), l.searchParams.get('t'));
  assert.ok(d.url && !d.file && /replays\/AAAAAAAAAAAA\.mp4/.test(d.url));
  assert.match(shop.preview('AAAAAAAAAAAA').url, /AAAAAAAAAAAA-preview\.mp4\?sig=1&inline=1/);
  assert.strictEqual(await shop.sweep(), 0, 'nothing left to move');
  shop.remove('host1', 'AAAAAAAAAAAA'); await new Promise(function(r) { setImmediate(r); });
  assert.ok(!st.objects.has('seewhy/replays/AAAAAAAAAAAA.mp4') && !st.objects.has('seewhy/replays/AAAAAAAAAAAA-preview.mp4'));
  assert.ok(st.objects.has('seewhy/replays/BBBBBBBBBBBB.mp4'), 'the other recording is untouched');
});

test('routes redirect to the bucket link instead of streaming from the server', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'replayShop.js'), 'utf8');
  assert.strictEqual((src.match(/res\.redirect\(302, (d|p)\.url\)/g) || []).length, 3);
});
