'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const looks = require('../lib/clipLooks');

const hasFfmpeg = !!cp.spawnSync('ffmpeg', ['-version']).stdout;

test('looks list, validation and safe arguments', async () => {
  assert.deepStrictEqual(looks.list().map((l) => l.id), ['comic', 'sketch', 'noir', 'vhs', 'neon', 'painted']);
  assert.strictEqual(looks.isLook('toString'), false);
  assert.strictEqual(looks.isLook('../x'), false);
  await assert.rejects(looks.render('a', 'b', 'nope'), /Pick a look/);
  const a = looks.args('/in.mp4', '/out.mp4', 'noir');
  assert.strictEqual(a[a.indexOf('-t') + 1], '90');
  assert.match(a[a.indexOf('-vf') + 1], /min\(720,ih\)/);
});

test('every look renders a real clip with FFmpeg, keeps audio, caps height', { skip: !hasFfmpeg, timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-'));
  const src = path.join(dir, 'src.mp4');
  cp.spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x960:rate=25:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', src]);
  for (const l of looks.list()) {
    const out = path.join(dir, l.id + '.mp4');
    await looks.render(src, out, l.id);
    const probe = JSON.parse(cp.spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,height', '-of', 'json', out]).stdout.toString());
    const v = probe.streams.find((s) => s.codec_type === 'video');
    assert.ok(v && v.height === 720, l.id + ': video at 720p');
    assert.ok(probe.streams.some((s) => s.codec_type === 'audio'), l.id + ': audio kept');
  }
});

test('wiring: the look endpoint checks who may use the clip', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const i = idx.indexOf("app.post('/api/clips/:clipId/look'");
  assert.ok(i > 0);
  const body = idx.slice(i, i + 1500);
  assert.match(body, /requireAuth/);
  assert.match(body, /row\.user_id !== uid && !_callerHostsRoom\(req, row\.room_id\)/);
  assert.match(body, /clipLooks\.isLook\(look\)/);
});

test('wiring: the looks list is registered before /api/clips/:roomId', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.ok(idx.indexOf("app.get('/api/clips/looks'") < idx.indexOf("app.get('/api/clips/:roomId'"));
});
