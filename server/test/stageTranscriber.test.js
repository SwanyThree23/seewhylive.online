'use strict';
// Whole-stage AI transcript: lib/stageTranscriber.js, its consent wiring in
// index.js and captionLog speaker removal. (A real mediasoup + FFmpeg run was
// done by hand; here FFmpeg and the media server are stand-ins.)
var test = require('node:test');
var assert = require('node:assert');
var EventEmitter = require('events');
var fs = require('fs');
var os = require('os');
var path = require('path');
var stLib = require('../lib/stageTranscriber');

function setup(producers) {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stx-'));
  var procs = []; var texts = []; var calls = [];
  var stx = stLib.create({
    mediasoup: { getRoomProducers: function(roomId) { return (producers[roomId] || []); }, getOrCreateRouter: async function() { return {}; } },
    rtp: {
      freePortPair: async function() { return 50000; }, releasePorts: function() {},
      plainConsumer: async function(router, pid) { return { transport: { close: function() {} }, consumer: { id: 'c-' + pid, resume: function() { return Promise.resolve(); }, close: function() {} } }; },
      buildSdp: function() { return 'v=0'; },
    },
    spawn: function(cmd, args) { var p = new EventEmitter(); p.args = args; p.kill = function() { setImmediate(function() { p.emit('exit'); }); }; procs.push(p); return p; },
    transcribe: async function(f) { calls.push(path.basename(f)); return 'hello from ' + path.basename(f); },
    onText: function(roomId, sp, name, text) { texts.push({ roomId: roomId, sp: sp, name: name, text: text }); },
    tmpDir: tmp, logger: { info: function() {}, warn: function() {} },
  });
  return { stx: stx, tmp: tmp, procs: procs, texts: texts, calls: calls };
}
function tick(ms) { return new Promise(function(r) { setTimeout(r, ms || 20); }); }
function piece(dir, n) { fs.writeFileSync(path.join(dir, 'seg' + String(n).padStart(5, '0') + '.mp3'), Buffer.alloc(4096, 1)); }

test('taps only wanted speakers who have a mic, labels lines with their name, deletes pieces', async function() {
  var s = setup({ r1: [{ producerId: 'p1', guestId: 'g1', kind: 'audio', appData: {} }, { producerId: 'scr', guestId: 'g2', kind: 'audio', appData: { source: 'screen' } }] });
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }, { roomId: 'r1', speakerId: 'g2', name: 'Lee' }]);
  await tick();
  assert.strictEqual(s.procs.length, 1, 'screen-share audio is never transcribed');
  assert.ok(s.procs[0].args.indexOf('-protocol_whitelist') !== -1);
  assert.ok(s.procs[0].args.join(' ').indexOf('silenceremove=start_periods=1') !== -1, 'silence trimmed');
  var dir = path.join(s.tmp, 'r1', 'g1');
  piece(dir, 0); piece(dir, 1);
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]);
  await tick();
  assert.deepStrictEqual(s.calls, ['seg00000.mp3'], 'the piece still being written waits');
  assert.deepStrictEqual([s.texts[0].name, s.texts[0].sp], ['Sam', 'g1']);
  assert.ok(!fs.existsSync(path.join(dir, 'seg00000.mp3')), 'read pieces are deleted');
  assert.deepStrictEqual(s.stx.active('r1'), [{ speakerId: 'g1', name: 'Sam' }]);
});

test('withdrawing consent stops at once and unread audio is thrown away, not read', async function() {
  var s = setup({ r1: [{ producerId: 'p1', guestId: 'g1', kind: 'audio', appData: {} }] });
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]);
  await tick();
  var dir = path.join(s.tmp, 'r1', 'g1');
  piece(dir, 0); piece(dir, 1); piece(dir, 2);
  s.stx.withdraw('r1', 'g1');
  await tick(60);
  assert.deepStrictEqual(s.calls, [], 'nothing transcribed after withdrawal');
  assert.strictEqual(s.texts.length, 0);
  assert.strictEqual(s.stx.active().length, 0);
  assert.ok(!fs.existsSync(dir), 'temp audio removed');
});

test('turning it off reads what is left; a new mic restarts the tap', async function() {
  var prods = { r1: [{ producerId: 'p1', guestId: 'g1', kind: 'audio', appData: {} }] };
  var s = setup(prods);
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]);
  await tick();
  piece(path.join(s.tmp, 'r1', 'g1'), 0);
  s.stx.sync([]);
  await tick(60);
  assert.deepStrictEqual(s.calls, ['seg00000.mp3'], 'last piece read when stopped normally');
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]);
  await tick();
  prods.r1 = [{ producerId: 'p2', guestId: 'g1', kind: 'audio', appData: {} }];
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]); // old tap stops
  await tick(60);
  s.stx.sync([{ roomId: 'r1', speakerId: 'g1', name: 'Sam' }]); // new one starts
  await tick();
  assert.strictEqual(s.procs.length, 3);
});

test('limits: bad ids ignored, at most 8 speakers per room', async function() {
  var prods = { r1: [] };
  var want = [];
  for (var i = 0; i < 10; i++) { prods.r1.push({ producerId: 'p' + i, guestId: 'g' + i, kind: 'audio', appData: {} }); want.push({ roomId: 'r1', speakerId: 'g' + i, name: 'G' + i }); }
  want.push({ roomId: '../etc', speakerId: 'g1' }, { roomId: 'r1', speakerId: 'a/b' });
  var s = setup(prods);
  s.stx.sync(want);
  await tick();
  assert.strictEqual(s.procs.length, stLib.MAX_PER_ROOM);
});

test('captionLog: speaker lines can be removed, others kept', function() {
  var log = require('../lib/captionLog').create();
  log.add('r1', { text: 'Sam: hi', silent: true, speaker: 'g1' });
  log.add('r1', { text: 'host line' });
  log.add('r1', { text: 'Sam: bye', silent: true, speaker: 'g1' });
  assert.strictEqual(log.dropSpeaker('r1', 'g1'), 2);
  assert.deepStrictEqual(log.history('r1', { all: true }).lines.map(function(l) { return l.text; }), ['host line']);
  assert.strictEqual(log.dropSpeaker('r1', ''), 0);
});

test('index.js: host-only switch, consent enforced server-side, withdrawal removes lines', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var set = idx.slice(idx.indexOf("socket.on('stage-transcribe:set'"), idx.indexOf("socket.on('stage-transcribe:state'"));
  assert.match(set, /if \(socket\.data\.role !== 'host'\) return done\(\{ ok: false/);
  assert.match(set, /aiKeys\.available\(roomId, 'openai', 'captions'\)/);
  var consent = idx.slice(idx.indexOf("socket.on('stage-transcribe:consent'"), idx.indexOf("socket.on('aura-cohost:set'"));
  assert.match(consent, /gid\.indexOf\('anon'\) === 0/, 'signed-in people only');
  assert.match(consent, /stageTranscriber\.withdraw\(roomId, gid\)/);
  assert.match(consent, /captionLog\.dropSpeaker\(roomId, gid\)/);
  // Only people who said yes are tapped, and lines are re-checked on arrival.
  assert.match(idx, /if \(!gid \|\| seen\[gid\] \|\| !ok\.has\(gid\)\) return;/);
  assert.match(idx, /if \(!room \|\| !room\.stageTranscribe \|\| !_stageTxOk\(room\)\.has\(String\(speakerId\)\)\) return;/);
  assert.match(idx, /speaker: String\(speakerId\)/);
});

test('"Always on for my shows": saved per host, anonymous refused, removed with the account', function() {
  var Database = require('better-sqlite3');
  var pref = require('../lib/stageTxPref').create({ db: new Database(':memory:') });
  assert.strictEqual(pref.get('host-1'), false);
  assert.strictEqual(pref.set('host-1', true), true);
  assert.strictEqual(pref.get('host-1'), true);
  assert.strictEqual(pref.set('anon-123', true), false);
  assert.strictEqual(pref.set('../x', true), false);
  pref.set('host-1', false);
  assert.strictEqual(pref.get('host-1'), false);
  pref.set('host-2', true); pref.purgeUser('host-2');
  assert.strictEqual(pref.get('host-2'), false);
});

test('index.js: always-on starts once per show for the host only; guests are still asked', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var auto = idx.slice(idx.indexOf('"Always on for my shows": start it by itself'), idx.indexOf("if (!room || !room.stageTranscribe || !room.guests) return;"));
  assert.match(auto, /room\.stageTranscribe === undefined/, 'a host who switched it off this show stays off');
  assert.match(auto, /g\.role !== 'host'/);
  assert.match(auto, /_stageTxOk\(room\)\.set\(String\(g\.guestId\)/, 'only the host is added');
  assert.strictEqual((auto.match(/_stageTxOk\(room\)\.set/g) || []).length, 1);
  assert.match(idx, /app\.get\('\/api\/me\/stage-transcript', requireAuth,/);
  assert.match(idx, /app\.put\('\/api\/me\/stage-transcript', requireAuth,/);
  assert.match(idx, /stageTxPref\.purgeUser\(uid\)/);
});
