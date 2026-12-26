'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var aiKeyLend = require('../lib/aiKeyLend');

var ROOM = '11111111-1111-4111-8111-111111111111';
var OR = function(c) { return 'sk-or-v1-' + String(c).repeat(40); };
function fakeVault() {
  var m = new Map();
  return { m: m, saveKey: function(u, d, k) { m.set(u + '|' + d, k); }, getDecryptedKey: function(u, d) { return m.get(u + '|' + d) || null; },
    hasKey: function(u, d) { return m.has(u + '|' + d); }, deleteKey: function(u, d) { m.delete(u + '|' + d); },
    listGuestKeyMeta: function(u) { return Array.from(m.keys()).filter(function(k) { return k.indexOf(u + '|') === 0; }).map(function(k) { return { destId: k.split('|')[1] }; }); } };
}
function mk() { var v = fakeVault(); return { v: v, a: aiKeyLend.create({ db: new Database(':memory:'), vault: v }) }; }

test('keys are checked and sealed in the lender\'s own vault; loans hold no key', function() {
  var t = mk();
  assert.throws(function() { t.a.seal('cora', 'openrouter', 'nope'); }, /doesn.t look like an OpenRouter key/);
  assert.throws(function() { t.a.seal('cora', 'nope', OR('a')); }, /Pick OpenRouter/);
  t.a.seal('cora', 'openrouter', ' ' + OR('a') + '\n');
  assert.strictEqual(t.v.getDecryptedKey('cora', 'aikey:openrouter'), OR('a'), 'cleaned and stored under aikey:');
  assert.deepStrictEqual(t.a.saved('cora'), ['openrouter']);
  var l = t.a.offer(ROOM, 'cora', { lenderName: 'Cora', platform: 'openrouter', autoApprove: true }).loan;
  assert.ok(JSON.stringify(l).indexOf('sk-or') === -1);
});

test('a room uses the first lent key that opens; uses are counted; a refused key stops being used', function() {
  var t = mk();
  assert.strictEqual(t.a.keyFor(ROOM, 'openrouter'), null);
  t.a.seal('cora', 'openrouter', OR('a')); t.a.seal('olive', 'openrouter', OR('b'));
  var c = t.a.offer(ROOM, 'cora', { platform: 'openrouter', autoApprove: true }).loan;
  t.a.offer(ROOM, 'olive', { platform: 'openrouter', autoApprove: true });
  var k = t.a.keyFor(ROOM, 'openrouter');
  assert.strictEqual(k.key, OR('a')); assert.strictEqual(k.loanId, c.id);
  t.a.used(c.id, true); t.a.used(c.id, true);
  assert.strictEqual(t.a.get(c.id).uses, 2);
  t.a.used(c.id, false, 401);
  assert.strictEqual(t.a.get(c.id).status, 'failed');
  assert.strictEqual(t.a.keyFor(ROOM, 'openrouter').key, OR('b'), 'falls through to the next lent key');
  assert.strictEqual(t.a.keyFor(ROOM, 'openai'), null, 'per provider');
});

test('deleting the saved key ends its loans; a vanished key fails its loan; take back; show end', function() {
  var t = mk();
  t.a.seal('cora', 'openrouter', OR('a'));
  var c = t.a.offer(ROOM, 'cora', { platform: 'openrouter', autoApprove: true }).loan;
  assert.strictEqual(t.a.forget('cora', 'openrouter').length, 1);
  assert.strictEqual(t.a.get(c.id).note, 'key deleted');
  t.a.seal('olive', 'openai', 'sk-' + 'x'.repeat(40));
  var o = t.a.offer(ROOM, 'olive', { platform: 'openai', autoApprove: true }).loan;
  t.v.deleteKey('olive', 'aikey:openai');
  assert.strictEqual(t.a.keyFor(ROOM, 'openai'), null);
  assert.strictEqual(t.a.get(o.id).status, 'failed');
  t.a.seal('pat', 'openrouter', OR('c'));
  var p = t.a.offer(ROOM, 'pat', { platform: 'openrouter', autoApprove: true }).loan;
  assert.strictEqual(t.a.revoke('olive', p.id).error, 'not-found');
  t.a.endRoom(ROOM);
  assert.strictEqual(t.a.get(p.id).status, 'ended');
});

test('wiring: crew-only, AURA/co-host/captions ask the room first, no key no request, greetings server-key only', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /socket\.on\('aikey:offer'[\s\S]{0,200}var g = _lendGate\(\);/);
  assert.match(src, /keyFor: function\(roomId\) \{ return aiKeys\.keyFor\(roomId, 'openrouter', 'cohost'\); \}/);
  assert.match(src, /aiKeys\.keyFor\(roomId, 'openai', 'captions'\)/);
  assert.match(src, /aura\.setKeyResolver\(/);
  assert.match(src, /aiKeys\.endRoom\(roomId\)/);
  var llm = fs.readFileSync(path.join(__dirname, '..', 'llm.js'), 'utf8');
  assert.match(llm, /'Bearer ' \+ \(params\.apiKey \|\| process\.env\.OPENROUTER_API_KEY\)/);
  var aura = fs.readFileSync(path.join(__dirname, '..', 'aura.js'), 'utf8');
  assert.match(aura, /if \(!lent && !process\.env\.OPENROUTER_API_KEY\) return Promise\.resolve\('\[AURA offline\]'\);/);
  assert.match(aura, /function queueMessage\(type, params, callback\) \{\s*\/\/[^\n]*\n[^\n]*\n\s*if \(!process\.env\.OPENROUTER_API_KEY\) return;/);
  var co = fs.readFileSync(path.join(__dirname, '..', 'lib', 'auraCohost.js'), 'utf8');
  assert.match(co, /apiKey: lent \? lent\.key : undefined/);
});

test('own keys: a creator\'s saved key runs their own show when nobody lent one', function() {
  var v = fakeVault();
  var a = aiKeyLend.create({ db: new Database(':memory:'), vault: v, hostOf: function(r) { return r === ROOM ? 'olive' : null; } });
  assert.strictEqual(a.keyFor(ROOM, 'openrouter'), null);
  a.seal('olive', 'openrouter', OR('o'));
  assert.strictEqual(a.own('olive', 'openrouter'), OR('o'));
  assert.strictEqual(a.own('cora', 'openrouter'), null);
  var k = a.keyFor(ROOM, 'openrouter');
  assert.strictEqual(k.key, OR('o')); assert.strictEqual(k.loanId, null); assert.strictEqual(k.own, true);
  a.used(null, false, 401); // no loan to fail: harmless
  a.seal('cora', 'openrouter', OR('c'));
  a.offer(ROOM, 'cora', { platform: 'openrouter', autoApprove: true });
  assert.strictEqual(a.keyFor(ROOM, 'openrouter').key, OR('c'), 'a key lent for this show comes first');
});

test('Remix Studio: own key is sent, billed to them, and lifts the daily limit', async function() {
  var showRemix = require('../lib/showRemix');
  var sent = [];
  var llm = { messages: { create: async function(p) { sent.push(p.apiKey); if (p.apiKey === 'bad') { var e = new Error('no'); e.status = 401; throw e; } return { content: [{ text: 'ok' }] }; } } };
  var owner = { olive: OR('o'), pat: 'bad' };
  var saved = process.env.OPENROUTER_API_KEY; delete process.env.OPENROUTER_API_KEY;
  try {
    var r = showRemix.create({ db: new Database(':memory:'), llm: llm, logger: { info: function() {}, warn: function() {} }, dataDir: require('os').tmpdir(), ownKey: function(u) { return owner[u] || null; } });
    assert.strictEqual(r.status('olive').ai, true);
    assert.strictEqual(r.status('olive').ownKey, true);
    assert.strictEqual(r.status('cora').ai, false, 'no server key, no own key');
    assert.ok(r.limitFor('olive') > r.limitFor('cora'));
    assert.strictEqual(await r.ask('s', 'u', 10, 'olive'), 'ok');
    assert.strictEqual(sent.pop(), OR('o'));
    await assert.rejects(r.ask('s', 'u', 10, 'cora'), /Settings → AI keys/);
    await assert.rejects(r.ask('s', 'u', 10, 'pat'), /refused your key/);
  } finally { if (saved !== undefined) process.env.OPENROUTER_API_KEY = saved; }
});
