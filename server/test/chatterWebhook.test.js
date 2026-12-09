'use strict';
// node --test server/test  (no database: ../db is replaced with a stub)
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var crypto = require('crypto');
var express = require('express');
var jwt = require('jsonwebtoken');

var inserted = [];
var dbPath = require.resolve('../db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: { pool: { query: async function(sql, params) {
    if (/^INSERT/.test(sql)) { inserted.push(params); return { rows: [{ id: 'evt-' + inserted.length }] }; }
    return { rows: [{ id: 'e1', room_id: params[0] }] };
  } } },
};

process.env.JWT_SECRET = 'test-jwt-secret';
var SECRET = 'whsec_chatter_test';
var router = require('../routes/chatterWebhook');
router.setRoomHostLookup(function(roomId) { return roomId === 'room-1' ? 'host-1' : null; });

var app = express();
app.use(express.json({ verify: function(req, res, buf) { req.rawBody = buf; } }));
app.use('/api/integrations/chatter', router);

var server, base;
test.before(function() {
  return new Promise(function(resolve) {
    server = app.listen(0, function() { base = 'http://127.0.0.1:' + server.address().port; resolve(); });
  });
});
test.after(function() { return new Promise(function(r) { server.close(r); }); });
test.beforeEach(function() { inserted.length = 0; process.env.CHATTER_WEBHOOK_SECRET = SECRET; });

var TIP = JSON.stringify({ event: 'rocketchat.sent', room_id: 'room-1', sender: { username: 'x' }, tip_amount: 500, message: 'fake tip' });
function sign(body, secret) { return crypto.createHmac('sha256', secret).update(body).digest('hex'); }
function post(body, headers) {
  return fetch(base + '/api/integrations/chatter', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: body });
}
function token(sub, role) { return jwt.sign({ sub: sub, role: role || 'viewer' }, process.env.JWT_SECRET, { algorithm: 'HS256' }); }

test('BYPASS: unsigned request is rejected and nothing is stored', async function() {
  var res = await post(TIP);
  assert.strictEqual(res.status, 401);
  assert.strictEqual(inserted.length, 0);
});

test('BYPASS: wrong secret is rejected', async function() {
  var res = await post(TIP, { 'x-chatter-signature': sign(TIP, 'guess') });
  assert.strictEqual(res.status, 401);
  assert.strictEqual(inserted.length, 0);
});

test('BYPASS: body changed after signing is rejected', async function() {
  var sig = sign(TIP, SECRET);
  var res = await post(TIP.replace('500', '50000'), { 'x-chatter-signature': sig });
  assert.strictEqual(res.status, 401);
});

test('BYPASS: no secret configured fails closed', async function() {
  delete process.env.CHATTER_WEBHOOK_SECRET;
  var res = await post(TIP, { 'x-chatter-signature': sign(TIP, '') });
  assert.strictEqual(res.status, 503);
  assert.strictEqual(inserted.length, 0);
});

test('correctly signed raw body is accepted (with or without sha256= prefix)', async function() {
  var res = await post(TIP, { 'x-chatter-signature': sign(TIP, SECRET) });
  assert.strictEqual(res.status, 200);
  // whitespace that JSON.stringify would drop must still verify: raw bytes are signed
  var spaced = '{ "event": "message.created", "room_id": "room-1", "message": "hi" }';
  res = await post(spaced, { 'x-chatter-signature': 'sha256=' + sign(spaced, SECRET) });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(inserted.length, 2);
});

test('BYPASS: events of a room cannot be read without signing in', async function() {
  var res = await fetch(base + '/api/integrations/chatter/events?room_id=room-1');
  assert.strictEqual(res.status, 401);
});

test('BYPASS: another user cannot read a room\'s events', async function() {
  var res = await fetch(base + '/api/integrations/chatter/events?room_id=room-1', { headers: { Authorization: 'Bearer ' + token('someone-else') } });
  assert.strictEqual(res.status, 403);
});

test('room host and admin can read events', async function() {
  var res = await fetch(base + '/api/integrations/chatter/events?room_id=room-1', { headers: { Authorization: 'Bearer ' + token('host-1') } });
  assert.strictEqual(res.status, 200);
  res = await fetch(base + '/api/integrations/chatter/events?room_id=room-1', { headers: { Authorization: 'Bearer ' + token('admin-1', 'admin') } });
  assert.strictEqual(res.status, 200);
});
