'use strict';
var test = require('node:test');
var assert = require('node:assert');
var h = require('./helpers');
var router = require('../routes');

var api;
var CREATOR = '11111111-1111-4111-8111-111111111111';
var STREAM = '44444444-4444-4444-8444-444444444444';
var OTHER_STREAM = '55555555-5555-4555-8555-555555555555';

test.before(async function() { api = await h.startApi(router); });
test.after(function() { return new Promise(function(r) { api.server.close(r); }); });
test.beforeEach(function() {
  h.reset();
  router._resetBroadcastCooldown();
  // Only STREAM is a live stream owned by CREATOR; inserts report 3 rows.
  h.setRows(function(sql, params) {
    if (/FROM streams/.test(sql)) return (params[0] === STREAM && params[1] === CREATOR) ? [{ id: STREAM, title: 'My show' }] : [];
    if (/INSERT INTO notifications/.test(sql)) return [{}, {}, {}];
    return [];
  });
});

function inserts() { return h.queries.filter(function(q) { return /INSERT INTO notifications/.test(q.sql); }); }

test('creator going live notifies followers with a fixed type and the stream title', async function() {
  var res = await h.call(api.base, 'POST', '/notifications/broadcast', { user: CREATOR, body: { stream_id: STREAM, type: 'payout_paid', title: 'Click here to claim $500' } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).sent, 3);
  var ins = inserts();
  assert.strictEqual(ins.length, 1, 'one set-based insert, not one per follower');
  assert.match(ins[0].sql, /'creator_live'/);
  assert.strictEqual(ins[0].params[2], 'My show', 'text comes from the stream row, not the request');
});

test('BYPASS: no stream_id (the misuse from follow/clip/calendar pages) sends nothing', async function() {
  var res = await h.call(api.base, 'POST', '/notifications/broadcast', { user: CREATOR, body: { message: 'You have a new follower!' } });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(inserts().length, 0);
});

test("BYPASS: someone else's stream (or a stream that is not live) sends nothing", async function() {
  var res = await h.call(api.base, 'POST', '/notifications/broadcast', { user: CREATOR, body: { stream_id: OTHER_STREAM } });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(inserts().length, 0);
});

test('BYPASS: repeated broadcasts are rate limited', async function() {
  var first = await h.call(api.base, 'POST', '/notifications/broadcast', { user: CREATOR, body: { stream_id: STREAM } });
  var second = await h.call(api.base, 'POST', '/notifications/broadcast', { user: CREATOR, body: { stream_id: STREAM } });
  assert.strictEqual(first.status, 200);
  assert.strictEqual(second.status, 429);
  assert.strictEqual(inserts().length, 1);
});
