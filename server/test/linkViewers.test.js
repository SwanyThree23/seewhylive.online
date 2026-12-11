'use strict';
// Link viewers: who is watching through /embed/<room>, for the host's share row.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var lv = require('../lib/linkViewers');

var ROOM = '6990f5f2-4823-453e-a1fc-dc9d00000001';
var A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
var B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function clock() { var t = 1000000; var f = function() { return t; }; f.add = function(ms) { t += ms; }; return f; }

test('a heartbeat counts a viewer once; they drop after the TTL or on leave', function() {
  var now = clock();
  var v = lv.create({ now: now, ttlMs: 45000 });
  assert.strictEqual(v.count(ROOM), 0);
  assert.ok(v.seen(ROOM, A, { device: 'phone' }));
  assert.ok(v.seen(ROOM, A, { device: 'phone' }));
  assert.ok(v.seen(ROOM, B, {}));
  assert.strictEqual(v.count(ROOM), 2);
  now.add(30000); v.seen(ROOM, A, { device: 'phone' });
  now.add(20000); // B last seen 50 s ago
  assert.strictEqual(v.count(ROOM), 1);
  v.left(ROOM, A);
  assert.strictEqual(v.count(ROOM), 0);
});

test('the host sees anonymous viewers, newest first, with no replayable ids', function() {
  var now = clock();
  var v = lv.create({ now: now });
  v.seen(ROOM, A, { device: 'tablet', via: 'https://blog.example.com/post?x=1' });
  now.add(31000);
  v.seen(ROOM, B, { device: 'toaster', via: 'javascript:alert(1)' });
  var out = v.list(ROOM);
  assert.strictEqual(out.count, 2);
  assert.deepStrictEqual(out.viewers.map(function(x) { return x.label; }), ['Viewer 2', 'Viewer 1']);
  assert.deepStrictEqual(out.viewers[1], { n: 1, label: 'Viewer 1', device: 'tablet', via: 'blog.example.com', watchingMs: 31000 });
  assert.strictEqual(out.viewers[0].device, 'desktop');
  assert.strictEqual(out.viewers[0].via, null);
  assert.ok(!JSON.stringify(out).includes(A));
});

test('bad ids are refused and a room is capped', function() {
  var v = lv.create({ maxPerRoom: 2 });
  ['', 'xyz', 'A'.repeat(24), 'a'.repeat(8), 'a'.repeat(40), null].forEach(function(bad) { assert.strictEqual(v.seen(ROOM, bad), false); });
  assert.ok(v.seen(ROOM, A)); assert.ok(v.seen(ROOM, B));
  assert.strictEqual(v.seen(ROOM, 'cccccccccccccccccccccccc'), false);
  assert.ok(v.seen(ROOM, A), 'a known viewer still refreshes at the cap');
  var none = v.list('nobody');
  assert.strictEqual(none.count, 0);
  assert.deepStrictEqual(none.viewers, []);
});

test('routes: the heartbeat follows the watch gate; the list is host-only', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var seen = src.slice(src.indexOf("app.post('/api/embed/seen/:roomId'"), src.indexOf("app.get('/api/embed/viewers/:roomId'"));
  assert.match(seen, /if \(!_whipHostOf\(roomId\)\) return res\.status\(204\)/);
  assert.match(seen, /\(tok && !p\) \|\| \(_isRoomGated\(roomId\) && !p\)\) return res\.status\(403\)/);
  var list = src.slice(src.indexOf("app.get('/api/embed/viewers/:roomId'"));
  list = list.slice(0, list.indexOf('});'));
  assert.match(list, /requireAuth/);
  assert.match(list, /_whipHostOf\(roomId\) !== userId\) return res\.status\(403\)/);
});

test('player helpers: device kind, embedding site, viewer id', async function() {
  var o = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'embed', 'options.js')).href);
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'), 'phone');
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36'), 'phone');
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (Linux; Android 13; SM-X700) Safari/537.36'), 'tablet');
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), 'tablet');
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0), 'desktop');
  assert.strictEqual(o.deviceKind('Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0)'), 'tv');
  assert.strictEqual(o.viaSite('https://blog.example.com/a', 'https://seewhylive.online', true), 'https://blog.example.com');
  assert.strictEqual(o.viaSite('https://seewhylive.online/x', 'https://seewhylive.online', true), null);
  assert.strictEqual(o.viaSite('https://blog.example.com/a', 'https://seewhylive.online', false), null);
  assert.strictEqual(o.viaSite('', 'https://seewhylive.online', true), null);
  var id = o.newViewerId(require('crypto').webcrypto);
  assert.match(id, lv.VIEWER_RE);
  assert.match(o.newViewerId(null), lv.VIEWER_RE);
});

test('share row helpers: tints, durations, hover-card lines', async function() {
  var w = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'watchLink.js')).href);
  assert.strictEqual(w.viewerTint(1), w.viewerTint(7));
  assert.strictEqual(w.watchingFor(42000), 'under a minute');
  assert.strictEqual(w.watchingFor(754000), '12 min');
  assert.strictEqual(w.watchingFor(3960000), '1 h 6 min');
  assert.strictEqual(w.watchingFor(7200000), '2 h');
  assert.deepStrictEqual(w.viewerLines({ watchingMs: 754000, device: 'phone', via: 'blog.example.com' }),
    ['Watching 12 min', 'on a phone', 'embedded on blog.example.com']);
  assert.deepStrictEqual(w.viewerLines({ watchingMs: 0, device: 'x', via: null }),
    ['Watching under a minute', 'on a computer', 'opened the link directly']);
  assert.strictEqual(w.viewerCountText(1), '1 watching');
  assert.strictEqual(w.viewerCountText(4), '4 watching');
});
