'use strict';
// Rows made before workspaces have no tenant_id. They belong to the default
// workspace, so the creator directory and the admin team still find them;
// the migration backfills them for every other query.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DEF = '00000000-0000-0000-0000-000000000001';
const NULL_OK = /\(tenant_id = \$\d::uuid OR \(tenant_id IS NULL AND \$\d::uuid = '00000000-0000-0000-0000-000000000001'::uuid\)\)/;

test('creator directory and admin team treat a missing workspace as the default one', async () => {
  const seen = [];
  const pgQuery = async (sql, params) => { seen.push(sql); return { rows: [] }; };
  const db = new Database(':memory:');
  db.exec('CREATE TABLE broadcasts (id TEXT, host_id TEXT, room_id TEXT, started_at INTEGER)');
  db.prepare('INSERT INTO broadcasts VALUES (?,?,?,?)').run('b1', 'aaaaaaaa-0000-4000-8000-000000000001', 'r1', 1);
  const dir = require('../lib/creatorDirectory').create({ db, pgQuery, liveList: () => [], isPrivate: () => false });
  await dir.list('', { tenantId: DEF });
  assert.ok(seen.some((s) => NULL_OK.test(s)), 'directory query includes rows with no workspace');
  const staff = require('../lib/staffRoles').create({ db: new Database(':memory:'), pgQuery });
  await staff.list(DEF);
  assert.ok(NULL_OK.test(seen[seen.length - 1]), 'team list includes rows with no workspace');
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'staffRoles.js'), 'utf8');
  assert.strictEqual((src.match(/tenant_id IS NULL AND/g) || []).length, 3, 'lookup, list and update all match');
});

test('the backfill migration covers every table that had rows with no workspace', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20270101000000_default_tenant_backfill.sql'), 'utf8');
  ['users', 'streams', 'vods', 'reward_tiers'].forEach((t) => {
    assert.match(sql, new RegExp('UPDATE public\\.' + t + ' +SET tenant_id = \'' + DEF + '\' WHERE tenant_id IS NULL'));
    assert.match(sql, new RegExp('ALTER TABLE public\\.' + t + ' +ALTER COLUMN tenant_id SET DEFAULT \'' + DEF + '\''));
  });
});
