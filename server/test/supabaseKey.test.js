'use strict';
// The Supabase service key: health says whether Supabase accepts it; the public
// replays list reads the database when the storage API refuses, and never sends
// private columns.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const sk = require('../lib/serverKeys');


test('the Supabase service key stays out of the phone Server keys page (database credential)', () => {
  assert.throws(() => sk.check('SUPABASE_SERVICE_ROLE_KEY', 'x'.repeat(40)), /can.t be set here/);
});

test('health reports the Supabase API state; the admin page and status panel show it', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /supabaseApi: _sbApi\.state/);
  assert.match(idx, /_sbApi\.state = r\.ok \? 'ok' : \(r\.status === 401 \|\| r\.status === 403\) \? 'refused' : 'error'/);
  assert.ok(!/logger\.\w+\([^)]*SUPABASE_SERVICE_ROLE_KEY\b(?! in)/.test(idx.split('function _checkSupabaseApi')[1].split('app.locals.checkSupabaseApi')[0]), 'never logs the key');
  const fe = path.join(__dirname, '..', '..', 'frontend', 'src', 'components');
  assert.match(fs.readFileSync(path.join(fe, 'InsForgeTab.jsx'), 'utf8'), /id: 'sbapi'/);
});

test('public replays: falls back to the database, public rows of this workspace only, no storage paths', async () => {
  const dbMod = require('../db');
  const orig = dbMod.query;
  let seen;
  dbMod.query = async (sql, params) => { seen = [sql, params]; return { rows: [{ id: 'v1', title: 'Show' }] }; };
  try {
    const rows = await require('../routes/vod')._publicFromDb('00000000-0000-0000-0000-000000000001', 10);
    assert.deepStrictEqual(rows, [{ id: 'v1', title: 'Show' }]);
    assert.match(seen[0], /is_public = true/);
    assert.match(seen[0], /tenant_id IS NULL AND \$1::uuid/);
    assert.ok(!/storage_path|encryption_key_id|\*/.test(seen[0].split('FROM')[0]), 'no private columns');
    assert.deepStrictEqual(seen[1], ['00000000-0000-0000-0000-000000000001', 10]);
  } finally { dbMod.query = orig; }
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'vod.js'), 'utf8');
  ['/public', '/list'].forEach((r) => {
    const body = src.split("router.get('" + r + "'")[1].split('router.')[0];
    assert.match(body, /select=' \+ PUBLIC_COLS/, r + ' picks public columns only');
  });
});
