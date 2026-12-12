'use strict';
// Studio key tools: "Test my key" (lib/keyCheck.js + POST
// /api/ingest-credentials/test), the studio ↔ RTMP-tab cross-link, the stage
// copy toast and the phone sticky Go-live bar.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var net = require('net');
var path = require('path');
var url = require('url');
var keyCheck = require('../lib/keyCheck');

var ROOT = path.join(__dirname, '..', '..');
function esm(rel) { return import(url.pathToFileURL(path.join(ROOT, rel)).href); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

var ME = 'user-1';
var CH = '11111111-2222-4333-8444-555555555555';
var OTHER = '99999999-2222-4333-8444-555555555555';
var KEY = 'a'.repeat(40);
var creds = { stream_key: KEY, channel_id: CH };
function hostOf(id) { return id === CH ? ME : id === OTHER ? 'user-2' : null; }

test('parses what creators paste: room?key=, full rtmp URL, bare key', function() {
  assert.deepStrictEqual(keyCheck.parseKeyInput(CH + '?key=' + KEY), { channel: CH, key: KEY });
  assert.deepStrictEqual(keyCheck.parseKeyInput('rtmp://ingest.seewhylive.online/live/' + CH + '?key=' + KEY), { channel: CH, key: KEY });
  assert.deepStrictEqual(keyCheck.parseKeyInput('  ' + KEY + ' '), { channel: null, key: KEY });
  assert.deepStrictEqual(keyCheck.parseKeyInput(''), { channel: null, key: '' });
});

test('personal key: accepted only as the current key on a room you host', function() {
  assert.deepStrictEqual(keyCheck.checkKey(CH + '?key=' + KEY, ME, creds, hostOf), { key_ok: true, reason: 'ok' });
  assert.strictEqual(keyCheck.checkKey(KEY, ME, creds, hostOf).key_ok, true); // bare key → own channel
  assert.strictEqual(keyCheck.checkKey(CH + '?key=' + 'b'.repeat(40), ME, creds, hostOf).reason, 'old-key');
  assert.strictEqual(keyCheck.checkKey(OTHER + '?key=' + KEY, ME, creds, hostOf).reason, 'not-yours');
  assert.strictEqual(keyCheck.checkKey('22222222-2222-4333-8444-555555555555?key=' + KEY, ME, creds, hostOf).reason, 'unknown-channel');
  assert.strictEqual(keyCheck.checkKey('not a key!', ME, creds, hostOf).reason, 'bad-format');
  assert.strictEqual(keyCheck.checkKey('nope?key=' + KEY, ME, creds, hostOf).reason, 'bad-format');
  assert.strictEqual(keyCheck.checkKey('', ME, creds, hostOf).reason, 'empty');
  Object.keys(keyCheck.MESSAGES).forEach(function(k) { assert.ok(keyCheck.MESSAGES[k].length > 5); });
});

test("a room's own stream key is checked against its stream record", async function() {
  var ROOM = '33333333-2222-4333-8444-555555555555';
  var RKEY = 'c'.repeat(32);
  var rows = {};
  rows[ROOM] = { creator_id: ME, stream_key: RKEY };
  rows[OTHER] = { creator_id: 'user-2', stream_key: RKEY };
  var deps = { creds: creds, hostOf: hostOf, streamRow: async function(id) { return rows[id] || null; } };
  assert.deepStrictEqual(await keyCheck.verifyKey(ROOM + '?key=' + RKEY, ME, deps), { key_ok: true, reason: 'ok', kind: 'room' });
  assert.strictEqual((await keyCheck.verifyKey(ROOM + '?key=' + 'd'.repeat(32), ME, deps)).reason, 'old-key');
  assert.strictEqual((await keyCheck.verifyKey(OTHER + '?key=' + RKEY, ME, deps)).reason, 'not-yours');
  assert.strictEqual((await keyCheck.verifyKey(CH + '?key=' + KEY, ME, deps)).kind, 'personal');
  // A failing database lookup reads as "not that key", never a crash.
  var broken = { creds: creds, hostOf: hostOf, streamRow: async function() { throw new Error('db down'); } };
  assert.strictEqual((await keyCheck.verifyKey(ROOM + '?key=' + RKEY, ME, broken)).key_ok, false);
});

test('probe: open port answers, closed port does not', async function() {
  var srv = net.createServer(function(s) { s.end(); });
  await new Promise(function(r) { srv.listen(0, '127.0.0.1', r); });
  var port = srv.address().port;
  var up = await keyCheck.probeTcp('127.0.0.1', port, 1000);
  assert.strictEqual(up.reachable, true);
  assert.ok(typeof up.ms === 'number');
  await new Promise(function(r) { srv.close(r); });
  var down = await keyCheck.probeTcp('127.0.0.1', port, 1000);
  assert.deepStrictEqual(down, { reachable: false, ms: null });
});

test('one test per user every few seconds', function() {
  var allow = keyCheck.createLimiter(3000);
  assert.strictEqual(allow('u', 1000), true);
  assert.strictEqual(allow('u', 2000), false);
  assert.strictEqual(allow('v', 2000), true);
  assert.strictEqual(allow('u', 4001), true);
});

test('endpoint: auth, rate limit, no-store, and never echoes the key', function() {
  var src = read('server/routes.js');
  var a = src.indexOf("router.post('/ingest-credentials/test'");
  assert.ok(a > 0);
  var block = src.slice(a, src.indexOf('\n});', a));
  assert.match(block, /requireAuth/);
  assert.match(block, /keyTestAllowed\(/);
  assert.match(block, /no-store/);
  var reply = block.slice(block.indexOf('return res.json({'));
  assert.doesNotMatch(reply, /stream_key|obs_stream_key|input/);
  assert.doesNotMatch(block, /logger\./);
});

test('result view: green tick only when the key works AND the server answered', async function() {
  var studio = await esm('src/lib/keyTest.js');
  var room = await esm('frontend/src/keyTest.js');
  [studio, room].forEach(function(m) {
    assert.strictEqual(m.keyTestView(null, true).tone, 'testing');
    assert.strictEqual(m.keyTestView(null, false).tone, 'idle');
    assert.deepStrictEqual(m.keyTestView({ key_ok: true, server_up: true, server_ms: 12 }), { tone: 'ok', text: 'Key works · server answered in 12 ms' });
    assert.strictEqual(m.keyTestView({ key_ok: true, server_up: false }).tone, 'warn');
    assert.deepStrictEqual(m.keyTestView({ key_ok: false, message: 'nope' }), { tone: 'bad', text: 'nope' });
    assert.strictEqual(m.keyTestView({ error: 'Give it a few seconds', status: 429 }).text, 'Give it a few seconds');
    assert.match(m.keyTestView({ error: 'network', status: 0 }).text, /Couldn't reach/);
    assert.strictEqual(m.TONE_COLOR.ok, '#6DBF7E');
  });
});

test('client call: posts the key, no-store, failures become { error }', async function() {
  var m = await esm('src/lib/keyTest.js');
  var seen;
  var ok = await m.testIngestKey('https://api.x/api/', { Authorization: 'Bearer t' }, 'k', function(u, init) {
    seen = { u: u, init: init };
    return Promise.resolve({ ok: true, json: function() { return Promise.resolve({ key_ok: true }); } });
  });
  assert.strictEqual(seen.u, 'https://api.x/api/ingest-credentials/test');
  assert.strictEqual(seen.init.method, 'POST');
  assert.strictEqual(seen.init.cache, 'no-store');
  assert.strictEqual(seen.init.headers.Authorization, 'Bearer t');
  assert.deepStrictEqual(JSON.parse(seen.init.body), { stream_key: 'k' });
  assert.deepStrictEqual(ok, { key_ok: true });
  var limited = await m.testIngestKey('/api', {}, 'k', function() {
    return Promise.resolve({ ok: false, status: 429, json: function() { return Promise.resolve({ error: 'slow down' }); } });
  });
  assert.deepStrictEqual(limited, { error: 'slow down', status: 429 });
  var offline = await m.testIngestKey('/api', {}, 'k', function() { return Promise.reject(new Error('x')); });
  assert.deepStrictEqual(offline, { error: 'network', status: 0 });
});

test('cross-links: studio → RTMP tab, RTMP tab → studio', async function() {
  var studio = await esm('src/lib/keyTest.js');
  var room = await esm('frontend/src/keyTest.js');
  assert.strictEqual(studio.rtmpTabUrl('https://api.seewhylive.online/'), 'https://api.seewhylive.online/?tab=fanout');
  assert.strictEqual(room.studioUrl('api.seewhylive.online'), 'https://seewhylive.online/GoLiveStudio');
  assert.strictEqual(room.studioUrl('localhost'), 'http://localhost:5173/GoLiveStudio');
  // ?tab=fanout is a real tab id in the live-room app.
  assert.match(read('frontend/src/App.jsx'), /activeTab === 'fanout'/);
  // The RTMP tab only claims "same key" when the room uses the personal key.
  var tab = read('frontend/src/components/RTMPFanoutTab.jsx');
  assert.match(tab, /ingestInfo\.personal \? '🔗 Same key as your Go Live studio/);
  assert.match(tab, /data-testid="fanout-key-test"/);
});

test('sticky bar: one primary action per phase', async function() {
  var m = await esm('src/lib/goLiveBar.js');
  assert.strictEqual(m.PHONE_QUERY, '(max-width: 640px)');
  assert.deepStrictEqual(m.goLiveBarState({ phase: 'preflight', allChecked: true }), { label: 'Go live', sub: 'All checks done', action: 'go', tone: 'primary' });
  var mid = m.goLiveBarState({ phase: 'preflight', allChecked: false, done: 3, total: 7, wizardStep: 1 });
  assert.strictEqual(mid.action, 'step');
  assert.strictEqual(mid.label, 'Next step');
  assert.strictEqual(mid.sub, '3 of 7 checks done');
  assert.strictEqual(m.goLiveBarState({ phase: 'preflight', allChecked: false, wizardStep: 3 }).label, 'Finish checks');
  assert.strictEqual(m.goLiveBarState({ phase: 'countdown' }).action, null);
  assert.strictEqual(m.goLiveBarState({ phase: 'live' }).action, 'end');
  assert.strictEqual(m.goLiveBarState({ phase: 'ended' }), null);
});

test('studio wiring: stage toast, key tools in both key cards, phone bar', function() {
  var src = read('src/pages/GoLiveStudio.jsx');
  assert.match(src, /<StageToast \/>/);
  assert.strictEqual((src.match(/stageNote="Stream key copied/g) || []).length, 2);
  assert.strictEqual((src.match(/\{keyTools\}/g) || []).length, 2);
  assert.match(src, /if \(props\.stageNote\) notifyStage\(props\.stageNote\)/);
  assert.match(src, /isPhone && \(\s*<StickyGoLiveBar/);
  assert.match(src, /gridTemplateColumns: isPhone \? '1fr' : '1fr 320px'/);
  // A passing test ticks the "RTMP Connection Tested" check.
  assert.match(src, /r\.key_ok && r\.server_up\) dispatch\(\{ type: 'CHECK_ITEM', payload: 'rtmp' \}\)/);
  var tools = read('src/components/live/KeyTools.jsx');
  assert.match(tools, /pointerEvents: 'none'/);
  assert.match(tools, /aria-live="polite"/);
  assert.match(tools, /window\.confirm\('End your stream for everyone\?'\)/);
});
