'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var zlib = require('zlib');
var Database = require('better-sqlite3');
var dbBackup = require('../lib/dbBackup');

function setup() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  var db = new Database(path.join(dir, 'seewhy.db'));
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE ppv_unlocks (id INTEGER PRIMARY KEY, room_id TEXT, viewer_id TEXT, status TEXT)');
  var ins = db.prepare('INSERT INTO ppv_unlocks (room_id, viewer_id, status) VALUES (?,?,?)');
  for (var i = 0; i < 500; i++) ins.run('room' + (i % 7), 'viewer' + i, 'succeeded');
  return { dir: dir, db: db, out: path.join(dir, 'backups') };
}
var clock = function(start) { var t = start; return function() { var d = new Date(t); t += 3600e3; return d; }; };

test('backup is a consistent, verified, gzipped copy that restores with every row', async function() {
  var s = setup();
  var puts = [];
  var store = { enabled: true, put: async function(name, file) { puts.push({ name: name, bytes: fs.statSync(file).size }); return 'seewhy/' + name; } };
  var b = dbBackup.create({ db: s.db, Database: Database, dir: s.out, store: store, now: clock(Date.UTC(2026, 11, 25, 14, 30)) });
  var st = await b.run();
  assert.strictEqual(st.ok, true); assert.strictEqual(st.uploaded, true); assert.strictEqual(st.file, 'seewhy-20261225T143000Z.db.gz');
  var gz = path.join(s.out, st.file);
  assert.strictEqual(fs.statSync(gz).mode & 0o777, 0o600);
  assert.deepStrictEqual(puts, [{ name: 'backups/seewhy-20261225T143000Z.db.gz', bytes: st.bytes }]);
  // Restore: gunzip and open
  var restored = path.join(s.dir, 'restored.db');
  fs.writeFileSync(restored, zlib.gunzipSync(fs.readFileSync(gz)));
  var r = new Database(restored, { readonly: true });
  assert.strictEqual(r.prepare('SELECT COUNT(*) c FROM ppv_unlocks').get().c, 500);
  assert.strictEqual(r.pragma('integrity_check', { simple: true }), 'ok');
  r.close();
  assert.deepStrictEqual(fs.readdirSync(s.out).sort(), ['seewhy-20261225T143000Z.db.gz'], 'no partial files left');
  assert.ok(JSON.stringify(b.status()).indexOf('viewer1') === -1, 'status never carries data');
});

test('keeps only the newest N on disk', async function() {
  var s = setup();
  var b = dbBackup.create({ db: s.db, Database: Database, dir: s.out, keep: 2, now: clock(Date.UTC(2026, 0, 1)) });
  for (var i = 0; i < 4; i++) await b.run();
  assert.deepStrictEqual(fs.readdirSync(s.out).sort(), ['seewhy-20260101T020000Z.db.gz', 'seewhy-20260101T030000Z.db.gz']);
  assert.strictEqual(b.status().toBucket, false); assert.strictEqual(b.status().uploaded, false);
});

test('a copy that fails the integrity check is thrown away; a failed upload keeps the local copy', async function() {
  var s = setup();
  function BadDb() { return { pragma: function() { return 'row 3 missing from index'; }, close: function() {} }; }
  var b = dbBackup.create({ db: s.db, Database: BadDb, dir: s.out });
  var st = await b.run();
  assert.strictEqual(st.ok, false); assert.match(st.error, /integrity/);
  assert.deepStrictEqual(fs.readdirSync(s.out), [], 'nothing kept, no partial files');
  var b2 = dbBackup.create({ db: s.db, Database: Database, dir: s.out, store: { enabled: true, put: async function() { throw new Error('storage upload failed (HTTP 503)'); } } });
  var st2 = await b2.run();
  assert.strictEqual(st2.ok, true); assert.strictEqual(st2.uploaded, false);
  assert.strictEqual(fs.readdirSync(s.out).length, 1);
});

test('two runs at once share one backup', async function() {
  var s = setup();
  var b = dbBackup.create({ db: s.db, Database: Database, dir: s.out, now: clock(Date.UTC(2026, 0, 1)) });
  var both = await Promise.all([b.run(), b.run()]);
  assert.strictEqual(both[0], both[1]);
  assert.strictEqual(fs.readdirSync(s.out).length, 1);
});

test('wired: scheduled unless BACKUP_INTERVAL_HOURS=0, status on the admin checklist', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /if \(process\.env\.BACKUP_INTERVAL_HOURS !== '0' && process\.env\.NODE_ENV !== 'test'\) dbBackup\.schedule\(/);
  assert.match(src, /backup: dbBackup\.status\(\)/);
});
