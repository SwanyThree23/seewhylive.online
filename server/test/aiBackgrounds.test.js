'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const url = require('url');
const ai = require('../lib/aiBackgrounds');
const roomState = require('../lib/roomState');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aibg-'));

test('buildPrompt wraps the host\'s words in backdrop guard rails', () => {
  const p = ai.buildPrompt('  a rooftop\u0000 at sunset ', 'cozy');
  assert.match(p, /^A wide 16:9 background image for a live video stream set: a rooftop at sunset\./);
  assert.match(p, /Style: warm, cozy, evening light\./);
  assert.match(p, /No text, no letters, no logos, no watermarks, no people or faces\./);
  assert.ok(!/Style:/.test(ai.buildPrompt('x y z', 'made-up')));
  assert.strictEqual(ai.cleanPrompt('a'.repeat(400)).length, 300);
});

test('make saves a PNG under an unguessable id, lists it, serves only real ids', async () => {
  const dir = tmp();
  let asked = '';
  const store = ai.create({ dir, generate: async (p) => { asked = p; return PNG; } });
  const r = await store.make('u1', 'neon city', 'neon');
  assert.ok(r.ok);
  assert.match(r.id, ai.ID_RE);
  assert.strictEqual(r.url, '/api/ai-backgrounds/' + r.id + '.png');
  assert.match(asked, /neon city/);
  assert.ok(fs.existsSync(path.join(dir, r.id + '.png')));
  assert.strictEqual(store.fileFor(r.id), path.join(dir, r.id + '.png'));
  assert.strictEqual(store.fileFor('../index'), null);
  assert.strictEqual(store.fileFor('ai-0000000000000000'), null);
  assert.deepStrictEqual(store.list('u1').map((x) => x.id), [r.id]);
  assert.deepStrictEqual(store.list('u2'), []);
  // survives a restart
  const again = ai.create({ dir, generate: async () => PNG });
  assert.strictEqual(again.list('u1')[0].prompt, 'neon city');
});

test('limits: hourly, daily, one at a time; failures are not counted', async () => {
  let t = 0;
  const store = ai.create({ dir: tmp(), generate: async () => PNG, now: () => t, perHour: 2, perDay: 3 });
  assert.ok((await store.make('u', 'one two')).ok);
  assert.ok((await store.make('u', 'one two')).ok);
  const h = await store.make('u', 'one two');
  assert.strictEqual(h.status, 429); assert.match(h.error, /an hour/);
  t += 3601e3;
  assert.ok((await store.make('u', 'one two')).ok);
  t += 3601e3;
  const d = await store.make('u', 'one two');
  assert.strictEqual(d.status, 429); assert.match(d.error, /a day/);
  assert.ok((await store.make('other', 'one two')).ok, 'per person');

  let release;
  const slow = ai.create({ dir: tmp(), generate: () => new Promise((res) => { release = () => res(PNG); }) });
  const first = slow.make('u', 'slow one');
  const second = await slow.make('u', 'slow two');
  assert.strictEqual(second.status, 429); assert.match(second.error, /One at a time/);
  release(); assert.ok((await first).ok);
});

test('errors map to plain messages and write nothing', async () => {
  const dir = tmp();
  const mk = (err) => ai.create({ dir, generate: async () => { throw err; } });
  assert.strictEqual((await mk(Object.assign(new Error('x'), { code: 'moderation_blocked' })).make('u', 'bad thing')).status, 400);
  assert.strictEqual((await mk(Object.assign(new Error('x'), { code: 'no_key' })).make('u', 'a thing')).status, 503);
  assert.strictEqual((await mk(new Error('boom')).make('u', 'a thing')).status, 502);
  const junk = ai.create({ dir, generate: async () => Buffer.from('<html>not a png</html>'.repeat(10)) });
  assert.strictEqual((await junk.make('u', 'a thing')).status, 502);
  assert.strictEqual((await junk.make('u', 'ab')).status, 400, 'too short');
  assert.deepStrictEqual(fs.readdirSync(dir), []);
});

test('room state accepts AI ids; frontend renders them as images', async () => {
  const rs = roomState.create();
  assert.ok(rs.patch('r', 'stageBg', 'ai-0123456789abcdef', undefined, { role: 'host' }).ok);
  assert.strictEqual(rs.patch('r', 'stageBg', 'ai-12345', undefined, { role: 'host' }).error, 'invalid');
  const b = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'backgrounds.js')).href);
  const spec = b.bgById('ai-0123456789abcdef');
  assert.strictEqual(spec.style, 'image');
  assert.strictEqual(b.styleFor(spec).backgroundImage, 'url("/api/ai-backgrounds/ai-0123456789abcdef.png")');
  assert.strictEqual(b.paint({}, spec, 10, 10), false, 'no Image in node: caller falls back');
  const sc = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'scenes.js')).href);
  assert.strictEqual(sc.sanitizeScene({ bg: 'ai-0123456789abcdef' }).bg, 'ai-0123456789abcdef');
});

test('routes: mounted; images public with long cache; making needs a 21+ broadcaster', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.use\('\/api\/ai-backgrounds', require\('\.\/aiBackgroundRoutes'\)\)/);
  const r = fs.readFileSync(path.join(__dirname, '..', 'aiBackgroundRoutes.js'), 'utf8');
  assert.match(r, /router\.post\('\/', requireAuth, noStore, makeLimit/);
  assert.match(r, /canBroadcast/);
  assert.match(r, /\^\(ai-\[a-f0-9\]\{16\}\)\\\.png\$/);
  assert.match(r, /immutable/);
  assert.ok(!/console\.log|prompt\)\s*;?\s*\/\/ log/.test(r), 'prompts are not logged');
});
