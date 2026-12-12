'use strict';
// Saved destinations settings: keys are masked (last 4 at most), rotation
// validates and re-encrypts, the raw key never comes back.
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');
var express = require('express');

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'k'.repeat(32);
var ROOT = path.join(__dirname, '..');
function stub(rel, exportsObj) {
  var file = require.resolve(path.join(ROOT, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: exportsObj };
}
var dk = require('../lib/destinationKeys');

// A tiny in-memory stream_destinations.
var rows = [];
var lastSql = '';
stub('db', {
  query: async function(sql, p) {
    lastSql = sql;
    if (/^SELECT id, platform/.test(sql)) return { rows: rows.filter(function(r) { return r.user_id === p[0]; }) };
    if (/^INSERT INTO stream_destinations/.test(sql)) {
      var r = { id: '00000000-0000-4000-8000-00000000000' + (rows.length + 1), platform: p[0], label: p[1], rtmp_url: p[2], stream_key_encrypted: p[3], status: p[4], is_enabled: p[5], user_id: p[6], created_at: 'now' };
      rows.push(r); return { rows: [r], rowCount: 1 };
    }
    if (/^UPDATE stream_destinations SET/.test(sql)) {
      var id = p[p.length - 2], uid = p[p.length - 1];
      var row = rows.find(function(x) { return x.id === id && x.user_id === uid; });
      if (!row) return { rows: [], rowCount: 0 };
      var cols = sql.slice(sql.indexOf('SET ') + 4, sql.indexOf(' WHERE')).split(', ').map(function(c) { return c.split('=')[0]; });
      cols.forEach(function(c, i) { row[c] = p[i]; });
      return { rows: [row], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }
});
stub('lib/logger', { info: function() {}, warn: function() {}, error: function() {}, debug: function() {} });
var auth = function(req, res, next) { req.user = { id: req.get('x-user') || 'u1', role: 'creator' }; next(); };
auth.requireRole = function() { return function(req, res) { res.status(403).end(); }; };
stub('middleware/auth', auth);

var router = require('../rtmpFanoutRoutes');
var base, server;
test.before(async function() {
  var app = express(); app.use(express.json()); app.use('/api/rtmp', router);
  await new Promise(function(r) { server = app.listen(0, '127.0.0.1', r); });
  base = 'http://127.0.0.1:' + server.address().port + '/api/rtmp';
});
test.after(function() { server.close(); });
function call(method, p, body, user) {
  var h = { 'x-user': user || 'u1' };
  if (body) h['Content-Type'] = 'application/json';
  return fetch(base + p, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
    .then(function(r) { return r.text().then(function(t) { return { status: r.status, text: t, json: t ? JSON.parse(t) : {}, cache: r.headers.get('cache-control') }; }); });
}

var KEY = 'live_abcd-1234-wxyz-9876';
var KEY2 = 'rotated-key-0000-QRST';

test('add with a key: stored encrypted, shown as the last 4 only', async function() {
  var r = await call('POST', '/destinations', { platform: 'youtube', label: 'YouTube', server_url: 'rtmp://a.rtmp.youtube.com/live2', stream_key: '  ' + KEY + ' ' });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual([r.json.destination.has_key, r.json.destination.key_hint, r.json.destination.key_ok], [true, '••••9876', true]);
  assert.ok(!r.text.includes(KEY) && !r.text.includes('stream_key_encrypted'));
  assert.strictEqual(dk.decryptKey(rows[0].stream_key_encrypted), KEY, 'trimmed, then encrypted');
  var l = await call('GET', '/destinations');
  assert.strictEqual(l.cache, 'no-store');
  assert.strictEqual(l.json.destinations[0].key_hint, '••••9876');
  assert.ok(!l.text.includes(KEY) && !l.text.includes(rows[0].stream_key_encrypted));
});

test('bad keys and server URLs are refused', async function() {
  for (var bad of ['has space here', 'abc', 'x'.repeat(501), 'tab\tkey1']) {
    assert.strictEqual((await call('POST', '/destinations', { platform: 'twitch', server_url: 'rtmp://live.twitch.tv/app', stream_key: bad })).status, 400, bad);
    assert.strictEqual((await call('PATCH', '/destinations/' + rows[0].id, { stream_key: bad })).status, 400, bad);
  }
  assert.strictEqual((await call('PATCH', '/destinations/' + rows[0].id, { server_url: 'rtmp://192.168.1.5/live' })).status, 400);
  assert.strictEqual((await call('PATCH', '/destinations/' + rows[0].id, { server_url: 'http://x.com/live' })).status, 400);
  assert.strictEqual((await call('PATCH', '/destinations/' + rows[0].id, { label: '<script>' })).status, 400);
  assert.strictEqual(dk.decryptKey(rows[0].stream_key_encrypted), KEY, 'unchanged');
});

test('rotate: new key encrypted, old one gone, response masked', async function() {
  var before = rows[0].stream_key_encrypted;
  var r = await call('PATCH', '/destinations/' + rows[0].id, { stream_key: KEY2 });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.key_changed, true);
  assert.strictEqual(r.json.destination.key_hint, '••••QRST');
  assert.ok(!r.text.includes(KEY2) && !r.text.includes(KEY));
  assert.notStrictEqual(rows[0].stream_key_encrypted, before);
  assert.strictEqual(dk.decryptKey(rows[0].stream_key_encrypted), KEY2);
  assert.strictEqual((await call('PATCH', '/destinations/' + rows[0].id, { stream_key: KEY }, 'u2')).status, 404, 'not someone else’s');
  var rm = await call('PATCH', '/destinations/' + rows[0].id, { stream_key: '' });
  assert.deepStrictEqual([rm.json.destination.has_key, rm.json.destination.key_hint], [false, null]);
});

test('keyHint: short keys show nothing; old-secret keys say re-enter', function() {
  assert.deepStrictEqual(dk.keyHint(''), { has_key: false, key_hint: null, key_ok: true });
  assert.deepStrictEqual(dk.keyHint(dk.encryptKey('short1')), { has_key: true, key_hint: '••••', key_ok: true });
  assert.deepStrictEqual(dk.keyHint('aa:bb:cc'), { has_key: true, key_hint: null, key_ok: false });
  assert.strictEqual(dk.cleanStreamKey(' abcd '), 'abcd');
  assert.strictEqual(dk.cleanStreamKey('ab\ncd'), null);
});

test('page helpers mirror the server rules', async function() {
  var d = await import(url.pathToFileURL(path.join(ROOT, '..', 'src', 'lib', 'destinations.js')).href);
  assert.strictEqual(d.keyProblem(' ' + KEY + ' '), '');
  assert.match(d.keyProblem('has space'), /no spaces/);
  assert.match(d.keyProblem('abc'), /too short/);
  assert.match(d.keyProblem(''), /Paste/);
  assert.strictEqual(d.serverProblem('rtmps://live-api-s.facebook.com:443/rtmp/'), '');
  assert.match(d.serverProblem('https://x'), /rtmp:\/\//);
  assert.deepStrictEqual(d.keyStatus({ has_key: true, key_hint: '••••9876' }), { text: 'Key ••••9876', tone: 'ok' });
  assert.strictEqual(d.keyStatus({ has_key: true, key_ok: false }).tone, 'warn');
  assert.strictEqual(d.keyStatus({ has_key: false }).text, 'No stream key yet');
  assert.strictEqual(d.isReady({ is_enabled: true, has_key: true, rtmp_url: 'rtmp://x/app' }), true);
  assert.strictEqual(d.isReady({ is_enabled: true, has_key: true, key_ok: false, rtmp_url: 'rtmp://x/app' }), false);
  assert.strictEqual(d.isReady({ is_enabled: false, has_key: true, rtmp_url: 'rtmp://x/app' }), false);
  assert.strictEqual(d.platformOf('nope').id, 'custom');
});
