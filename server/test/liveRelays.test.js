'use strict';
// Per-destination relays (lib/liveRelays.js): add or stop one destination
// while live, each restarts on its own, portrait 9:16 output, keys never out.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var EventEmitter = require('events');
var lr = require('../lib/liveRelays');

var ROOM = '11111111-2222-4333-8444-555555555555';
var publicDns = async function() { return { address: '142.250.1.1' }; };

function fakeSpawn() {
  var procs = [];
  var spawn = function(cmd, args) {
    var p = new EventEmitter();
    p.args = args; p.exitCode = null; p.killed = false;
    p.kill = function() { p.killed = true; p.exitCode = 0; };
    p.crash = function() { p.exitCode = 1; p.emit('exit', 1, null); };
    procs.push(p);
    return p;
  };
  return { spawn: spawn, procs: procs };
}

function make(extra) {
  var f = fakeSpawn();
  var events = [];
  var n = 0;
  var relays = lr.create(Object.assign({
    spawn: f.spawn, lookup: publicDns, backoffMs: 5, liveAfterMs: 15, stableMs: 100000,
    newId: function() { return 'r' + (++n); },
    onEvent: function(room, id, ev, view) { events.push(id + ':' + ev + ':' + view.state); }
  }, extra || {}));
  return { relays: relays, procs: f.procs, events: events };
}
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

test('landscape copies; portrait re-encodes to 1080x1920 (fit or crop)', function() {
  var land = lr.buildArgs('rtmp://127.0.0.1:1935/live/x', 'rtmp://a/live2/KEY', 'landscape');
  assert.deepStrictEqual(land.slice(-5), ['-c', 'copy', '-f', 'flv', 'rtmp://a/live2/KEY']);
  var fit = lr.buildArgs('in', 'out', 'portrait', 'fit').join(' ');
  assert.match(fit, /boxblur/);
  assert.match(fit, /crop=1080:1920/);
  assert.match(fit, /-c:v libx264/);
  assert.match(fit, /-map 0:a\?/);
  var crop = lr.buildArgs('in', 'out', 'portrait', 'crop').join(' ');
  assert.doesNotMatch(crop, /boxblur/);
  assert.match(crop, /scale=-2:1920,crop=1080:1920/);
});

test('URL guard: rtmp(s) only, no private hosts, DNS checked', async function() {
  assert.strictEqual(await lr.checkUrl('rtmp://a.rtmp.youtube.com/live2', publicDns), null);
  assert.match(await lr.checkUrl('http://x.com/live', publicDns), /rtmp/);
  assert.match(await lr.checkUrl('rtmp://127.0.0.1/live', publicDns), /isn’t allowed/);
  assert.match(await lr.checkUrl('rtmp://192.168.1.4/live', publicDns), /isn’t allowed/);
  assert.match(await lr.checkUrl('rtmp://evil.example/live', async function() { return { address: '10.0.0.5' }; }), /isn’t allowed/);
  assert.match(await lr.checkUrl('rtmp://nowhere.invalid/live', async function() { throw new Error('ENOTFOUND'); }), /Couldn’t find/);
  assert.match(await lr.checkUrl('not a url', publicDns), /valid link/);
  assert.strictEqual(lr.platformOf('rtmp://a.rtmp.youtube.com/live2'), 'youtube');
  assert.strictEqual(lr.platformOf('rtmps://live-api-s.facebook.com:443/rtmp'), 'facebook');
  assert.strictEqual(lr.platformOf('rtmp://ingest.example.org/app'), 'custom');
});

test('add two, stop one: the other keeps running; keys never in the view', async function() {
  var t = make();
  var a = await t.relays.add(ROOM, { url: 'rtmp://a.rtmp.youtube.com/live2/', key: 'yt-SECRET-1' });
  var b = await t.relays.add(ROOM, { url: 'rtmp://live.twitch.tv/app', key: 'tw_SECRET_2', label: 'My Twitch' });
  assert.ok(a.ok && b.ok);
  assert.strictEqual(t.procs.length, 2);
  assert.strictEqual(t.procs[0].args[t.procs[0].args.length - 1], 'rtmp://a.rtmp.youtube.com/live2/yt-SECRET-1');
  assert.strictEqual(t.procs[0].args[t.procs[0].args.indexOf('-i') + 1], 'rtmp://127.0.0.1:1935/live/' + ROOM);
  var list = t.relays.list(ROOM);
  assert.deepStrictEqual(list.map(function(r) { return r.label + ':' + r.platform + ':' + r.state; }), ['youtube:youtube:starting', 'My Twitch:twitch:starting']);
  assert.doesNotMatch(JSON.stringify(list), /SECRET|rtmp:\/\//);
  assert.strictEqual(t.relays.remove(ROOM, a.relay.id), true);
  assert.strictEqual(t.procs[0].killed, true);
  assert.strictEqual(t.procs[1].killed, false, 'the other destination is untouched');
  assert.deepStrictEqual(t.relays.list(ROOM).map(function(r) { return r.id; }), [b.relay.id]);
  assert.strictEqual(t.relays.remove(ROOM, 'nope'), false);
  t.relays.stopAll();
});

test('refuses duplicates, bad keys, bad rooms, too many, and busy portrait slots', async function() {
  var t = make({ maxPerRoom: 2, maxPortrait: 1 });
  assert.strictEqual((await t.relays.add('nope', { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'k1' })).status, 400);
  assert.match((await t.relays.add(ROOM, { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'bad key with spaces' })).error, /characters/);
  assert.ok((await t.relays.add(ROOM, { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'k1', orientation: 'portrait' })).ok);
  assert.strictEqual((await t.relays.add(ROOM, { url: 'rtmp://a.rtmp.youtube.com/live2/', key: 'k1' })).status, 409);
  var busy = await t.relays.add(ROOM, { url: 'rtmp://push.rtmp.tiktok.com/live', key: 'k2', orientation: 'portrait' });
  assert.strictEqual(busy.status, 503);
  assert.match(busy.error, /Vertical streams are busy/);
  assert.ok((await t.relays.add(ROOM, { url: 'rtmp://live.twitch.tv/app', key: 'k3' })).ok);
  assert.match((await t.relays.add(ROOM, { url: 'rtmp://x.example.com/app', key: 'k4' })).error, /already sending to 2/);
  t.relays.stopAll();
});

test('a crash restarts only that destination; live after it holds; gives up after the budget', async function() {
  var t = make({ maxRestarts: 2 });
  var a = await t.relays.add(ROOM, { url: 'rtmp://a.rtmp.youtube.com/live2', key: 'k1' });
  await t.relays.add(ROOM, { url: 'rtmp://live.twitch.tv/app', key: 'k2' });
  await wait(25);
  assert.deepStrictEqual(t.relays.list(ROOM).map(function(r) { return r.state; }), ['live', 'live']);
  t.procs[0].crash();
  assert.strictEqual(t.relays.list(ROOM)[0].state, 'reconnecting');
  assert.strictEqual(t.relays.list(ROOM)[1].state, 'live');
  await wait(30);
  assert.strictEqual(t.procs.length, 3, 'one new process, for the crashed one only');
  assert.strictEqual(t.relays.list(ROOM)[0].state, 'live');
  assert.ok(t.events.indexOf(a.relay.id + ':recovered:live') >= 0);
  // Exhaust the budget.
  // Restart budget is 2 and one is used: crash once more (restart 2), then again.
  t.procs[2].crash(); await wait(40);
  assert.strictEqual(t.procs.length, 4);
  t.procs[3].crash();
  var gone = t.relays.list(ROOM)[0];
  assert.strictEqual(gone.state, 'stopped');
  assert.strictEqual(gone.stoppedReason, 'gave-up');
  assert.ok(t.events.indexOf(a.relay.id + ':failed:stopped') >= 0);
  // Retry brings it back; a running one can't be retried.
  assert.strictEqual(t.relays.retry(ROOM, a.relay.id).state, 'starting');
  assert.strictEqual(t.relays.retry(ROOM, a.relay.id), null);
  t.relays.stopAll();
  assert.strictEqual(t.relays.list(ROOM).length, 0);
});

test('routes: host only, 21+, plan cap, saved keys, no-store; wired into index', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'liveRelayRoutes.js'), 'utf8');
  assert.match(src, /router\.get\('\/:roomId', requireAuth, noStore, roomParam, hostOnly/);
  assert.match(src, /router\.delete\('\/:roomId\/:id', requireAuth, noStore, roomParam, hostOnly/);
  assert.match(src, /canBroadcast/);
  assert.match(src, /claim\(req\.roomId, me\)/);
  assert.match(src, /billing\.limit\(me, 'destinations'\)/);
  assert.match(src, /destinationKeys\.resolve\(db, me, b\.dest_id\)/);
  assert.doesNotMatch(src, /json\(\{[^}]*key:/, 'never answers with a key');
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.use\('\/api\/live-destinations', require\('\.\/liveRelayRoutes'\)\)/);
  assert.match(idx, /relayAlertLog\.record\(roomId \+ '#' \+ relayId/);
  assert.match(idx, /app\.locals\.liveRelays\.removeAll\(roomId\)/);
  assert.match(idx, /app\.locals\.liveRelays\.stopAll\(\)/);
});

test('live-room helpers and RTMP tab wiring', async function() {
  var url = require('url');
  var m = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'liveDest.js')).href);
  assert.strictEqual(m.stateView({ state: 'live', restarts: 0 }).color, '#6DBF7E');
  assert.deepStrictEqual(m.stateView({ state: 'reconnecting', restarts: 2 }), { color: '#E8A33A', label: 'Reconnecting…', note: '2 restarts' });
  assert.match(m.stateView({ state: 'stopped', stoppedReason: 'gave-up' }).note, /Check the key/);
  assert.strictEqual(m.orientationLabel({ orientation: 'portrait', portraitMode: 'crop' }), '9:16 crop');
  assert.strictEqual(m.orientationLabel({ orientation: 'landscape' }), '16:9');
  var saved = [{ id: 'a', has_key: true }, { id: 'b', has_key: false }, { id: 'c', has_key: true, key_ok: false }, { id: 'd', has_key: true }];
  assert.deepStrictEqual(m.addable(saved, [{ destId: 'd', state: 'live' }]).map(function(d) { return d.id; }), ['a']);
  assert.deepStrictEqual(m.addable(saved, [{ destId: 'd', state: 'stopped' }]).map(function(d) { return d.id; }), ['a', 'd']);
  assert.strictEqual(m.defaultOrientation('tiktok'), 'portrait');
  assert.strictEqual(m.defaultOrientation('youtube'), 'landscape');
  assert.strictEqual(m.isRoomId(ROOM), true);
  assert.strictEqual(m.isRoomId('default'), false);
  var tab = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'RTMPFanoutTab.jsx'), 'utf8');
  assert.match(tab, /<LiveDestinations roomId=\{roomId\} socket=\{socket\}/);
  var comp = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveDestinations.jsx'), 'utf8');
  assert.match(comp, /Add without stopping/);
  assert.match(comp, /type="password"/);
});
