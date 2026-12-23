'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var h = require('../lib/helpAssistant');

test('keyword match picks the right topic', function() {
  assert.strictEqual(h.matchTopic('how do I go live?').id, 'go_live');
  assert.strictEqual(h.matchTopic('where are old replays').id, 'replays');
  assert.strictEqual(h.matchTopic('how to unmute my mic').id, 'mute');
  assert.strictEqual(h.matchTopic('can I raise hand to join stage').id, 'hand');
  ['How do I sell a replay?', 'can I sell my show', 'selling replays', 'charge for replays'].forEach(function(q) { assert.strictEqual(h.matchTopic(q).id, 'sellreplay', q); });
  assert.strictEqual(h.matchTopic('qwerty zzz'), null);
});

test('fallback always answers and only returns safe targets', function() {
  var r = h.fallback('replays please');
  assert.strictEqual(r.topic, 'replays');
  assert.deepStrictEqual(r.targets, ['nav-replay', 'nav-__more__']);
  var none = h.fallback('blah');
  assert.strictEqual(none.topic, null);
  assert.deepStrictEqual(none.targets, []);
});

test('model reply is constrained to catalog topics', function() {
  var ok = h.parseReply('Sure! {"answer":"Tap GO LIVE.","topic":"go_live"}', 'go live');
  assert.strictEqual(ok.topic, 'go_live');
  assert.strictEqual(ok.source, 'ai');
  var bad = h.parseReply('{"answer":"Click <b>here</b>","topic":"delete_account"}', 'x');
  assert.strictEqual(bad.topic, null);
  assert.deepStrictEqual(bad.targets, []);
  assert.ok(bad.answer.indexOf('<') === -1);
  var junk = h.parseReply('not json', 'how do i go live');
  assert.strictEqual(junk.source, 'match');
  assert.strictEqual(junk.topic, 'go_live');
  assert.ok(Object.prototype.hasOwnProperty.call(h.parseReply('{"answer":"x","topic":"__proto__"}', ''), 'topic'));
  assert.strictEqual(h.parseReply('{"answer":"x","topic":"__proto__"}', '').topic, null);
});

test('question is cleaned and capped', function() {
  assert.strictEqual(h.cleanQuestion('  hi\n\tthere '), 'hi there');
  assert.strictEqual(h.cleanQuestion('a'.repeat(999)).length, 300);
  assert.strictEqual(h.cleanQuestion(42), '');
});

test('index.js wires help routes with a rate limit and no client-set prompt', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  var at = src.indexOf("app.post('/api/help/ask'");
  assert.ok(at > 0);
  assert.ok(src.indexOf("require('./lib/helpAssistant')") < at);
  assert.ok(/app\.post\('\/api\/help\/ask', helpAskRateLimit/.test(src));
  var route = src.slice(at, src.indexOf('// ─── AI Chat proxy', at));
  assert.ok(route.indexOf('body.system') === -1);
  assert.ok(route.indexOf('helpAssistant.systemPrompt()') !== -1);
});

test('every help answer points at a button that exists', function() {
  var h = require('../lib/helpAssistant');
  var fs = require('fs'); var path = require('path');
  var nav = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'design', 'navGroups.js'), 'utf8');
  var bar = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'MobileNavBar.jsx'), 'utf8');
  var room = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  var tabIds = new Set((nav + bar).match(/id: '([a-z_-]+)'/g).map(function(m) { return m.slice(5, -1); }));
  h.TOPICS.forEach(function(t) {
    t.targets.forEach(function(x) {
      if (x.indexOf('nav-') === 0) assert.ok(tabIds.has(x.slice(4)), t.id + ' points at missing tab ' + x);
      else assert.ok(room.indexOf('help="' + x + '"') !== -1, t.id + ' points at missing room button ' + x);
    });
  });
});

test('selling, tools and setup questions get their own answers', function() {
  var h = require('../lib/helpAssistant');
  var qs = { 'how do I sell my song': 'sellsong', 'sell tickets': 'tickets', 'can I charge people to watch': 'tickets', 'how do I sell merch': 'merch',
    'make a podcast from my show': 'remix', 'how do I use obs': 'obs', 'how do I stream to youtube too': 'multistream', 'change aura personality': 'aura',
    'is there a template': 'templates', 'how to send a newsletter': 'newsletter', 'charge for replays': 'sellreplay', 'where are old replays': 'replays' };
  Object.keys(qs).forEach(function(q) { var t = h.matchTopic(q); assert.strictEqual(t && t.id, qs[q], q); });
});
