'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');
const captionLog = require('../lib/captionLog');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const load = () => import(url.pathToFileURL(path.join(SRC, 'captions.js')).href);

test('captionLog keeps a capped, cleaned history per room', () => {
  let t = 1000;
  const log = captionLog.create({ max: 3, now: () => (t += 1000) });
  assert.strictEqual(log.add('r1', { text: '   ' }), null);
  const l = log.add('r1', { text: 'hola\u0000  mundo', lang: 'es-MX' });
  assert.deepStrictEqual(l, { ts: 2000, text: 'hola mundo', lang: 'es-MX' });
  log.add('r1', { text: 'x'.repeat(400), lang: '<script>' });
  assert.strictEqual(log.history('r1').lines[1].text.length, 300);
  assert.strictEqual(log.history('r1').lang, 'en-US', 'bad language codes fall back');
  log.add('r1', { text: 'three' }); log.add('r1', { text: 'four' });
  const h = log.history('r1');
  assert.deepStrictEqual(h.lines.map((x) => x.text.slice(0, 5)), ['xxxxx', 'three', 'four']);
  assert.strictEqual(h.truncated, true);
  assert.deepStrictEqual(log.history('r2').lines, []);
  log.drop('r1');
  assert.strictEqual(log.size(), 0);
});

test('languages: 30+, labels, RTL, browser default', async () => {
  const c = await load();
  assert.ok(c.LANGS.length >= 30);
  assert.strictEqual(new Set(c.LANGS.map((l) => l[0])).size, c.LANGS.length);
  for (const [code] of c.LANGS) assert.ok(captionLog.cleanLang(code) === code, code + ' passes the server check');
  assert.strictEqual(c.langLabel('ja-JP'), '日本語');
  assert.ok(c.isRtl('ar-SA') && c.isRtl('he-IL') && !c.isRtl('en-US'));
  assert.strictEqual(c.defaultLang(['fr-CA', 'en']), 'fr-FR');
  assert.strictEqual(c.defaultLang(['xx']), 'en-US');
  assert.strictEqual(c.defaultLang(['ko-KR']), 'ko-KR');
});

test('mergeLines: ordered, no duplicates, capped', async () => {
  const c = await load();
  const a = [{ ts: 5000, text: 'b' }, { ts: 1000, text: 'a' }];
  const m = c.mergeLines(a, [{ ts: 1200, text: 'a' }, { ts: 9000, text: 'c', lang: 'de-DE' }]);
  assert.deepStrictEqual(m.map((x) => x.text), ['a', 'b', 'c']);
  assert.strictEqual(m[2].lang, 'de-DE');
  assert.strictEqual(c.mergeLines(a, [], 1).length, 1);
});

test('cues end at the caption time and never overlap', async () => {
  const c = await load();
  const base = 100000;
  const lines = [
    { ts: base + 10000, text: 'one two three four five' },
    { ts: base + 11000, text: 'six seven' },
    { ts: base + 30000, text: 'eight' }
  ];
  const cs = c.cues(lines, base);
  assert.strictEqual(cs[0].end, 10);
  assert.ok(Math.abs(cs[0].start - (10 - c.speakSeconds(lines[0].text))) < 1e-9);
  for (let i = 1; i < cs.length; i++) assert.ok(cs[i].start >= cs[i - 1].end, 'no overlap');
  for (const q of cs) assert.ok(q.end > q.start);
  assert.ok(c.speakSeconds('这是一个没有空格的很长的句子用来测试时长') > 1.2, 'scripts without spaces get time too');
});

test('toVtt is valid WebVTT; toTxt has timestamps', async () => {
  const c = await load();
  const B = 1e9;
  const lines = [{ ts: B + 65000, text: 'hello --> world' }, { ts: B + 3725000, text: 'later' }];
  const vtt = c.toVtt(lines, B, { title: 'My show', lang: 'en-US' });
  assert.match(vtt, /^WEBVTT\n/);
  assert.match(vtt, /\n1\n00:01:0\d\.\d{3} --> 00:01:05\.000\nhello → world\n/);
  assert.match(vtt, /\n2\n01:02:0\d\.\d{3} --> 01:02:05\.000\nlater\n/);
  assert.strictEqual((vtt.match(/-->/g) || []).length, 2, 'the arrow in speech is escaped');
  const txt = c.toTxt(lines, B, { title: 'My show' });
  assert.match(txt, /^My show\n\n\[1:0\d\] hello --> world\n\[1:02:0\d\] later\n$/);
  assert.strictEqual(c.vttTime(3725.5), '01:02:05.500');
  // unknown start (0): times count from just before the first line
  assert.match(c.toVtt(lines, 0), /\n00:00:00\.000 --> /);
  assert.strictEqual(c.fileName('Friday Night Q&A!', 'vtt', new Date(2026, 11, 12)), 'friday-night-q-a-2026-12-12.vtt');
});

test('wiring: server records + serves history; host sends the language', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /captionLog\.add\(roomId, \{ text: data\.text, lang: data\.lang, silent: !!data\.silent \}\)/);
  assert.match(idx, /socket\.on\('caption-history'/);
  assert.strictEqual((idx.match(/captionLog\.drop\(roomId\)/g) || []).length, 2, 'dropped on end-broadcast and room drop');
  const room = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /recog\.lang = ccLang;/);
  assert.match(room, /socket\.emit\('stream-caption', \{ text: text, lang: ccLang \}\)/);
  assert.match(room, /socket\.emit\('caption-history'/);
  assert.match(room, /\{ emoji: '📝', label: 'CC',\s+active: ccEnabled, onTap: openCaptions \}/);
});

test('a show start in Unix seconds (how rooms report it) gives the same times as in ms', async () => {
  const c = await load();
  const T = 1798700000000;
  const lines = [{ ts: T + 5000, text: 'hello everyone' }, { ts: T + 65000, text: 'now the drop hits' }];
  assert.strictEqual(c.baseMs(Math.floor(T / 1000)), T);
  assert.strictEqual(c.baseMs(T), T);
  assert.strictEqual(c.baseMs(100000), 100000, 'small ms values stay as they are');
  assert.strictEqual(c.toVtt(lines, Math.floor(T / 1000)), c.toVtt(lines, T));
  assert.match(c.toTxt(lines, Math.floor(T / 1000)), /\[1:0\d\] now the drop hits/);
});
