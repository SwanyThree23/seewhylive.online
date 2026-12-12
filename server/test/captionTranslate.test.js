'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const url = require('url');
const ct = require('../lib/captionTranslate');

const line = (text, lang) => ({ ts: 1000, text, lang: lang || 'en-US' });

test('one translation per language, sent to everyone who wants it', async () => {
  const calls = [];
  const t = ct.create({ translate: async (text, l) => { calls.push(l); return { translated: '[' + l + '] ' + text }; } });
  const out = await t.forLine('r', line('hello'), { ES: ['a', 'b', 'c'], FR: ['d'], 'EN-US': ['e'] });
  assert.deepStrictEqual(calls.sort(), ['ES', 'FR'], 'English speaker: no EN call; one call per language');
  const es = out.find((o) => o.lang === 'ES');
  assert.deepStrictEqual(es.ids, ['a', 'b', 'c']);
  assert.strictEqual(es.tr, '[ES] hello');
});

test('caps: languages per line and characters per room per hour', async () => {
  let t0 = 0;
  const calls = [];
  const t = ct.create({ translate: async (text, l) => { calls.push(l); return { translated: l + text }; }, now: () => t0, maxLangs: 2, hourlyChars: 25 });
  await t.forLine('r', line('0123456789'), { ES: ['a', 'b', 'c'], FR: ['d', 'e'], DE: ['f'] });
  assert.deepStrictEqual(calls, ['ES', 'FR'], 'most-wanted languages first, capped');
  const more = await t.forLine('r', line('0123456789'), { ES: ['a'] });
  assert.deepStrictEqual(more, [], 'hourly budget spent');
  assert.strictEqual((await t.forLine('other', line('0123456789'), { ES: ['x'] })).length, 1, 'per room');
  t0 += 3600e3;
  assert.strictEqual((await t.forLine('r', line('0123456789'), { ES: ['a'] })).length, 1, 'resets after an hour');
});

test('nothing when unavailable, unchanged, failing or unsupported', async () => {
  const off = ct.create({ translate: async () => ({ translated: 'x' }), available: () => false });
  assert.deepStrictEqual(await off.forLine('r', line('hi'), { ES: ['a'] }), []);
  const same = ct.create({ translate: async (text) => ({ translated: text }) });
  assert.deepStrictEqual(await same.forLine('r', line('hi'), { ES: ['a'] }), [], 'no key / quota: original text comes back');
  const boom = ct.create({ translate: async () => { throw new Error('x'); } });
  assert.deepStrictEqual(await boom.forLine('r', line('hi'), { ES: ['a'] }), []);
  assert.deepStrictEqual(await same.forLine('r', line('hi'), { XX: ['a'] }), []);
  assert.strictEqual(ct.cleanTarget('pt-br'), 'PT-BR');
  assert.strictEqual(ct.cleanTarget('AR'), null);
  assert.ok(ct.sameLang('es-MX', 'ES') && ct.sameLang('en-GB', 'EN-US') && !ct.sameLang('es-MX', 'EN-US'));
});

test('every caption target is one the translation module accepts', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'translation.js'), 'utf8');
  const list = JSON.parse(src.match(/VALID_TARGET_LANGS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  for (const l of ct.LANGS) assert.ok(list.includes(l), l);
});

test('frontend: translations attach to their line; downloads can be translated', async () => {
  const c = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'captions.js')).href);
  assert.deepStrictEqual(c.TR_LANGS.map((l) => l[0]), ct.LANGS, 'same list both sides');
  const lines = [{ ts: 1000, text: 'hello' }, { ts: 9000, text: 'bye' }];
  const a = c.attachTranslation(lines, { ts: 1200, text: 'hello', tr: 'hola', lang: 'ES' });
  assert.strictEqual(a[0].tr, 'hola');
  assert.strictEqual(a[1].tr, undefined);
  assert.strictEqual(c.attachTranslation(lines, { ts: 99999, text: 'hello', tr: 'x' }), lines, 'too far apart: no match');
  assert.deepStrictEqual(c.linesIn(a, true).map((l) => l.text), ['hola', 'bye']);
  assert.deepStrictEqual(c.linesIn(a, false).map((l) => l.text), ['hello', 'bye']);
});

test('wiring', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /socket\.on\('caption-translate'/);
  assert.match(idx, /captionTranslate\.forLine\(roomId, _scLine, _scWants\)/);
  assert.match(idx, /io\.to\(o\.ids\)\.emit\('stream-caption-tr'/);
  assert.strictEqual((idx.match(/captionTranslate\.drop\(roomId\)/g) || []).length, 2);
  const room = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /socket\.emit\('caption-translate', \{ lang: ccTr \|\| null \}/);
  assert.match(room, /socket\.on\('stream-caption-tr'/);
});
