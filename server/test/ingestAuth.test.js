'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ia = require('../lib/ingestAuth');

var SID = '3f1c2a9e-5b7d-4e2a-9c1f-0a2b3c4d5e6f';
var KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
function lookup(id) { return Promise.resolve(id === SID ? KEY : null); }
function pub(extra) { return Object.assign({ action: 'publish', protocol: 'rtmp', ip: '203.0.113.9', path: 'live/' + SID, query: '' }, extra); }

test('publish needs live/<uuid> plus the matching ?key=', async function() {
  assert.strictEqual((await ia.decide(pub({ query: 'key=' + KEY }), lookup)).allow, true);
  assert.strictEqual((await ia.decide(pub({ path: 'live/' + SID.toUpperCase(), query: 'key=' + KEY }), lookup)).allow, true);
  assert.strictEqual((await ia.decide(pub({}), lookup)).reason, 'no-key');
  assert.strictEqual((await ia.decide(pub({ query: 'key=deadbeefdeadbeefdeadbeefdeadbeef' }), lookup)).reason, 'bad-key');
  assert.strictEqual((await ia.decide(pub({ query: 'key=' + KEY + 'x' }), lookup)).allow, false);
  assert.strictEqual((await ia.decide(pub({ path: 'live/9d8c7b6a-5b7d-4e2a-9c1f-0a2b3c4d5e6f', query: 'key=' + KEY }), lookup)).reason, 'unknown-stream');
  // Legacy secret-as-path and the old hardcoded always-allowed key are refused.
  assert.strictEqual((await ia.decide(pub({ path: 'live/' + KEY }), lookup)).reason, 'bad-path');
  assert.strictEqual((await ia.decide(pub({ path: 'live/sw_6991033b_n8gf2vyf' }), lookup)).reason, 'bad-path');
  assert.strictEqual((await ia.decide(pub({ path: 'other/' + SID, query: 'key=' + KEY }), lookup)).reason, 'bad-path');
  // Password field works for encoders that send credentials instead of ?key=.
  assert.strictEqual((await ia.decide(pub({ password: KEY }), lookup)).allow, true);
  // Legacy hook body shape {name, query} still parses.
  assert.strictEqual((await ia.decide({ name: 'live/' + SID, query: 'key=' + KEY, ip: '198.51.100.1' }, lookup)).allow, true);
});

test('loopback publish (SFU bridge) allowed; reads open; api local only', async function() {
  assert.strictEqual((await ia.decide(pub({ ip: '127.0.0.1', query: 'src=sfu' }), lookup)).reason, 'local-publish');
  assert.strictEqual((await ia.decide(pub({ ip: '::ffff:127.0.0.1' }), lookup)).allow, true);
  assert.strictEqual((await ia.decide(pub({ ip: '::1', path: 'live/' + KEY }), lookup)).allow, false, 'loopback still needs a uuid path');
  assert.strictEqual((await ia.decide({ action: 'read', path: 'live/' + SID, ip: '203.0.113.9' }, lookup)).allow, true);
  assert.strictEqual((await ia.decide({ action: 'api', ip: '127.0.0.1' }, lookup)).allow, true);
  assert.strictEqual((await ia.decide({ action: 'api', ip: '203.0.113.9' }, lookup)).allow, false);
  assert.strictEqual((await ia.decide({ action: 'metrics', ip: '10.0.0.5' }, lookup)).allow, false);
  assert.strictEqual((await ia.decide({ action: 'bogus', ip: '127.0.0.1' }, lookup)).allow, false);
  assert.strictEqual(ia.isLoopback('127.0.0.1x'), false);
  assert.strictEqual(ia.isLoopback('1127.0.0.1'), false);
});

test('callback secret via header or ?secret=, mandatory in production', function() {
  var S = 'abcdefabcdefabcdefabcdef';
  assert.strictEqual(ia.callbackSecretOk({ headers: { 'x-rtmp-secret': S }, query: {} }, S, true), true);
  assert.strictEqual(ia.callbackSecretOk({ headers: {}, query: { secret: S } }, S, true), true);
  assert.strictEqual(ia.callbackSecretOk({ headers: {}, query: { secret: S + 'x' } }, S, true), false);
  assert.strictEqual(ia.callbackSecretOk({ headers: {}, query: {} }, S, false), false);
  assert.strictEqual(ia.callbackSecretOk({ headers: {}, query: {} }, '', true), false);
  assert.strictEqual(ia.callbackSecretOk({ headers: {}, query: {} }, '', false), true);
});

test('SFU marker survives MediaMTX url-encoding; ingest info format', function() {
  assert.strictEqual(ia.isSfuQuery('src=sfu'), true);
  assert.strictEqual(ia.isSfuQuery('src%3Dsfu'), true);
  assert.strictEqual(ia.isSfuQuery('key%3Dabc%26src%3Dsfu'), true);
  assert.strictEqual(ia.isSfuQuery('key%3Dabc'), false);
  assert.strictEqual(ia.isSfuQuery(''), false);
  var info = ia.ingestInfo(SID, KEY, 'seewhylive.online', '1935');
  assert.strictEqual(info.obs_server, 'rtmp://seewhylive.online/live');
  assert.strictEqual(info.obs_stream_key, SID + '?key=' + KEY);
  assert.strictEqual(info.ingest_url, 'rtmp://seewhylive.online/live/' + SID + '?key=' + KEY);
  assert.strictEqual(ia.ingestInfo(SID, KEY, 'h', 1936).obs_server, 'rtmp://h:1936/live');
});

test('mediamtx.yml uses HTTP auth and no always-allowed key; bridge tags src=sfu', function() {
  var yml = fs.readFileSync(path.join(__dirname, '../../deploy/mediamtx.yml'), 'utf8');
  assert.match(yml, /^authMethod: http$/m);
  assert.match(yml, /^authHTTPAddress: http:\/\/127\.0\.0\.1:3001\/api\/rtmp\/authorize$/m);
  assert.doesNotMatch(yml, /sw_6991033b/);
  assert.doesNotMatch(yml, /publishUser|publishPass/);
  assert.strictEqual((yml.match(/X-Rtmp-Secret: \$RTMP_CALLBACK_SECRET/g) || []).length, 2);
  var bridge = fs.readFileSync(path.join(__dirname, '../mediasoup-rtmp-bridge.js'), 'utf8');
  assert.match(bridge, /'\?src=sfu'/);
  var routes = fs.readFileSync(path.join(__dirname, '../routes.js'), 'utf8');
  assert.match(routes, /ingestAuth\.decide\(req\.body/);
});
