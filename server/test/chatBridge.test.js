'use strict';
var test = require('node:test');
var assert = require('node:assert');
var EventEmitter = require('events');
var cb = require('../lib/chatBridge');
var overlayFeed = require('../lib/overlayFeed');
var audienceToken = require('../lib/audienceToken');

test('normTwitch / normYouTube accept common forms and reject junk', function() {
  assert.strictEqual(cb.normTwitch('https://www.twitch.tv/SomeOne/videos'), 'someone');
  assert.strictEqual(cb.normTwitch('#chan_1'), 'chan_1');
  assert.strictEqual(cb.normTwitch('bad name!'), null);
  assert.strictEqual(cb.normYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.strictEqual(cb.normYouTube('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.strictEqual(cb.normYouTube('https://www.youtube.com/live/dQw4w9WgXcQ?si=x'), 'dQw4w9WgXcQ');
  assert.strictEqual(cb.normYouTube('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.strictEqual(cb.normYouTube('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
});

test('parseIrcLine reads tags, prefix, command and trailing text', function() {
  var m = cb.parseIrcLine('@badge-info=;color=#1E90FF;display-name=Kay\\sBee;id=abc;tmi-sent-ts=1700000000000 :kay!kay@kay.tmi.twitch.tv PRIVMSG #chan :hello there :)');
  assert.strictEqual(m.command, 'PRIVMSG');
  assert.deepStrictEqual(m.params, ['#chan', 'hello there :)']);
  assert.strictEqual(m.tags['display-name'], 'Kay Bee');
  var ev = cb.twitchEvent(m, 1);
  assert.strictEqual(ev.type, 'chat');
  assert.strictEqual(ev.username, 'Kay Bee');
  assert.strictEqual(ev.message, 'hello there :)');
  assert.strictEqual(ev.color, '#1E90FF');
  assert.strictEqual(ev.extId, 'tw:abc');
});

test('twitchEvent maps bits, subs and raids', function() {
  var bits = cb.twitchEvent(cb.parseIrcLine('@bits=100;display-name=A;id=1 :a!a@a PRIVMSG #c :Cheer100 gg'), 1);
  assert.deepStrictEqual([bits.type, bits.amount, bits.currency], ['tip', 100, 'BITS']);
  var sub = cb.twitchEvent(cb.parseIrcLine('@msg-id=resub;display-name=B;id=2;system-msg=B\\ssubscribed\\sfor\\s3\\smonths :tmi.twitch.tv USERNOTICE #c :love it'), 1);
  assert.strictEqual(sub.type, 'sub');
  assert.strictEqual(sub.message, 'B subscribed for 3 months — love it');
  var raid = cb.twitchEvent(cb.parseIrcLine('@msg-id=raid;display-name=C;id=3;msg-param-viewerCount=42;system-msg=42\\sraiders :tmi.twitch.tv USERNOTICE #c'), 1);
  assert.deepStrictEqual([raid.type, raid.amount], ['raid', 42]);
  assert.strictEqual(cb.twitchEvent(cb.parseIrcLine(':tmi.twitch.tv CLEARCHAT #c :x'), 1), null);
});

test('youtubeEvent maps chat, super chat and members', function() {
  var chat = cb.youtubeEvent({ id: 'm1', snippet: { type: 'textMessageEvent', displayMessage: 'hi', publishedAt: '2026-01-01T00:00:00Z' }, authorDetails: { displayName: 'Yu' } }, 1);
  assert.deepStrictEqual([chat.type, chat.username, chat.message, chat.extId], ['chat', 'Yu', 'hi', 'yt:m1']);
  var sc = cb.youtubeEvent({ id: 'm2', snippet: { type: 'superChatEvent', publishedAt: 'x', superChatDetails: { amountMicros: '5000000', currency: 'USD', userComment: 'nice' } }, authorDetails: { displayName: 'Z' } }, 7);
  assert.deepStrictEqual([sc.type, sc.amount, sc.currency, sc.message, sc.ts], ['tip', 5, 'USD', 'nice', 7]);
  var mem = cb.youtubeEvent({ id: 'm3', snippet: { type: 'newSponsorEvent' }, authorDetails: { displayName: 'M' } }, 1);
  assert.strictEqual(mem.type, 'sub');
});

test('ingestEvent takes our shape and Social Stream Ninja shape, strips HTML', function() {
  var a = cb.ingestEvent({ source: 'Kick', username: 'k1', message: 'yo', id: 9 }, 1000);
  assert.deepStrictEqual([a.source, a.type, a.username, a.message, a.extId], ['kick', 'chat', 'k1', 'yo', 'kick:9']);
  var b = cb.ingestEvent({ type: 'tiktok', chatname: '<b>Tee</b>', chatmessage: 'hi <img src="x" alt="🔥"> <script>x</script>there', hasDonation: '$5.50' }, 1000);
  assert.strictEqual(b.source, 'tiktok');
  assert.strictEqual(b.username, 'Tee');
  assert.strictEqual(b.message, 'hi 🔥 xthere');
  assert.deepStrictEqual([b.type, b.amount, b.currency], ['tip', 5.5, 'USD']);
  assert.strictEqual(cb.ingestEvent({ source: 'kick', message: 'no name' }, 1), null);
  assert.strictEqual(cb.ingestEvent({ source: 'kick', username: 'x' }, 1), null);
  var bad = cb.ingestEvent({ source: '!!', username: 'x', message: 'y' }, 1);
  assert.strictEqual(bad.source, 'relay');
});

test('manager dedupes, rate-limits and counts per source', function() {
  var got = [];
  var t = 0;
  var br = cb.create({ now: function() { return t; }, onEvent: function(r, ev) { got.push(ev); } });
  assert.strictEqual(br.ingest('r1', { source: 'kick', username: 'a', message: 'hi', id: 1 }).delivered, true);
  assert.strictEqual(br.ingest('r1', { source: 'kick', username: 'a', message: 'hi', id: 1 }).delivered, false);
  for (var i = 0; i < 60; i++) br.ingest('r1', { source: 'kick', username: 'a', message: 'm' + i, id: 100 + i });
  assert.strictEqual(got.length, cb.BURST_MAX);
  var s = br.status('r1');
  assert.strictEqual(s.counts.kick, cb.BURST_MAX);
  assert.ok(s.dropped >= 20);
  t = 10000;
  assert.strictEqual(br.ingest('r1', { source: 'kick', username: 'a', message: 'later', id: 999 }).delivered, true);
  assert.strictEqual(br.ingest('r1', { source: 'kick', message: 'x' }).ok, false);
  br.stopAll();
});

function FakeWS() { EventEmitter.call(this); this.sent = []; FakeWS.last = this; var self = this; setImmediate(function() { self.emit('open'); }); }
FakeWS.prototype = Object.create(EventEmitter.prototype);
FakeWS.prototype.send = function(s) { this.sent.push(s); };
FakeWS.prototype.close = function() { this.closed = true; };

test('Twitch connection joins anonymously, answers PING and relays chat', async function() {
  var got = [], statuses = [];
  var br = cb.create({ WebSocket: FakeWS, onEvent: function(r, ev) { got.push(ev); }, onStatus: function(r, s) { statuses.push(s); } });
  var res = br.configure('r2', { twitch: 'twitch.tv/MyChan' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.cfg.twitch, 'mychan');
  await new Promise(function(r) { setImmediate(r); });
  var ws = FakeWS.last;
  assert.ok(ws.sent.indexOf('JOIN #mychan') >= 0);
  assert.ok(ws.sent.some(function(s) { return /^NICK justinfan\d+$/.test(s); }));
  ws.emit('message', ':mychan!mychan@mychan.tmi.twitch.tv JOIN #mychan\r\nPING :tmi.twitch.tv\r\n@display-name=V;id=z1 :v!v@v PRIVMSG #mychan :first!\r\n');
  assert.ok(ws.sent.indexOf('PONG :tmi.twitch.tv') >= 0);
  assert.strictEqual(br.status('r2').twitch.state, 'live');
  assert.strictEqual(got.length, 1);
  assert.strictEqual(got[0].message, 'first!');
  // Same config keeps the same connection; clearing stops it.
  br.configure('r2', { twitch: 'mychan' });
  assert.strictEqual(FakeWS.last, ws);
  br.configure('r2', {});
  assert.strictEqual(ws.closed, true);
  assert.strictEqual(br.isRunning('r2'), false);
  assert.strictEqual(br.configure('r2', { twitch: 'no spaces allowed' }).ok, false);
  br.stopAll();
});

test('YouTube without an API key reports an error state', function() {
  var br = cb.create({ fetch: function() { throw new Error('should not fetch'); } });
  var res = br.configure('r3', { youtube: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(br.status('r3').youtube.state, 'error');
  br.stopAll();
});

function fakeRes() {
  var r = new EventEmitter();
  r.out = ''; r.head = null;
  r.writeHead = function(code, h) { r.head = { code: code, h: h }; };
  r.write = function(s) { r.out += s; return true; };
  r.end = function() { r.ended = true; };
  return r;
}
function events(out) {
  return out.split('\n\n').map(function(b) {
    var ev = /event: (\w+)/.exec(b), d = /data: (.*)/.exec(b);
    return ev && d ? { event: ev[1], data: JSON.parse(d[1]) } : null;
  }).filter(Boolean);
}

test('overlayFeed: backlog + pinned on connect, fan-out, delete, clear, cap', function() {
  var f = overlayFeed.create({ maxClientsPerRoom: 2 });
  f.publish('r', 'chat', { id: 'a', message: 'one' });
  f.publish('r', 'pin', { id: 'a', message: 'one' });
  var req = new EventEmitter(), res = fakeRes();
  assert.strictEqual(f.add('r', req, res), true);
  assert.strictEqual(res.head.h['Content-Type'].indexOf('text/event-stream'), 0);
  var ev = events(res.out);
  assert.strictEqual(ev[0].event, 'hello');
  assert.strictEqual(ev[0].data.chat.length, 1);
  assert.strictEqual(ev[0].data.pinned.id, 'a');
  f.publish('r', 'chat', { id: 'b', message: 'two' });
  f.remove('r', 'a');
  f.publish('r', 'alert', { kind: 'tip' });
  f.publish('r', 'clear', {});
  var names = events(res.out).map(function(e) { return e.event; });
  assert.deepStrictEqual(names, ['hello', 'chat', 'delete', 'alert', 'clear']);
  assert.strictEqual(f.add('r', new EventEmitter(), fakeRes()), true);
  assert.strictEqual(f.add('r', new EventEmitter(), fakeRes()), false);
  assert.strictEqual(f.count('r'), 2);
  req.emit('close');
  assert.strictEqual(f.count('r'), 1);
  f.closeRoom('r');
  assert.strictEqual(f.count('r'), 0);
  for (var i = 0; i < 40; i++) f.publish('r2', 'chat', { id: 'm' + i });
  var res2 = fakeRes();
  f.add('r2', new EventEmitter(), res2);
  assert.strictEqual(events(res2.out)[0].data.chat.length, 30);
});

test('audienceToken purposes never accept each other\'s tokens; embed stays compatible', function() {
  var embedA = audienceToken.create('s3cret');
  var embedB = audienceToken.create('s3cret', 'embed');
  var overlay = audienceToken.create('s3cret', 'overlay');
  var chatin = audienceToken.create('s3cret', 'chatin');
  var t = embedA.sign('room1').token;
  assert.ok(embedB.verify(t, 'room1'));
  assert.strictEqual(overlay.verify(t, 'room1'), null);
  var o = overlay.sign('room1').token;
  assert.ok(overlay.verify(o, 'room1'));
  assert.strictEqual(chatin.verify(o, 'room1'), null);
  assert.strictEqual(overlay.verify(o, 'room2'), null);
  assert.throws(function() { audienceToken.create('s3cret', 'Bad Purpose'); });
});

test('nativeAlert builds overlay alerts for SeeWhy events', function() {
  var a = overlayFeed.nativeAlert({ id: 'g1', kind: 'gift', username: 'Fan\u0007', amountCents: 199, message: '🌹 Rose', ts: 5 });
  assert.deepStrictEqual(a, { id: 'g1', kind: 'gift', source: 'seewhy', username: 'Fan', message: '🌹 Rose', amount: 1.99, currency: 'USD', ts: 5 });
  var t = overlayFeed.nativeAlert({ kind: 'tip', username: 'V', amountCents: 500, message: 'hi', detail: 'Voice Super Chat', tts: true });
  assert.strictEqual(t.detail, 'Voice Super Chat');
  assert.strictEqual(t.tts, true);
  assert.ok(t.id && t.ts);
  var f = overlayFeed.nativeAlert({ kind: 'follow', username: 'New' });
  assert.deepStrictEqual([f.amount, f.currency, f.message], [0, null, '']);
  assert.strictEqual(overlayFeed.nativeAlert({ kind: 'raid', username: 'x' }), null);
  assert.strictEqual(overlayFeed.nativeAlert({ kind: 'tip', username: '  ' }), null);
});

test('alert hooks are wired at every native money/follow event', function() {
  var fs = require('fs'), path = require('path');
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  ["emit('gift-received'", "emit('super-chat',", "emit('super-chat:tts'", "emit('creator-followed'"].forEach(function(ev) {
    var i = src.indexOf(ev);
    assert.ok(i > 0, ev);
    var near = src.slice(i - 400, i + 400);
    assert.ok(/_overlayAlert\(roomId/.test(near), 'no overlay alert near ' + ev);
  });
  // One: the paid-subscription webhook (_announceCreatorSubscription).
  assert.strictEqual((src.match(/_overlayAlert\(roomId, \{ kind: 'sub'/g) || []).length, 1);
  var pt = fs.readFileSync(path.join(__dirname, '..', 'routes', 'panelTips.js'), 'utf8');
  assert.ok(/feed\.publish\(tipData\.streamId, 'alert'/.test(pt));
});
