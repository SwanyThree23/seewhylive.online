'use strict';
// Backups of the main database (server/data/seewhy.db: payments, PPV unlocks,
// subscriptions, replay sales, referrals, rooms...). There were none: a dead
// disk would have lost them.
//
// Every BACKUP_INTERVAL_HOURS (default 6) and a few minutes after start:
//   1. SQLite's online backup API copies the database (consistent, while the
//      server keeps running);
//   2. the copy must pass PRAGMA integrity_check, or it is thrown away;
//   3. it is gzipped to data/backups/seewhy-<UTC time>.db.gz (mode 600), and
//      only the newest BACKUP_KEEP (default 4) are kept on disk;
//   4. with a bucket set up (lib/objectStore.js), it is uploaded to
//      backups/ there too (set a lifecycle rule on the bucket to expire old
//      ones).
// status() says when the last one ran and where it went; never the contents.

var fs = require('fs');
var path = require('path');
var zlib = require('zlib');
var { pipeline } = require('stream/promises');

function stamp(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'); } // 20261225T143000Z

// deps: { db (better-sqlite3), Database (constructor), dir, store, logger, keep, now }
function create(deps) {
  var logger = deps.logger || { info: function() {}, warn: function() {} };
  var keep = deps.keep > 0 ? deps.keep : 4;
  var dir = deps.dir;
  var store = deps.store && deps.store.enabled ? deps.store : null;
  var now = deps.now || function() { return new Date(); };
  var last = { at: null, ok: null, bytes: 0, uploaded: false, error: null };
  var running = null;

  function prune() {
    var files = fs.readdirSync(dir).filter(function(f) { return /^seewhy-\d{8}T\d{6}Z\.db\.gz$/.test(f); }).sort();
    files.slice(0, Math.max(0, files.length - keep)).forEach(function(f) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* gone */ } });
  }

  async function runOnce() {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    var t0 = now();
    var name = 'seewhy-' + stamp(t0) + '.db';
    var raw = path.join(dir, name + '.partial');
    var gz = path.join(dir, name + '.gz');
    try {
      await deps.db.backup(raw);
      // The copy inherits WAL mode: make it one self-contained file, then check it.
      var check = new deps.Database(raw, { fileMustExist: true });
      var res;
      try { check.pragma('journal_mode = DELETE'); res = check.pragma('integrity_check', { simple: true }); } finally { check.close(); }
      if (res !== 'ok') throw new Error('integrity check failed on the copy');
      await pipeline(fs.createReadStream(raw), zlib.createGzip({ level: 6 }), fs.createWriteStream(gz + '.partial', { mode: 0o600 }));
      fs.renameSync(gz + '.partial', gz);
      var bytes = fs.statSync(gz).size;
      var uploaded = false;
      if (store) {
        try { await store.put('backups/' + name + '.gz', gz, 'application/gzip'); uploaded = true; }
        catch (e) { logger.warn('[backup] upload failed (kept on disk): ' + e.message); }
      }
      prune();
      last = { at: t0.toISOString(), ok: true, bytes: bytes, uploaded: uploaded, file: name + '.gz', error: null };
      logger.info('[backup] database backed up', { file: name + '.gz', bytes: bytes, uploaded: uploaded });
    } catch (e) {
      last = { at: t0.toISOString(), ok: false, bytes: 0, uploaded: false, error: String(e.message).slice(0, 200) };
      logger.warn('[backup] failed: ' + e.message);
      try { fs.unlinkSync(gz + '.partial'); } catch (e2) { /* none */ }
    } finally {
      [raw, raw + '-wal', raw + '-shm', raw + '-journal'].forEach(function(f) { try { fs.unlinkSync(f); } catch (e) { /* none */ } });
    }
    return last;
  }

  function run() {
    if (!running) running = runOnce().finally(function() { running = null; });
    return running;
  }

  function schedule(hours, firstDelayMs) {
    var h = hours > 0 ? hours : 6;
    var t1 = setTimeout(run, firstDelayMs >= 0 ? firstDelayMs : 5 * 60 * 1000);
    var t2 = setInterval(run, h * 3600 * 1000);
    if (t1.unref) t1.unref();
    if (t2.unref) t2.unref();
  }

  function status() { return Object.assign({ toBucket: !!store, keepOnDisk: keep }, last); }

  return { run: run, schedule: schedule, status: status };
}

module.exports = { create: create, stamp: stamp };
