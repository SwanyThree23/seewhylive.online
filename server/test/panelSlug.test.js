'use strict';
// A panel link that no panel has must answer 404, also when the database
// has no streams.slug column (Postgres error 42703), never a 500.
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');

function loadRouter(queryImpl) {
  var dbPath = require.resolve('../db');
  var authPath = require.resolve('../middleware/auth');
  var svcPath = require.resolve('../services/panelService');
  var routePath = require.resolve('../routes/panelRooms');
  [dbPath, authPath, svcPath, routePath].forEach(function(p) { delete require.cache[p]; });
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query: queryImpl } };
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: function(req, res, next) { next(); } };
  require.cache[svcPath] = { id: svcPath, filename: svcPath, loaded: true, exports: {} };
  return require(routePath);
}

function call(router, slug) {
  return new Promise(function(resolve) {
    var layer = router.stack.find(function(l) { return l.route && l.route.path === '/by-slug/:slug'; });
    var res = { code: 200, status: function(c) { this.code = c; return this; }, json: function(b) { resolve({ code: this.code, body: b }); } };
    layer.route.stack[0].handle({ params: { slug: slug }, tenantId: 't1' }, res, function() {});
  });
}

test('missing slug column → 404, not 500', async function() {
  var r = loadRouter(async function() { var e = new Error('column "slug" does not exist'); e.code = '42703'; throw e; });
  var out = await call(r, 'not-a-real-room');
  assert.strictEqual(out.code, 404);
});

test('unknown slug → 404', async function() {
  var r = loadRouter(async function() { return { rows: [] }; });
  assert.strictEqual((await call(r, 'nope')).code, 404);
});

test('other database errors still → 500', async function() {
  var r = loadRouter(async function() { throw new Error('connection lost'); });
  assert.strictEqual((await call(r, 'x')).code, 500);
});

test('found slug → the panel', async function() {
  var r = loadRouter(async function() { return { rows: [{ id: 'a', title: 'T' }] }; });
  var out = await call(r, 'my-panel');
  assert.strictEqual(out.code, 200);
  assert.strictEqual(out.body.title, 'T');
});

test('join codes for a panel tolerate the missing column', function() {
  var src = require('fs').readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var at = src.indexOf("app.post('/api/join-codes'");
  var body = src.slice(at, src.indexOf("app.get('/api/join-codes/:code'", at));
  assert.match(body, /e\.code !== '42703'/);
});
