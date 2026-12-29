'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

let hasFfmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) { hasFfmpeg = false; }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-'));
function media() {
  const mp3 = path.join(tmp, 'tone.mp3'), png = path.join(tmp, 'p.png');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=1', '-c:a', 'libmp3lame', mp3]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=256x256', '-frames:v', '1', png]);
  return { mp3: fs.readFileSync(mp3), png: fs.readFileSync(png) };
}
function dur(f) { return parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f]).toString()); }

function setup(opts) {
  const db = new Database(':memory:');
  const remix = require('../lib/showRemix').create({ db, dataDir: tmp, logger: { info() {}, warn() {} }, music: async () => opts.m.mp3 });
  const plans = require('../lib/videoPlan').create({ db, remix });
  const calls = { tts: 0, draw: 0 };
  const r = require('../lib/videoRender').create({ db, plans, remix, dir: path.join(tmp, 'vm-' + Math.random()), logger: { info() {}, warn() {} },
    tts: opts.tts === false ? null : async () => { calls.tts++; return opts.m.mp3; },
    draw: async () => { calls.draw++; return opts.m.png; }, picturesPerDay: () => opts.pics || 0,
    songPath: (u, id) => remix.audioPath(u, id) });
  const id = 'plan-' + Math.random();
  db.prepare("INSERT INTO show_remixes (id, transcript_id, host_user_id, kind, output, created_at) VALUES (?, 'studio', 'u1', 'videoplan', ?, ?)").run(id, JSON.stringify({ title: 'T',
    lines: [{ text: 'Every tire has a date code.', shot: 'film', what: 'hands on a tire' }, { text: 'A warehouse full of tires.', shot: 'ai', what: 'dusty warehouse' }, { text: 'Check yours today.', shot: 'text', what: '' }] }), Date.now());
  return { db, r, remix, calls, planId: id };
}

test('makes an MP4: voice per line, AI picture when allowed, song underneath; owner-only', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m, pics: 3 });
  const song = await s.remix.studioSong('u1', { title: 'Song', style: 'lofi' });
  assert.throws(() => s.r.start('u2', s.planId, {}), /Not found/);
  const job = s.r.start('u1', s.planId, { voice: 'nova', pictures: true, songId: song.id });
  assert.throws(() => s.r.start('u1', s.planId, {}), /already being made/);
  await s.r.idle();
  const v = s.r.list('u1')[0];
  assert.strictEqual(v.status, 'done', v.error); assert.ok(v.hasVideo);
  assert.strictEqual(s.calls.tts, 3); assert.strictEqual(s.calls.draw, 1);
  const f = s.r.videoPath('u1', job.id); assert.ok(dur(f) > 2.5, 'duration ' + dur(f));
  assert.throws(() => s.r.videoPath('u2', job.id), /Not found/);
  s.r.remove('u1', job.id); assert.strictEqual(s.r.list('u1').length, 0);
});

test('no voice: text and music only; no pictures without the plan; daily cap', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m, tts: false, pics: 0 });
  assert.throws(() => s.r.start('u1', s.planId, { voice: 'nova' }), /No voice/);
  const job = s.r.start('u1', s.planId, { voice: 'none', pictures: true });
  assert.strictEqual(job.pictures, false);
  await s.r.idle();
  assert.strictEqual(s.r.list('u1')[0].status, 'done'); assert.strictEqual(s.calls.draw, 0);
  assert.ok(dur(s.r.videoPath('u1', job.id)) >= 7);
  for (let i = 0; i < 4; i++) { const j = s.r.start('u1', s.planId, { voice: 'none' }); s.r.remove('u1', j.id); }
  assert.throws(() => s.r.start('u1', s.planId, { voice: 'none' }), /5 videos a day/);
});

test('pause between steps, resume reuses finished lines', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m });
  let slow; const gate = new Promise((res) => { slow = res; });
  let first = true;
  const orig = m.mp3;
  s.r = require('../lib/videoRender').create({ db: s.db, plans: require('../lib/videoPlan').create({ db: s.db, remix: s.remix }), remix: s.remix, dir: path.join(tmp, 'vp-' + Math.random()), logger: { info() {}, warn() {} },
    tts: async () => { s.calls.tts++; if (first) { first = false; await gate; } return orig; }, picturesPerDay: () => 0 });
  const job = s.r.start('u1', s.planId, { voice: 'nova' });
  await new Promise((res) => setTimeout(res, 50));
  s.r.pause('u1', job.id); slow();
  await s.r.idle();
  assert.strictEqual(s.r.list('u1')[0].status, 'paused'); assert.strictEqual(s.calls.tts, 1);
  s.r.resume('u1', job.id); await s.r.idle();
  assert.strictEqual(s.r.list('u1')[0].status, 'done'); assert.strictEqual(s.calls.tts, 3, 'line 1 not voiced again');
});

test('swap in my own photo and clip: checked, owner-only, used in the video, gone with the plan', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m, tts: false, pics: 0 });
  const clip = path.join(tmp, 'clip.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=1:r=30', '-pix_fmt', 'yuv420p', clip]);
  const put = async (user, type, bytes) => {
    const info = s.r.mediaCheck(user, s.planId, type, bytes.length);
    const f = path.join(tmp, 'up-' + Math.random()); fs.writeFileSync(f, bytes);
    return s.r.mediaAdd(user, s.planId, info, f);
  };
  assert.throws(() => s.r.mediaCheck('u2', s.planId, 'image/png', 10), /Not found/);
  assert.throws(() => s.r.mediaCheck('u1', s.planId, 'application/pdf', 10), /JPG, PNG/);
  assert.throws(() => s.r.mediaCheck('u1', s.planId, 'image/png', 16 * 1024 * 1024), /15 MB/);
  await assert.rejects(put('u1', 'image/png', Buffer.from('not really a picture')), /isn’t a photo/);
  const photo = await put('u1', 'image/png', m.png);
  const vid = await put('u1', 'video/mp4', fs.readFileSync(clip));
  assert.strictEqual(vid.kind, 'video'); assert.ok(vid.seconds > 0.5);
  assert.ok(fs.existsSync(s.r.mediaPath('u1', vid.id, true).file), 'preview made');
  assert.throws(() => s.r.mediaPath('u2', photo.id), /Not found/);
  assert.strictEqual(s.r.mediaList('u1', s.planId).length, 2);

  const plans = require('../lib/videoPlan').create({ db: s.db, remix: s.remix });
  const p = plans.save('u1', s.planId, { lines: [
    { text: 'Every tire has a date code.', shot: 'film', what: 'hands on a tire', media: vid.id },
    { text: 'A warehouse full of tires.', shot: 'ai', what: 'dusty warehouse', realistic: true, media: photo.id },
    { text: 'Check yours today.', shot: 'text', what: '', media: 'not-an-id' }] });
  assert.strictEqual(p.lines[0].media, vid.id); assert.strictEqual(p.lines[2].media, undefined);
  assert.strictEqual(p.disclosure.needed, false, 'own photo replaces the realistic AI picture');
  const job = s.r.start('u1', s.planId, { voice: 'none', shape: 'wide' });
  await s.r.idle();
  const v = s.r.list('u1')[0]; assert.strictEqual(v.status, 'done', v.error);
  assert.ok(dur(s.r.videoPath('u1', job.id)) >= 7);

  s.r.purgePlan('u1', s.planId);
  assert.strictEqual(s.r.mediaList('u1', s.planId).length, 0);
});

test('quality and snappy pacing: 720p frame, shorter video with tight lines', { skip: !hasFfmpeg }, async () => {
  assert.deepStrictEqual(require('../lib/videoRender').frame('vertical', '720'), [720, 1280]);
  assert.deepStrictEqual(require('../lib/videoRender').frame('wide', '480'), [854, 480]);
  const m = media(); const s = setup({ m, tts: false, pics: 0 });
  const a = s.r.start('u1', s.planId, { voice: 'none', quality: '720' }); await s.r.idle();
  const b = s.r.start('u1', s.planId, { voice: 'none', quality: '480', pacing: 'snappy' }); await s.r.idle();
  assert.strictEqual(s.r.list('u1').find((j) => j.id === b.id).pacing, 'snappy');
  const fa = s.r.videoPath('u1', a.id), fb = s.r.videoPath('u1', b.id);
  const wh = (f) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim();
  assert.strictEqual(wh(fa), '720,1280'); assert.strictEqual(wh(fb), '480,854');
  assert.ok(dur(fb) < dur(fa) - 1, 'snappy is shorter: ' + dur(fb) + ' vs ' + dur(fa));
});

test('still ad: a picture in each shape, own photo used, owner-only, gone with the plan', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m, tts: false, pics: 0 });
  const wh = (f) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim();
  const card = await s.r.poster('u1', s.planId, 'square');
  assert.strictEqual(wh(card), '1080,1080');
  assert.strictEqual(wh(await s.r.poster('u1', s.planId, 'story')), '1080,1920');
  assert.strictEqual(wh(await s.r.poster('u1', s.planId, 'portrait')), '1080,1350');
  await assert.rejects(s.r.poster('u2', s.planId, 'square'), /Not found/);
  // With the creator's own photo on a line, the picture is built on it (more colour than the plain card).
  const info = s.r.mediaCheck('u1', s.planId, 'image/png', m.png.length);
  const f = path.join(tmp, 'up-poster'); fs.writeFileSync(f, m.png);
  const photo = await s.r.mediaAdd('u1', s.planId, info, f);
  const plans = require('../lib/videoPlan').create({ db: s.db, remix: s.remix });
  const lines = plans.own('u1', s.planId); const p = JSON.parse(lines.output);
  plans.save('u1', s.planId, { lines: p.lines.map((l, i) => Object.assign({}, l, i === 0 ? { media: photo.id } : {})) });
  // The test photo is solid red: the middle of the picture should be red.
  const mid = (f) => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-vf', 'crop=4:4:538:600,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const before = mid(card);
  const withPhoto = await s.r.poster('u1', s.planId, 'square');
  const px = mid(withPhoto);
  assert.ok(px[0] > 180 && px[1] < 80 && px[2] < 80, 'own photo used: ' + [...px]);
  assert.ok(!(before[0] > 180 && before[1] < 80), 'plain card is not red');
  s.r.purgePlan('u1', s.planId); await new Promise((r) => setTimeout(r, 200));
  assert.ok(!fs.existsSync(withPhoto), 'removed with the plan');
});

test('carousel: cover, a slide per point, call to action last, owner-only, gone with the plan', { skip: !hasFfmpeg }, async () => {
  const m = media(); const s = setup({ m, tts: false, pics: 0 });
  const wh = (f) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim();
  const plans = require('../lib/videoPlan').create({ db: s.db, remix: s.remix });
  const p = JSON.parse(plans.own('u1', s.planId).output);
  const out = await s.r.carousel('u1', s.planId, 'portrait');
  assert.ok(out.count >= 2 && out.count <= 10, 'count ' + out.count);
  assert.strictEqual(out.shape, 'portrait');
  for (let i = 1; i <= out.count; i++) assert.strictEqual(wh(s.r.slidePath('u1', s.planId, i)), '1080,1350');
  assert.throws(() => s.r.slidePath('u1', s.planId, out.count + 1), /Make the slides first|Not found/);
  assert.throws(() => s.r.slidePath('u2', s.planId, 1), /Not found/);
  assert.throws(() => s.r.slidePath('u1', s.planId, '../x'), /Not found/);
  // Never more than 10, however long the script.
  const many = Array.from({ length: 16 }, (_, i) => ({ text: 'Point number ' + (i + 1), shot: 'text' }));
  plans.save('u1', s.planId, { lines: many });
  const big = await s.r.carousel('u1', s.planId, 'square');
  assert.strictEqual(big.count, 10);
  assert.strictEqual(wh(s.r.slidePath('u1', s.planId, 10)), '1080,1080');
  const f1 = s.r.slidePath('u1', s.planId, 1);
  s.r.purgePlan('u1', s.planId); await new Promise((r) => setTimeout(r, 200));
  assert.ok(!fs.existsSync(f1), 'removed with the plan');
  void p;
});
