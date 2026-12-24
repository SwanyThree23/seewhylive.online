'use strict';
// OBS must still go live with a creator's personal key when Postgres is down:
// a failed stream lookup counts as "no room key", never as a refusal of
// every key. Wrong keys stay refused.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var ingestAuth = require('../lib/ingestAuth');

var ROOM = 'ad9b01f1-3f26-4e29-b6c7-c2d7784dcff9';
var KEY = 'b'.repeat(40);
function body(key) { return { action: 'publish', path: 'live/' + ROOM, query: key ? 'key=' + key : '', ip: '203.0.113.9', protocol: 'rtmp' }; }
var opts = { personalKeyOwner: function(id, key) { return id === ROOM && key === KEY ? 'creator-1' : null; } };

test('the authorize route treats a failed lookup as no room key', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8');
  var at = src.indexOf("router.post('/rtmp/authorize'");
  var route = src.slice(at, src.indexOf('});', src.indexOf('return res.status(200)', at)));
  assert.match(route, /catch \(e\) \{[\s\S]*?return null;/, 'lookup errors return null');
});

test('with no room key, the personal key is accepted', async function() {
  var v = await ingestAuth.decide(body(KEY), async function() { return null; }, opts);
  assert.strictEqual(v.allow, true);
  assert.strictEqual(v.reason, 'personal-key');
  assert.strictEqual(v.ownerId, 'creator-1');
});

test('with no room key, a wrong key is refused', async function() {
  var v = await ingestAuth.decide(body('0'.repeat(40)), async function() { return null; }, opts);
  assert.strictEqual(v.allow, false);
});

test('with no room key, no key is refused', async function() {
  var v = await ingestAuth.decide(body(''), async function() { return null; }, opts);
  assert.strictEqual(v.allow, false);
});
