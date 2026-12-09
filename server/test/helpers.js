'use strict';
// Shared test setup: replaces ../db with a recording stub and starts the
// /api router on a random port. No Postgres needed.
var express = require('express');
var jwt = require('jsonwebtoken');

var queries = [];
var nextRows = null;
var dbPath = require.resolve('../db');
var fakeQuery = async function(sql, params) {
  queries.push({ sql: sql, params: params || [] });
  var rows = typeof nextRows === 'function' ? nextRows(sql, params) : (nextRows || []);
  return { rows: rows, rowCount: rows.length };
};
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: { query: fakeQuery, pool: { query: fakeQuery }, isPgUp: function() { return true; } },
};
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
// The logger writes to /var/log/seewhy, which CI (not root) can't create.
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));

function startApi(router) {
  var app = express();
  app.use(express.json());
  app.use(function(req, res, next) { req.tenantId = 'tenant-1'; next(); });
  app.use('/api', router);
  return new Promise(function(resolve) {
    var server = app.listen(0, function() {
      resolve({ server: server, base: 'http://127.0.0.1:' + server.address().port + '/api' });
    });
  });
}

function token(sub, role) {
  return jwt.sign({ sub: sub, role: role || 'viewer', tenantId: 'tenant-1' }, process.env.JWT_SECRET, { algorithm: 'HS256' });
}

function call(base, method, path, opts) {
  opts = opts || {};
  var headers = { 'Content-Type': 'application/json' };
  if (opts.user) headers.Authorization = 'Bearer ' + token(opts.user, opts.role);
  return fetch(base + path, { method: method, headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
}

module.exports = {
  queries: queries,
  setRows: function(r) { nextRows = r; },
  reset: function() { queries.length = 0; nextRows = null; },
  startApi: startApi,
  call: call,
};
