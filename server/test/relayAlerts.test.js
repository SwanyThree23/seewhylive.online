'use strict';
// Control Room crew-only platform alert feed: restarts grouped by platform,
// one recovery line per incident (lib/relayAlerts.js, GET /api/relay-alerts).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var ra = require('../lib/relayAlerts');

var ROOT = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function clock(t) { var c = { t: t, now: function() { return c.t; } }; return c; }

test('platform ids are sanitised; names read naturally', function() {
  assert.deepStrictEqual(ra.platformsOf([{ platform: 'youtube', key: 'SECRET', url: 'rtmp://x' }, { platform: 'TWITCH' }, { platform: '<script>' }, {}]), ['youtube', 'twitch', 'custom']);
  assert.strictEqual(ra.listNames(['youtube']), 'YouTube');
  assert.strictEqual(ra.listNames(['youtube', 'twitch', 'kick']), 'YouTube, Twitch and Kick');
  assert.strictEqual(ra.platformName('nope'), 'Custom destination');
  assert.strictEqual(ra.durationText(42000), '42 s');
  assert.strictEqual(ra.durationText(150000), '3 min');
});

test('restarts group by platform; recovery is one line for the whole incident', function() {
  var c = clock(1000000);
  var log = ra.create({ now: c.now });
  log.record('room1', 'fanout-started', { platforms: ['youtube', 'twitch'] }, ['host1']);
  assert.deepStrictEqual(log.feed('host1'), { open: [], recent: [] }, 'a clean start says nothing');
  log.record('room1', 'fanout-restarted', { platforms: ['youtube', 'twitch'] }, ['host1']);
  c.t += 4000;
  log.record('room1', 'fanout-restarted', { platforms: ['youtube', 'twitch'] }, ['host1']);
  c.t += 8000;
  log.record('room1', 'fanout-restarted', { platforms: ['youtube'] }, ['host1']); // twitch dropped from the set
  var f = log.feed('host1');
  assert.strictEqual(f.open.length, 1);
  var inc = f.open[0];
  assert.strictEqual(inc.state, 'recovering');
  assert.strictEqual(inc.restarts, 3);
  assert.deepStrictEqual(inc.groups.map(function(g) { return g.name + ':' + g.restarts; }), ['YouTube:3', 'Twitch:2']);
  assert.strictEqual(inc.text, 'Reconnecting to YouTube and Twitch…');
  c.t += 108000;
  log.record('room1', 'fanout-recovered', { platforms: ['youtube'] }, ['host1']);
  log.record('room1', 'fanout-recovered', { platforms: ['youtube'] }, ['host1']); // duplicate: no second line
  f = log.feed('host1');
  assert.deepStrictEqual(f.open, []);
  assert.strictEqual(f.recent.length, 1);
  assert.strictEqual(f.recent[0].text, 'Back on YouTube and Twitch after 3 restarts · 2 min');
  assert.deepStrictEqual(f.recent[0].platforms, ['youtube', 'twitch']);
});

test('failed then started again: stopped card, then one recovery line', function() {
  var c = clock(5000000);
  var log = ra.create({ now: c.now });
  log.record('r', 'fanout-restarted', { platforms: ['kick'] }, ['h']);
  log.record('r', 'fanout-failed', { platforms: ['kick', 'youtube'] }, ['h']);
  var inc = log.feed('h').open[0];
  assert.strictEqual(inc.state, 'stopped');
  assert.match(inc.text, /^Stopped sending to Kick and YouTube\. It restarts when your camera is back/);
  assert.deepStrictEqual(inc.groups.map(function(g) { return g.platform + ':' + g.restarts; }), ['kick:1', 'youtube:0']);
  c.t += 30000;
  log.record('r', 'fanout-started', { platforms: ['kick', 'youtube'] }, ['h']);
  var f = log.feed('h');
  assert.deepStrictEqual(f.open, []);
  assert.strictEqual(f.recent[0].text, 'Back on Kick and YouTube after 1 restart · 30 s');
});

test('a deliberate stop closes the incident quietly', function() {
  var log = ra.create({ now: function() { return 1; } });
  log.record('r', 'fanout-restarted', { platforms: ['youtube'] }, ['h']);
  log.record('r', 'fanout-stopped', {}, ['h']);
  assert.deepStrictEqual(log.feed('h'), { open: [], recent: [] });
});

test('crew only: other users see nothing; co-hosts added later see it', function() {
  var log = ra.create({ now: function() { return 1; } });
  log.record('r', 'fanout-restarted', { platforms: ['youtube'] }, ['host']);
  log.record('r', 'fanout-restarted', { platforms: ['youtube'] }, ['host', 'cohost']);
  assert.strictEqual(log.feed('host').open.length, 1);
  assert.strictEqual(log.feed('cohost').open.length, 1);
  assert.deepStrictEqual(log.feed('viewer'), { open: [], recent: [] });
  assert.deepStrictEqual(log.feed(undefined), { open: [], recent: [] });
});

test('old rooms age out; recovery lines are capped', function() {
  var c = clock(0);
  var log = ra.create({ now: c.now, maxPerRoom: 3, ttlMs: 60000 });
  for (var i = 0; i < 5; i++) {
    log.record('r', 'fanout-restarted', { platforms: ['youtube'] }, ['h']);
    c.t += 1000;
    log.record('r', 'fanout-recovered', { platforms: ['youtube'] }, ['h']);
  }
  assert.strictEqual(log.feed('h').recent.length, 3);
  c.t += 61000;
  assert.deepStrictEqual(log.feed('h'), { open: [], recent: [] });
  assert.strictEqual(log._rooms.size, 0);
});

test('server wiring: rtmp sends platform ids, route is auth + no-store, crew gets platforms', function() {
  var rtmp = read('server/rtmp.js');
  assert.strictEqual((rtmp.match(/platforms: relayAlerts\.platformsOf\(/g) || []).length, 3);
  var idx = read('server/index.js');
  var a = idx.indexOf("app.get('/api/relay-alerts'");
  assert.ok(a > 0);
  var route = idx.slice(a, idx.indexOf('\n});', a));
  assert.match(route, /requireAuth/);
  assert.match(route, /no-store/);
  assert.match(route, /relayAlertLog\.feed\(userId, 20\)/);
  ['fanout-failed', 'fanout-restarted', 'fanout-recovered', 'fanout-started', 'fanout-stopped'].forEach(function(ev) {
    assert.match(idx, new RegExp("relayAlertLog\\.record\\(roomId, '" + ev + "'"));
  });
  // Still crew-only over the socket.
  assert.match(idx, /_emitToCrew\(roomId, 'fanout-restarted', \{ roomId: roomId, attempt: data\.attempt, platforms: _platforms\(data\) \}\)/);
});

test('control room: feed mounted; helpers', async function() {
  var page = read('src/pages/ControlRoom.jsx');
  assert.match(page, /<RelayAlertFeed userId=\{user\.id\} \/>/);
  var comp = read('src/components/live/RelayAlertFeed.jsx');
  assert.match(comp, /CREW ONLY/);
  assert.match(comp, /'\/relay-alerts'/);
  var m = await import(url.pathToFileURL(path.join(ROOT, 'src', 'lib', 'relayFeed.js')).href);
  assert.strictEqual(m.timeAgo(0, 10000), 'just now');
  assert.strictEqual(m.timeAgo(0, 5 * 60000), '5 min ago');
  assert.strictEqual(m.timeAgo(0, 3 * 3600000), '3 h ago');
  assert.strictEqual(m.groupNote({ restarts: 1 }, 'recovering'), '1 restart');
  assert.strictEqual(m.groupNote({ restarts: 0 }, 'stopped'), 'stopped');
  assert.strictEqual(m.TONE.recovered.color, '#6DBF7E');
  assert.strictEqual(m.feedIsQuiet({ open: [], recent: [] }), true);
  assert.strictEqual(m.feedIsQuiet({ open: [{}], recent: [] }), false);
});
