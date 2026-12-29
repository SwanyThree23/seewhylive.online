'use strict';
// The public "creators" list (Discover, Collab, VOD, PK battles…) only holds
// people who have streamed: viewers' accounts are never listed as creators.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

test('GET /api/users/creators only lists accounts with at least one stream', async () => {
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:1';
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-placeholder';
  const asked = [];
  const dbPath = require.resolve(path.join(__dirname, '..', 'db'));
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { pool: { query: async (sql, params) => { asked.push({ sql, params }); return { rows: [{ id: 'c1', display_name: 'Cara', avatar_url: null, account_type: 'standard', stream_count: '4' }] }; } } } };
  // The real logger writes to /var/log/seewhy, which CI can't create.
  const logPath = require.resolve(path.join(__dirname, '..', 'lib', 'logger'));
  const realLogger = require.cache[logPath];
  require.cache[logPath] = { id: logPath, filename: logPath, loaded: true, exports: { info() {}, warn() {}, error() {}, debug() {} } };
  const router = require('../routes/users');
  const express = require('express');
  const app = express(); app.use(function(req, res, next) { req.tenantId = 't1'; next(); }); app.use('/api/users', router);
  const srv = app.listen(0); const port = srv.address().port;
  try {
    const r = await fetch('http://127.0.0.1:' + port + '/api/users/creators');
    const body = await r.json();
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(body.creators.map((c) => [c.id, c.streamCount]), [['c1', 4]]);
    assert.match(asked[0].sql, /HAVING COUNT\(s\.id\) > 0/);
    assert.deepStrictEqual(asked[0].params, ['t1']);
  } finally { srv.close(); delete require.cache[dbPath]; if (realLogger) require.cache[logPath] = realLogger; else delete require.cache[logPath]; }
});
