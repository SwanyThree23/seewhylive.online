'use strict';
// Keys saved in Admin -> Server keys must work without a restart: nothing may
// decide "on/off" or bake a key into a client at startup.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('remix voices, song audio and voice typing are getters, read per request', function() {
  assert.match(idx, /get tts\(\) \{ return process\.env\.OPENAI_API_KEY \? _remixTts : null; \}/);
  assert.match(idx, /get music\(\) \{ return process\.env\.ELEVENLABS_API_KEY \? _remixMusic : null; \}/);
  assert.match(idx, /get transcribe\(\) \{ return process\.env\.OPENAI_API_KEY \?/);
  assert.doesNotMatch(idx, /^\s*(tts|music|transcribe): process\.env\.[A-Z_]+_API_KEY \?/m);
});

test('voice typing turns on when the key is saved later', function() {
  var saved = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    var d = require('../lib/dictation').create({
      get transcribe() { return process.env.OPENAI_API_KEY ? require('../lib/dictation').openaiTranscribeBuffer : null; },
    });
    assert.strictEqual(d.ready(), false);
    process.env.OPENAI_API_KEY = 'sk-test';
    assert.strictEqual(d.ready(), true);
  } finally { if (saved === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved; }
});

test('cached OpenAI clients are rebuilt when the key changes', function() {
  var w = fs.readFileSync(path.join(__dirname, '..', 'whisper.js'), 'utf8');
  assert.match(w, /openaiClientKey !== process\.env\.OPENAI_API_KEY/);
  var bg = fs.readFileSync(path.join(__dirname, '..', 'aiBackgroundRoutes.js'), 'utf8');
  assert.match(bg, /clientKey !== process\.env\.OPENAI_API_KEY/);
});
