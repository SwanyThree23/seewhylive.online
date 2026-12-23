'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const d = require('../lib/dictation');

test('tidy: fillers, stutters and spacing removed; real words kept', () => {
  assert.strictEqual(d.tidy('um so I I think, uh, the the show is great'), 'So I think the show is great');
  assert.strictEqual(d.tidy('Hmm. we should, you know, go live at nine um.'), 'We should go live at nine.');
  assert.strictEqual(d.tidy('Do you know what time it is?'), 'Do you know what time it is?');
  assert.strictEqual(d.tidy('umbrella and uhuru and ermine stay'), 'Umbrella and uhuru and ermine stay');
  assert.strictEqual(d.tidy('  uh  '), '');
  assert.strictEqual(d.tidy('the next show is, uh, on Friday'), 'The next show is on Friday');
});

test('dictate: type, size, daily cap, raw mode, off without a key', async () => {
  const calls = [];
  const v = d.create({ transcribe: async (buf, mime, ext, lang) => { calls.push([buf.length, mime, ext, lang]); return 'um hello there'; }, dailyLimit: 2 });
  const audio = Buffer.alloc(2000, 1);
  assert.deepStrictEqual(await v.dictate('u', audio, 'audio/webm;codecs=opus', { lang: 'en' }), { text: 'Hello there' });
  assert.deepStrictEqual(calls[0], [2000, 'audio/webm', 'webm', 'en']);
  assert.deepStrictEqual(await v.dictate('u', audio, 'audio/mp4', { raw: true, lang: '../x' }), { text: 'um hello there' });
  assert.strictEqual(calls[1][3], '', 'bad language codes are dropped');
  await assert.rejects(v.dictate('u', audio, 'audio/webm'), (e) => e.status === 429);
  await assert.rejects(v.dictate('w', audio, 'text/html'), (e) => e.status === 415);
  await assert.rejects(v.dictate('w', Buffer.alloc(10), 'audio/webm'), (e) => e.status === 400);
  await assert.rejects(v.dictate('w', Buffer.alloc(d.MAX_BYTES + 1), 'audio/webm'), (e) => e.status === 413);
  await assert.rejects(d.create({}).dictate('w', audio, 'audio/webm'), (e) => e.status === 503);
});

test('wiring: signed-in only, audio body limit, no text logged', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.post\('\/api\/voice\/dictate', requireAuth,/);
  assert.match(idx, /express\.raw\(\{ type: \['audio\/\*'\], limit: require\('\.\/lib\/dictation'\)\.MAX_BYTES/);
  const lib = fs.readFileSync(path.join(__dirname, '..', 'lib', 'dictation.js'), 'utf8');
  assert.ok(!/logger|console\./.test(lib), 'dictated text is never logged');
});
