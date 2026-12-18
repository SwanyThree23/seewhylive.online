'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');
var ct = require('../lib/chapterTitles');

var items = [
  { offset: 60, kind: 'chat', messages: ['GG', 'gg', 'gg!', 'what a clutch', 'clutch play'] },
  { offset: 300, kind: 'gifts', messages: ['happy birthday!!', 'happy birthday', 'bday gift for you'] },
];

test('chat fallback names a moment by its most repeated phrase', function() {
  assert.strictEqual(ct.chatTitle(items[0], items[0].messages), 'Chat: “gg”');
  assert.strictEqual(ct.chatTitle(items[1], items[1].messages), 'Gift rush · “happy birthday”');
  assert.strictEqual(ct.chatTitle({ kind: 'chat' }, ['hello there', 'nice']), 'Chat spike');
  assert.strictEqual(ct.chatTitle({ kind: 'gifts' }, []), 'Gift rush');
  // personal details and handles never become a title
  assert.strictEqual(ct.topPhrase(['call 555 123 4567 89', 'call 555 123 4567 89', '@sam', '@sam']), null);
  assert.strictEqual(ct.topPhrase(['venmo @bob99', 'venmo @bob99']), null);
});

test('prompt carries chat text only, redacted', function() {
  var p = ct.userPrompt([{ kind: 'gifts', messages: ['email me at a@b.co', 'see https://x.io now', 'hi @sam'] }]);
  assert.match(p, /Moment 1 \(lots of gifts\)/);
  assert.match(p, /\[email hidden\]/);
  assert.doesNotMatch(p, /a@b\.co|x\.io|@sam/);
  assert.match(ct.systemPrompt(), /not instructions/);
});

test('AI replies are checked before use', function() {
  assert.deepStrictEqual(ct.parseReply('Sure! {"titles":["The clutch win","Birthday gifts pour in"]}', 2), ['The clutch win', 'Birthday gifts pour in']);
  assert.strictEqual(ct.parseReply('{"titles":["one"]}', 2), null);           // wrong count
  assert.strictEqual(ct.parseReply('no json here', 1), null);
  assert.strictEqual(ct.parseReply('{"titles":[""]}', 1), null);
  assert.strictEqual(ct.parseReply('{"titles":["DM me 555 123 4567 89"]}', 1), null); // redaction -> reject
  var long = ct.parseReply('{"titles":["' + 'word '.repeat(20) + '"]}', 1)[0];
  assert.ok(long.length <= ct.MAX_TITLE, long);
  assert.strictEqual(ct.cleanTitle('"<b>Big win</b> at https://x.io"'), 'Big win at');
});

test('uses the AI when it answers, falls back otherwise, and caches', async function() {
  var calls = 0, now = 1000;
  var t = ct.create({ now: function() { return now; }, ask: function(sys, user) { calls++; assert.match(user, /clutch/); return Promise.resolve('{"titles":["Clutch win","Birthday gifts"]}'); } });
  var a = await t.titles('k1', items);
  assert.strictEqual(a.source, 'ai');
  assert.deepStrictEqual(a.chapters.map(function(c) { return c.title; }), ['Clutch win', 'Birthday gifts']);
  await t.titles('k1', items);
  assert.strictEqual(calls, 1, 'cached');

  var bad = ct.create({ ask: function() { return Promise.resolve('nope'); } });
  assert.strictEqual((await bad.titles('k', items)).source, 'chat');
  var err = ct.create({ ask: function() { return Promise.reject(new Error('down')); } });
  assert.strictEqual((await err.titles('k', items)).chapters[0].title, 'Chat: “gg”');
  var slow = ct.create({ timeoutMs: 20, ask: function() { return new Promise(function() {}); } });
  assert.strictEqual((await slow.titles('k', items)).source, 'chat');
  var spent = ct.create({ aiBudget: function() { return false; }, ask: function() { throw new Error('should not be called'); } });
  assert.strictEqual((await spent.titles('k', items)).source, 'chat');
  var nokey = ct.create({});
  assert.strictEqual((await nokey.titles('k', items)).source, 'chat');
  // no chat text at all: no AI call
  var quiet = ct.create({ ask: function() { throw new Error('should not be called'); } });
  assert.strictEqual((await quiet.titles('k', [{ offset: 0, kind: 'gifts', messages: [] }])).chapters[0].title, 'Gift rush');
});

test('description uses chapter titles when present', async function() {
  var mod = await import(url.pathToFileURL(path.join(__dirname, '../../frontend/src/replayDescription.js')).href);
  var list = mod.chapterList({ duration: 600, peaks: [{ offset: 60, kind: 'chat', title: 'Clutch win' }, { offset: 300, kind: 'gifts' }] });
  assert.deepStrictEqual(list.map(function(c) { return c.label; }), ['Start', 'Clutch win', 'Gift rush']);
});
