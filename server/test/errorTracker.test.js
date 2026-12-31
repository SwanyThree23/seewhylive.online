'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var et = require('../lib/errorTracker');
var sm = require('../lib/statusMonitor');

// A token-shaped string built at runtime (no real or token-looking literal in the repo).
function fakeJwt() { var b = function(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }; return b({ alg: 'none' }) + '.' + b({ sub: 'test' }) + '.' + 'x'.repeat(16); }

test('scrubs keys, tokens, emails, numbers and the stream key in streaming addresses', function() {
  var s = et.scrub('x sk-or-v1-' + 'a'.repeat(40) + ' Bearer abcdefghijklmnopq me@x.com 5551234567 password=hunter2 ' +
    'rtmp://u:p@a.rtmp.example.com/live2/abcd-efgh-ijkl srt://h:9000?streamid=publish:KEY https://u:p@x.io/a/b?token=zz ' + fakeJwt(), 2000);
  ['sk-or', 'abcdefghijklmnopq', 'me@x.com', '5551234567', 'hunter2', 'abcd-efgh', 'KEY', 'token=zz', 'u:p@', fakeJwt()].forEach(function(x) { assert.ok(s.indexOf(x) === -1, x + ' leaked: ' + s); });
  assert.match(s, /rtmp:\/\/a\.rtmp\.example\.com\/\[hidden\]/);
  assert.match(s, /https:\/\/x\.io\/a\/b/);
});

test('groups the same error, counts it, reopens it when it comes back, alerts once per new group', function() {
  var t = 1e12; var posts = [];
  var x = et.create({ db: new Database(':memory:'), now: function() { return t; }, webhook: 'https://hooks.example/abc', fetch: function(u, o) { posts.push(JSON.parse(o.body).text); return Promise.resolve(); } });
  var mk = function(id) { var e = new Error('Room ' + id + ' not found'); e.stack = 'Error: Room ' + id + ' not found\n    at go (/srv/app/server/index.js:10:5)\n    at x (/srv/app/server/lib/a.js:2:3)'; return e; };
  var a = x.capture(mk('11111111-2222-3333-4444-555555555555'), { where: '/api/rooms?id=secret' });
  t += 120000;
  var b = x.capture(mk('99999999-2222-3333-4444-555555555555'), { signedIn: true });
  assert.strictEqual(a, b, 'ids in the message do not split the group');
  var l = x.list();
  assert.strictEqual(l.length, 1); assert.strictEqual(l[0].count, 2); assert.strictEqual(l[0].signedInHits, 1);
  assert.strictEqual(l[0].where, '');
  assert.strictEqual(posts.length, 1); assert.match(posts[0], /New error \(server\)/);
  assert.ok(x.resolve(a)); assert.strictEqual(x.list().length, 0); assert.strictEqual(x.list({ fixed: true }).length, 1);
  t += 120000;
  x.capture(mk('77777777-2222-3333-4444-555555555555'));
  assert.strictEqual(x.list().length, 1, 'came back: open again');
  assert.match(posts[1], /Came back/);
  var c = x.capture({ message: 'boom', stack: '' }, { source: 'client', ua: 'Mozilla me@x.com' });
  assert.notStrictEqual(c, a);
  assert.strictEqual(x.list().filter(function(e) { return e.source === 'client'; })[0].browser, 'Mozilla [email]');
  assert.deepStrictEqual(x.summary(), { openGroups24h: 2, hits24h: 4 });
});

test('a flood of one error is capped; no webhook means no outbound call', function() {
  var calls = 0;
  var x = et.create({ db: new Database(':memory:'), webhook: '', fetch: function() { calls++; } });
  for (var i = 0; i < 50; i++) x.capture(new Error('same'));
  assert.strictEqual(x.list()[0].count, 20);
  assert.strictEqual(calls, 0);
});

test('status: minutes with no sample count as down; parts not set up are hidden from the overall', async function() {
  var t = Date.UTC(2026, 0, 10, 12, 0, 0);
  var dbOk = true;
  var m = sm.create({ db: new Database(':memory:'), now: function() { return t; }, checks: { db: function() { return dbOk; }, video: function() { return true; }, obs: function() { return null; } } });
  for (var i = 0; i < 60; i++) { await m.sample(); t += 60000; }           // an hour up
  t += 60 * 60000;                                                         // an hour with the server off
  dbOk = false;
  for (var j = 0; j < 30; j++) { await m.sample(); t += 60000; }           // 30 min, database down
  var s = m.publicStatus();
  var c = function(id) { return s.components.filter(function(x) { return x.id === id; })[0]; };
  assert.strictEqual(c('obs').state, 'not-set-up');
  assert.strictEqual(c('db').state, 'down');
  assert.strictEqual(s.overall, 'outage');
  // app: 90 of ~150 minutes; db: 60 of ~150
  assert.ok(c('app').uptime24h > 58 && c('app').uptime24h < 62, 'app ' + c('app').uptime24h);
  assert.ok(c('db').uptime24h > 38 && c('db').uptime24h < 42, 'db ' + c('db').uptime24h);
  assert.strictEqual(c('app').days.length, 90);
  assert.strictEqual(c('app').days[0].uptime, null, 'before monitoring began: no data');
  assert.ok(JSON.stringify(s).indexOf('viewer') === -1);
});

test('status: incidents show with their updates and mark parts as having trouble', async function() {
  var t = Date.UTC(2026, 0, 10, 12, 0, 0);
  var m = sm.create({ db: new Database(':memory:'), now: function() { return t; }, checks: { db: function() { return true; }, video: function() { return true; } } });
  await m.sample();
  assert.throws(function() { m.createIncident({}); }, /short title/);
  var i = m.createIncident({ title: 'Video is choppy', components: ['video', 'nope'], impact: 'minor' });
  assert.deepStrictEqual(i.components, ['video']);
  var s = m.publicStatus();
  assert.strictEqual(s.overall, 'degraded');
  assert.strictEqual(s.components.filter(function(x) { return x.id === 'video'; })[0].state, 'degraded');
  t += 60000;
  assert.throws(function() { m.updateIncident(i.id, { status: 'resolved' }); }, /short update/);
  m.updateIncident(i.id, { status: 'resolved', body: 'Fixed.' });
  await m.sample();
  s = m.publicStatus();
  assert.strictEqual(s.overall, 'operational');
  assert.strictEqual(s.incidents[0].updates.length, 2);
  assert.strictEqual(s.incidents[0].updates[0].body, 'Fixed.');
});

test('wiring: crashes and 5xx are tracked; 5xx messages are not sent to the browser', function() {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /errorTracker\.capture\(err, \{ kind: 'uncaughtException' \}\)/);
  assert.match(src, /if \(code >= 500\) errorTracker\.capture\(err/);
  assert.match(src, /error: code >= 500 \? 'Something went wrong on our side\. Try again\.'/);
  assert.match(src, /app\.post\('\/api\/errors', express\.json\(\{ limit: '8kb' \}\)/);
  assert.match(src, /app\.get\('\/api\/admin\/errors', requireAuth/);
  assert.match(src, /if \(process\.env\.NODE_ENV !== 'test'\) statusMonitor\.start\(\);/);
});

test('status history: 90 days of incidents by month, with how long each lasted and monthly uptime', async function() {
  var t = Date.UTC(2026, 0, 30, 12, 0, 0);
  var m = sm.create({ db: new Database(':memory:'), now: function() { return t; }, checks: { db: function() { return true; }, video: function() { return true; }, obs: function() { return null; } } });
  for (var i = 0; i < 10; i++) { await m.sample(); t += 60000; }
  var a = m.createIncident({ title: 'Video is choppy', components: ['video'], impact: 'minor' });
  t += 45 * 60000;
  m.updateIncident(a.id, { status: 'resolved', body: 'Fixed the relay.' });
  t = Date.UTC(2026, 1, 3, 9, 0, 0);                         // next month
  await m.sample();
  m.createIncident({ title: 'Sign-in is slow', components: ['db'], impact: 'major' });
  var h = m.history();
  assert.strictEqual(h.days, 90);
  assert.strictEqual(h.total, 2);
  assert.deepStrictEqual(h.months.map(function(x) { return x.month; }), ['2026-02', '2026-01']);
  assert.strictEqual(h.months[0].incidents[0].minutes, null, 'still open');
  var jan = h.months[1];
  assert.strictEqual(jan.incidents[0].title, 'Video is choppy');
  assert.strictEqual(jan.incidents[0].minutes, 45);
  assert.strictEqual(jan.incidents[0].updates[0].body, 'Fixed the relay.');
  var up = function(mo, id) { return mo.uptime.filter(function(u) { return u.id === id; })[0].uptime; };
  assert.strictEqual(up(jan, 'obs'), null, 'not set up: no number');
  assert.strictEqual(typeof up(jan, 'app'), 'number'); // minutes with no sample count as down
  // An incident older than 90 days is left out.
  t = Date.UTC(2026, 5, 1, 0, 0, 0);
  assert.strictEqual(m.history().total, 0);
});

test('wiring: status history route is public and cleared when an incident changes', function() {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.get\('\/api\/status\/history', function\(req, res\)/);
  assert.strictEqual((src.match(/_statusHistCache = null;/g) || []).length, 3);
});
