'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');
const lib = require('../lib/ingestTranscriber');

const ROOM = 'dddddddd-0000-4000-8000-0000000000aa';
const haveFfmpeg = spawnSync('which', ['ffmpeg']).status === 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('real FFmpeg: a 70 s feed becomes 3 pieces, transcribed in order, files cleaned up', { skip: !haveFfmpeg }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-'));
  const src = path.join(tmp, 'feed.mp3');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=70', '-c:a', 'libmp3lame', src]);
  const got = [];
  const sent = [];
  const t = lib.create({
    spawn, tmpDir: path.join(tmp, 'work'), now: () => 1000, inputUrl: () => src,
    transcribe: async (f) => { sent.push(path.basename(f)); return 'piece ' + sent.length; },
    onText: (room, text, ts) => got.push([room, text, ts]),
  });
  t.sync([ROOM]);
  for (let i = 0; i < 100 && t.active().length; i++) await wait(100);
  assert.deepStrictEqual(sent, ['seg00000.mp3', 'seg00001.mp3', 'seg00002.mp3']);
  assert.deepStrictEqual(got.map((g) => g[2]), [1000, 31000, 61000], 'timestamps from the piece number');
  assert.strictEqual(got[0][0], ROOM);
  assert.strictEqual(fs.existsSync(path.join(tmp, 'work')) && fs.readdirSync(path.join(tmp, 'work')).length, 0, 'nothing left on disk');
});

test('sync starts wanted rooms, stops the rest, and only reads finished pieces while live', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-'));
  const procs = {};
  const sent = [];
  const fakeSpawn = (cmd, args) => {
    const out = args[args.length - 1];
    const ee = new (require('events'))();
    ee.kill = () => setImmediate(() => ee.emit('exit', 0));
    ee.dir = path.dirname(out);
    procs[path.basename(ee.dir)] = ee;
    assert.strictEqual(cmd, 'ffmpeg');
    assert.ok(args.includes('-vn') && args.includes('segment'));
    return ee;
  };
  const t = lib.create({ spawn: fakeSpawn, tmpDir: tmp, inputUrl: (r) => 'rtmp://127.0.0.1:1935/live/' + r,
    transcribe: async (f) => { sent.push(path.basename(f)); return 'hello'; }, onText: () => {} });
  t.sync([ROOM]);
  assert.deepStrictEqual(t.active(), [ROOM]);
  const p = procs[ROOM];
  const big = Buffer.alloc(4096, 1);
  fs.writeFileSync(path.join(p.dir, 'seg00000.mp3'), big);
  fs.writeFileSync(path.join(p.dir, 'seg00001.mp3'), big); // still being written
  await t.drain(ROOM, false);
  assert.deepStrictEqual(sent, ['seg00000.mp3'], 'the newest piece waits');
  t.sync([]);                                   // show ended
  for (let i = 0; i < 50 && t.active().length; i++) await wait(20);
  assert.deepStrictEqual(sent, ['seg00000.mp3', 'seg00001.mp3'], 'final piece read on stop');
  assert.deepStrictEqual(t.active(), []);
});

test('index.js: encoder rooms only, browser lines win, needs the key, lines stay silent', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const block = src.slice(src.indexOf('var ingestTranscriber ='), src.indexOf('}, 15000).unref();'));
  assert.match(block, /ing\.source !== 'encoder'/);
  assert.match(block, /_hostCaptionAt\.get\(id\)/);
  assert.match(block, /process\.env\.TRANSCRIBE_OBS === 'off'/);
  // The server's key, or one the show's crew lent (lib/aiKeyLend.js).
  assert.match(block, /if \(!process\.env\.OPENAI_API_KEY && !aiKeys\.keyFor\(id, 'openai', 'captions'\)\) return;/);
  assert.match(block, /silent: true/);
  assert.match(block, /if \(!rooms\.has\(roomId\)\) return;/);
});

test('captionLog keeps a server-given time, never a future one', () => {
  const log = require('../lib/captionLog').create({ now: () => 5000 });
  log.add('r', { text: 'a', ts: 1000, silent: true });
  log.add('r', { text: 'b', ts: 99999, silent: true });
  assert.deepStrictEqual(log.history('r', { all: true }).lines.map((l) => l.ts), [1000, 5000]);
});
