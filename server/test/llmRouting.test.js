'use strict';
var test = require('node:test');
var assert = require('node:assert');
var llm = require('../llm');

function withEnv(env, fn) {
  var keep = {};
  Object.keys(env).forEach(function(k) { keep[k] = process.env[k]; if (env[k] == null) delete process.env[k]; else process.env[k] = env[k]; });
  try { return fn(); } finally { Object.keys(keep).forEach(function(k) { if (keep[k] == null) delete process.env[k]; else process.env[k] = keep[k]; }); }
}

test('models swap from .env and backups follow; free models only for public text', function() {
  withEnv({ OPENROUTER_MODEL_FAST: 'minimax/minimax-m2.5', OPENROUTER_MODEL_SMART: null, OPENROUTER_FALLBACK_MODELS: 'openrouter/free, meta-llama/x:free, openai/gpt-5-mini, bad model' }, function() {
    assert.deepStrictEqual(llm.chain({ model: llm.FAST, allowFree: true }), ['minimax/minimax-m2.5', 'openrouter/free', 'meta-llama/x:free']);
    assert.deepStrictEqual(llm.chain({ model: llm.FAST }), ['minimax/minimax-m2.5', 'openai/gpt-5-mini'], 'private calls skip free models');
    assert.deepStrictEqual(llm.chain({ model: llm.SMART }), [llm.SMART, 'openai/gpt-5-mini']);
  });
  withEnv({ OPENROUTER_MODEL_SMART: 'rm -rf /', OPENROUTER_FALLBACK_MODELS: null, OPENROUTER_MODEL: null }, function() {
    assert.deepStrictEqual(llm.chain({ model: llm.SMART }), [llm.SMART], 'a malformed model name is ignored');
    assert.deepStrictEqual(llm.chain({}), [llm.SMART]);
  });
});

test('sends the backup list, reports which model answered, and handles error pages and timeouts', async function() {
  var sent = null;
  var reply = { model: 'openrouter/free', choices: [{ message: { content: 'hi' } }] };
  var c = llm.getClient({ logger: { warn: function() {} }, fetch: function(u, o) { sent = JSON.parse(o.body); return Promise.resolve({ status: 200, text: function() { return Promise.resolve(JSON.stringify(reply)); } }); } });
  await withEnv({ OPENROUTER_FALLBACK_MODELS: 'openrouter/free', OPENROUTER_MODEL_FAST: null }, async function() {
    var before = llm._stats.fallbacks;
    var r = await c.messages.create({ model: llm.FAST, allowFree: true, system: 's', messages: [{ role: 'user', content: 'q' }] });
    assert.deepStrictEqual(sent.models, [llm.FAST, 'openrouter/free']);
    assert.strictEqual(sent.messages[0].role, 'system');
    assert.strictEqual(r.content[0].text, 'hi');
    assert.strictEqual(r.model, 'openrouter/free');
    assert.strictEqual(llm._stats.fallbacks, before + 1);
    await c.messages.create({ model: llm.SMART, messages: [{ role: 'user', content: 'private' }] });
    assert.strictEqual(sent.models, undefined, 'no free backup for a private call');
  });
  var bad = llm.getClient({ fetch: function() { return Promise.resolve({ status: 502, text: function() { return Promise.resolve('<html>Bad gateway</html>'); } }); } });
  await assert.rejects(bad.messages.create({ model: llm.FAST, messages: [] }), /answered 502/);
  var slow = llm.getClient({ fetch: function() { var e = new Error('t'); e.name = 'TimeoutError'; return Promise.reject(e); } });
  await assert.rejects(slow.messages.create({ model: llm.FAST, messages: [] }), /took too long/);
  var s = llm.status();
  assert.ok(!JSON.stringify(s).match(/sk-|Bearer/) && 'fallbacks' in s);
});

test('only public-text calls are marked allowFree', function() {
  var fs = require('fs'); var path = require('path');
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.equal((idx.match(/allowFree: true/g) || []).length, 3, 'chapter titles, help, chat summary');
  var aura = fs.readFileSync(path.join(__dirname, '..', 'aura.js'), 'utf8');
  assert.equal((aura.match(/allowFree: true/g) || []).length, 4);
  ['showRemix.js', 'showNotebook.js'].forEach(function(f) {
    assert.ok(fs.readFileSync(path.join(__dirname, '..', 'lib', f), 'utf8').indexOf('allowFree') === -1, f + ' is private');
  });
});
