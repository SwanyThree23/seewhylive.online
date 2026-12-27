'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawnSync } = require('child_process');
const isoAudio = require('../lib/isoAudio');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const run = (inputs) => new Promise((res) => { const bufs = []; let started = false; isoAudio.stream(inputs, { start: () => { started = true; }, data: (d) => bufs.push(d), end: (err) => res({ err, started, buf: Buffer.concat(bufs) }) }); });

test('file name and ffmpeg arguments', () => {
  assert.strictEqual(isoAudio.audioName('Gus Green take 1'), 'Gus-Green-take-1.ogg');
  const a = isoAudio.args(['x.mkv', 'y.mkv']);
  assert.ok(a.includes('[0:a:0][1:a:0]concat=n=2:v=0:a=1,asetpts=N/SR/TB[a]'));
  assert.strictEqual(a[a.length - 1], 'pipe:1');
});

test('nothing to join, or too many parts', async () => {
  assert.strictEqual((await run([])).err.code, 'none');
  assert.strictEqual((await run(new Array(isoAudio.MAX_INPUTS + 1).fill('x'))).err.code, 'too-many');
});

test('joins a person\'s chunks into one sound file from 0:00', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isoa-'));
  const mk = (name, secs, withAudio, offset) => {
    const out = path.join(dir, name);
    const a = ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=5'].concat(withAudio ? ['-f', 'lavfi', '-i', 'sine=frequency=440'] : [])
      .concat(['-t', String(secs), '-c:v', 'libvpx']).concat(withAudio ? ['-c:a', 'libopus'] : []).concat(offset ? ['-output_ts_offset', String(offset)] : []).concat(['-y', out]);
    assert.strictEqual(spawnSync('ffmpeg', a).status, 0); return out;
  };
  // a chunk with a big timestamp offset (as live RTP leaves them), a silent one, and a normal one
  const parts = [mk('a.mkv', 2, true, 8000), mk('b.mkv', 1, false), mk('c.mkv', 2, true)];
  const r = await run(parts);
  assert.ifError(r.err); assert.ok(r.started);
  assert.strictEqual(r.buf.slice(0, 4).toString(), 'OggS');
  const ogg = path.join(dir, 'out.ogg'); fs.writeFileSync(ogg, r.buf);
  const dur = parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ogg]).stdout.toString());
  assert.ok(dur > 3.5 && dur < 4.5, 'about 4 s of sound, not hours: ' + dur);
  const missing = await run([path.join(dir, 'nope.mkv')]);
  assert.ok(missing.err && !missing.started, 'a missing file is an error before anything is sent');
  assert.strictEqual(isoAudio._running(), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
