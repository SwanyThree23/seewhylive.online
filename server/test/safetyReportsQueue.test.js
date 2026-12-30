'use strict';
// Admin → Reports: counts for the queue, urgent alerts with no personal details.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var safetyLib = require('../lib/safety');

test('counts: open and urgent; one decision closes every open report about that person', function() {
  var db = new Database(':memory:');
  var s = safetyLib.create({ db: db });
  assert.deepStrictEqual(s.counts(), { open: 0, urgent: 0 });
  s.report({ reporterKey: 'a', targetUserId: 't1', category: 'spam' });
  var u = s.report({ reporterKey: 'a', targetUserId: 't2', category: 'minor_safety' });
  s.report({ reporterKey: 'b', targetUserId: 't2', category: 'self_harm' });
  assert.deepStrictEqual(s.counts(), { open: 3, urgent: 2 });
  assert.strictEqual(s.list('open', 50)[0].urgent, 1, 'urgent first');
  assert.ok(s.resolve(u.id, 'boss', 'flag_minor').ok);
  assert.deepStrictEqual(s.counts(), { open: 1, urgent: 0 });
  assert.strictEqual(s.list('resolved', 50).length, 2);
});

test('server wiring: queue and decisions are site-admin only; urgent reports alert without names or details', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.get\('\/api\/safety\/reports', requireAuth, _safetyAdmin,/);
  assert.match(src, /app\.post\('\/api\/safety\/reports\/:id\/resolve', requireAuth, _safetyAdmin,/);
  assert.match(src, /var _safetyAdmin = requireAuth\.requireSiteOperator;/);
  // Both report paths alert, only for new urgent reports.
  assert.match(src, /if \(!r\.duplicate && r\.urgent\) _safetyAlert\(safetyLib\.CATEGORIES\[b\.category\]\.label, false\);/);
  assert.match(src, /if \(r\.duplicate\) return;\n    var cat = safetyLib\.CATEGORIES\[data\.category\];\n    if \(r\.urgent\) _safetyAlert\(cat\.label, true\);/);
  var fn = src.slice(src.indexOf('function _safetyAlert('), src.indexOf('// ── Safety API'));
  assert.ok(fn.length > 100);
  ['targetName', 'details', 'messageExcerpt', 'targetUserId', 'roomId'].forEach(function(w) { assert.ok(fn.indexOf(w) === -1, 'alert must not use ' + w); });
  assert.match(fn, /60000/, 'at most one a minute');
  assert.match(fn, /more urgent report/, 'held reports still get an alert');
});
