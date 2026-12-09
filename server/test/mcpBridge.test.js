'use strict';
var test = require('node:test');
var assert = require('node:assert');
var mcp = require('../lib/mcpBridge');

var TOKEN = 'test-token-0123456789';

function fakeDeps(over) {
  var state = { overlay: null, pinned: null };
  var d = {
    state: state,
    now: function() { return 1000000; },
    listRooms: function() { return [{ roomId: 'r1', hereNow: 3 }]; },
    roomExists: function(id) { return id === 'r1'; },
    roomStats: function(id) { return id === 'r1' ? { roomId: 'r1', viewers: 3, earningsCents: { creatorTotal: 900 } } : null; },
    recentChat: function(id, limit) {
      return [{ id: 'm1', username: 'ann', message: 'hi', ts: 5000 }, { id: 'm2', username: 'bo', message: 'yo', ts: 9000 }].slice(-limit);
    },
    externalEvents: function() { return Promise.resolve([{ id: 'chatter:x1', source: 'chatter', type: 'paid_tip', username: 'cy', message: 'tip!', ts: 7000, amount: 5 }]); },
    applyOverlay: function(id, patch) { state.overlay = mcp.mergeOverlay(state.overlay, patch); return state.overlay; },
    pinMessage: function(id, mid) { if (mid !== 'm1') return null; state.pinned = { id: mid }; return state.pinned; },
    unpinMessage: function() { state.pinned = null; }
  };
  return Object.assign(d, over || {});
}

function call(bridge, opts) {
  opts = opts || {};
  return new Promise(function(resolve) {
    var res = {
      statusCode: 200, headers: {}, body: undefined,
      set: function(k, v) { this.headers[k.toLowerCase()] = v; return this; },
      status: function(c) { this.statusCode = c; return this; },
      json: function(b) { this.body = b; resolve(this); return this; },
      end: function() { resolve(this); return this; }
    };
    var req = {
      method: opts.method || 'POST',
      headers: Object.assign({ authorization: 'Bearer ' + TOKEN }, opts.headers || {}),
      body: opts.body
    };
    bridge.handler(req, res);
  });
}

function rpc(method, params, id) { return { jsonrpc: '2.0', id: id === undefined ? 1 : id, method: method, params: params }; }

test('off by default: no token → 503', async function() {
  var b = mcp.createMcpBridge({ deps: fakeDeps() });
  var r = await call(b, { body: rpc('ping') });
  assert.strictEqual(r.statusCode, 503);
});

test('auth: missing / wrong bearer → 401, GET → 405, foreign Origin → 403', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps(), allowedOrigins: ['https://seewhylive.online'] });
  assert.strictEqual((await call(b, { body: rpc('ping'), headers: { authorization: '' } })).statusCode, 401);
  assert.strictEqual((await call(b, { body: rpc('ping'), headers: { authorization: 'Bearer nope' } })).statusCode, 401);
  assert.strictEqual((await call(b, { method: 'GET' })).statusCode, 405);
  assert.strictEqual((await call(b, { body: rpc('ping'), headers: { origin: 'https://evil.example' } })).statusCode, 403);
  assert.strictEqual((await call(b, { body: rpc('ping'), headers: { origin: 'https://seewhylive.online' } })).statusCode, 200);
});

test('initialize negotiates protocol version; notifications get 202', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps() });
  var r = await call(b, { body: rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }) });
  assert.strictEqual(r.body.result.protocolVersion, '2025-03-26');
  assert.strictEqual(r.body.result.serverInfo.name, 'seewhy-live');
  assert.ok(r.body.result.capabilities.tools);
  var r2 = await call(b, { body: rpc('initialize', { protocolVersion: '1999-01-01' }) });
  assert.strictEqual(r2.body.result.protocolVersion, mcp.SUPPORTED_VERSIONS[0]);
  var n = await call(b, { body: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  assert.strictEqual(n.statusCode, 202);
});

test('protocol errors: unknown method, unknown tool, batch, bad envelope', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps() });
  assert.strictEqual((await call(b, { body: rpc('nope/x') })).body.error.code, -32601);
  assert.strictEqual((await call(b, { body: rpc('tools/call', { name: 'drop_tables' }) })).body.error.code, -32602);
  assert.strictEqual((await call(b, { body: [rpc('ping')] })).statusCode, 400);
  assert.strictEqual((await call(b, { body: { id: 1, method: 'ping' } })).body.error.code, -32600);
});

test('tools/list exposes schemas; read-only mode hides write tools', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps() });
  var names = (await call(b, { body: rpc('tools/list') })).body.result.tools.map(function(t) { return t.name; });
  assert.deepStrictEqual(names.sort(), ['get_live_chat', 'get_room_stats', 'get_unified_chat', 'list_live_rooms', 'pin_chat_message', 'set_show_overlay', 'unpin_chat_message']);
  var ro = mcp.createMcpBridge({ token: TOKEN, readOnly: true, deps: fakeDeps() });
  var roNames = (await call(ro, { body: rpc('tools/list') })).body.result.tools.map(function(t) { return t.name; });
  assert.ok(roNames.indexOf('set_show_overlay') === -1 && roNames.indexOf('get_room_stats') !== -1);
  var w = await call(ro, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'r1' } }) });
  assert.strictEqual(w.body.error.code, -32602);
});

test('read tools return structured content; bad input is a tool error, not a crash', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps() });
  var s = await call(b, { body: rpc('tools/call', { name: 'get_room_stats', arguments: { roomId: 'r1' } }) });
  assert.strictEqual(s.body.result.isError, false);
  assert.strictEqual(s.body.result.structuredContent.earningsCents.creatorTotal, 900);
  assert.strictEqual(JSON.parse(s.body.result.content[0].text).roomId, 'r1');
  var bad = await call(b, { body: rpc('tools/call', { name: 'get_room_stats', arguments: { roomId: '../etc' } }) });
  assert.strictEqual(bad.body.result.isError, true);
  var missing = await call(b, { body: rpc('tools/call', { name: 'get_room_stats', arguments: { roomId: 'zz' } }) });
  assert.match(missing.body.result.content[0].text, /no such room/);
});

test('unified chat merges by time and survives the external source failing', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps() });
  var u = await call(b, { body: rpc('tools/call', { name: 'get_unified_chat', arguments: { roomId: 'r1' } }) });
  var ids = u.body.result.structuredContent.messages.map(function(m) { return m.id; });
  assert.deepStrictEqual(ids, ['m1', 'chatter:x1', 'm2']);
  var b2 = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps({ externalEvents: function() { return Promise.reject(new Error('pg down')); } }) });
  var u2 = await call(b2, { body: rpc('tools/call', { name: 'get_unified_chat', arguments: { roomId: 'r1' } }) });
  assert.strictEqual(u2.body.result.isError, false);
  assert.strictEqual(u2.body.result.structuredContent.count, 2);
  assert.ok(u2.body.result.structuredContent.warning);
});

test('set_show_overlay validates and merges without clobbering other fields', async function() {
  var deps = fakeDeps();
  var b = mcp.createMcpBridge({ token: TOKEN, deps: deps });
  await call(b, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'r1', scoreBug: { label: 'FINAL', team1: { name: 'EAST', score: 3 }, visible: true } } }) });
  await call(b, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'r1', scoreBug: { team1: { score: 4 } }, countdown: { seconds: 60, visible: true } } }) });
  var ov = deps.state.overlay;
  assert.strictEqual(ov.scoreBug.label, 'FINAL');
  assert.deepStrictEqual(ov.scoreBug.team1, { name: 'EAST', score: 4 });
  assert.strictEqual(ov.countdown.targetTs, 1000000 + 60000);
  var badColor = await call(b, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'r1', banner: { color: 'red' } } }) });
  assert.strictEqual(badColor.body.result.isError, true);
  var empty = await call(b, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'r1' } }) });
  assert.strictEqual(empty.body.result.isError, true);
  var ghost = await call(b, { body: rpc('tools/call', { name: 'set_show_overlay', arguments: { roomId: 'nope', banner: { visible: false } } }) });
  assert.strictEqual(ghost.body.result.isError, true);
});

test('pin / unpin, and per-tool stats', async function() {
  var deps = fakeDeps();
  var b = mcp.createMcpBridge({ token: TOKEN, deps: deps });
  var ok = await call(b, { body: rpc('tools/call', { name: 'pin_chat_message', arguments: { roomId: 'r1', messageId: 'm1' } }) });
  assert.strictEqual(ok.body.result.isError, false);
  assert.deepStrictEqual(deps.state.pinned, { id: 'm1' });
  var no = await call(b, { body: rpc('tools/call', { name: 'pin_chat_message', arguments: { roomId: 'r1', messageId: 'zzz' } }) });
  assert.strictEqual(no.body.result.isError, true);
  await call(b, { body: rpc('tools/call', { name: 'unpin_chat_message', arguments: { roomId: 'r1' } }) });
  assert.strictEqual(deps.state.pinned, null);
  // Ended / unknown room: refused before touching state (no stale pins left in memory).
  var dead = await call(b, { body: rpc('tools/call', { name: 'pin_chat_message', arguments: { roomId: 'gone', messageId: 'm1' } }) });
  assert.strictEqual(dead.body.result.isError, true);
  assert.match(dead.body.result.content[0].text, /no live room/);
  assert.strictEqual(deps.state.pinned, null);
  var st = b.status();
  var pin = st.tools.filter(function(t) { return t.name === 'pin_chat_message'; })[0];
  assert.strictEqual(pin.calls, 3);
  assert.strictEqual(pin.errors, 2);
  assert.strictEqual(st.configured, true);
});

test('internal tool failures are reported without leaking the error', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps({ listRooms: function() { throw new Error('SQLITE secret path /opt/x'); } }) });
  var r = await call(b, { body: rpc('tools/call', { name: 'list_live_rooms', arguments: {} }) });
  assert.strictEqual(r.body.result.isError, true);
  assert.doesNotMatch(r.body.result.content[0].text, /secret|SQLITE/);
});

test('rate limit → 429', async function() {
  var b = mcp.createMcpBridge({ token: TOKEN, deps: fakeDeps(), rateLimitPerMin: 2 });
  await call(b, { body: rpc('ping') });
  await call(b, { body: rpc('ping') });
  assert.strictEqual((await call(b, { body: rpc('ping') })).statusCode, 429);
});
