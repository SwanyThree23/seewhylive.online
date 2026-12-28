'use strict';
// Watch-link extras: sparkline history, waiting-room lobby, share targets,
// revoke check, preview mode.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var lv = require('../lib/linkViewers');

var ROOM = '6990f5f2-4823-453e-a1fc-dc9d00000001';
function id(c) { return c.repeat(24); }
function clock() { var t = 30000 * 1000; var f = function() { return t; }; f.add = function(ms) { t += ms; }; return f; }
function esm(rel) { return import(url.pathToFileURL(path.join(__dirname, '..', '..', rel)).href); }

test('history: 20 buckets of 30 s, peak per bucket, zeros when nobody watched', function() {
  var now = clock();
  var v = lv.create({ now: now, ttlMs: 45000 });
  assert.deepStrictEqual(v.history(ROOM), new Array(20).fill(0));
  v.seen(ROOM, id('a')); v.seen(ROOM, id('b'));
  now.add(30000); v.seen(ROOM, id('a'));
  now.add(30000); v.seen(ROOM, id('a'));                 // b timed out (60 s)
  var h = v.list(ROOM).history;
  assert.strictEqual(h.length, 20);
  assert.deepStrictEqual(h.slice(-3), [2, 2, 1]);
  now.add(11 * 60000);                                   // 11 min later: all of it has scrolled out
  assert.deepStrictEqual(v.history(ROOM), new Array(20).fill(0));
});

test('lobby: what waiting viewers see of each other is numbers and devices only', function() {
  var v = lv.create();
  v.seen(ROOM, id('a'), { device: 'phone', via: 'https://secret-partner.example' });
  v.seen(ROOM, id('b'), { device: 'tv' });
  var l = v.lobby(ROOM);
  assert.deepStrictEqual(l, { count: 2, viewers: [{ n: 2, device: 'tv' }, { n: 1, device: 'phone' }] });
  assert.ok(!/secret-partner|watching|aaaa/.test(JSON.stringify(l)));
});

test('info: lobby only while not live, after the gate', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var info = src.slice(src.indexOf("app.get('/api/embed/info/:roomId'"));
  info = info.slice(0, info.indexOf('\n});'));
  assert.match(info, /lobby: \(live \|\| hlsFresh\) \? null : linkViewers\.lobby\(roomId, 8\)/);
  assert.ok(info.indexOf("reason: 'gated'") < info.indexOf('linkViewers.lobby('));
});

test('player: preview mode never sends a heartbeat; lobby text', async function() {
  var o = await esm('frontend/src/embed/options.js');
  assert.strictEqual(o.parseOptions({ pathname: '/embed/' + ROOM, search: '?preview=1' }).preview, true);
  assert.strictEqual(o.parseOptions({ pathname: '/embed/' + ROOM, search: '' }).preview, false);
  assert.strictEqual(o.lobbyText(0), '');
  assert.strictEqual(o.lobbyText(1), 'Just you so far');
  assert.strictEqual(o.lobbyText(5), '5 people waiting');
  var p = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'embed', 'player.js'), 'utf8');
  assert.match(p, /function sayStillHere\(\) \{\n  if \(!roomId \|\| opts\.preview/);
  assert.match(p, /function sayLeft\(\) \{\n  if \(!roomId \|\| opts\.preview/);
  assert.match(p, /d\.textContent = String\(Number\(v\.n\)/, 'lobby dots are text, never HTML');
});

test('share targets, sparkline path, initials, preview URL', async function() {
  var w = await esm('src/lib/watchLink.js');
  var link = 'https://seewhylive.online/embed/' + ROOM + '?t=a.b';
  var t = w.shareTargets(link, 'Friday jam');
  assert.deepStrictEqual(t.filter(function(x) { return x.primary; }).map(function(x) { return x.id; }), ['x', 'whatsapp', 'telegram', 'signal', 'facebook', 'messenger']);
  var byId = {}; t.forEach(function(x) { byId[x.id] = x; });
  assert.strictEqual(t[2].href, 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('I’m live on SeeWhy LIVE: Friday jam'));
  assert.strictEqual(t[0].href, 'https://x.com/intent/post?text=' + encodeURIComponent('I’m live on SeeWhy LIVE: Friday jam') + '&url=' + encodeURIComponent(link));
  assert.strictEqual(t[1].href, 'https://wa.me/?text=' + encodeURIComponent('I’m live on SeeWhy LIVE: Friday jam. Watch here: ' + link));
  ['signal', 'instagram', 'tiktok', 'dm'].forEach(function(id) { assert.strictEqual(byId[id].copy, 'I’m live on SeeWhy LIVE: Friday jam. Watch here: ' + link); });
  assert.strictEqual(byId.dm.site, undefined, 'copy-to-DM only copies');
  assert.strictEqual(w.sparkPath([1], 48, 14), '');
  assert.strictEqual(w.sparkPath([0, 2, 1], 48, 14), 'M0 13 L24 1 L48 7');
  assert.strictEqual(w.sparkPath([0, 0], 48, 14), 'M0 13 L48 13');
  assert.strictEqual(w.initials('Sam Rivera'), 'SR');
  assert.strictEqual(w.initials('sam’s live stream'), 'S');
  assert.strictEqual(w.initials(''), '?');
  assert.strictEqual(w.previewUrl(link), link + '&autoplay=0&preview=1');
  assert.strictEqual(w.previewUrl('https://x/embed/a'), 'https://x/embed/a?autoplay=0&preview=1');
});

test('revoke proves the old link is dead by asking the server as a viewer would', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'components', 'live', 'WatchLinkShare.jsx'), 'utf8');
  var r = src.slice(src.indexOf('function revoke()'), src.indexOf('function shareTo('));
  assert.match(r, /\/embed\/revoke/);
  assert.match(r, /'X-Embed-Token': oldTok/);
  assert.match(r, /r\.status === 403 && j\.reason === 'token'/);
  assert.ok(r.indexOf('/embed/revoke') < r.indexOf("'X-Embed-Token': oldTok"), 'checks after revoking');
  assert.match(r, /headers: \{ 'X-Embed-Token': oldTok \}, cache/, 'the check carries only the old link, no host session');
});
