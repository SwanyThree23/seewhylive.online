'use strict';
// Admin → Server keys → Check connections, plus the new LiveKit / TURN / voice entries.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var jwt = require('jsonwebtoken');
var cc = require('../lib/connectionCheck');
var keys = require('../lib/serverKeys');

var ENV = {
  OPENROUTER_API_KEY: 'sk-or-v1-SECRETOPENROUTER000000000000',
  OPENAI_API_KEY: 'sk-SECRETOPENAI0000000000000000',
  ELEVENLABS_API_KEY: 'sk_SECRETELEVEN0000000000000000',
  LIVEKIT_URL: 'wss://demo.livekit.cloud',
  LIVEKIT_API_KEY: 'APIdemo12345',
  LIVEKIT_API_SECRET: 'SECRETLIVEKIT00000000000000000000'
};
function fakeFetch(map, seen) {
  return function(url, opts) {
    seen.push({ url: url, opts: opts });
    var hit = Object.keys(map).filter(function(k) { return url.indexOf(k) >= 0; })[0];
    var r = map[hit];
    if (r === 'throw') return Promise.reject(new Error('ECONNREFUSED ' + JSON.stringify(opts.headers)));
    return Promise.resolve({ status: r.status, text: function() { return Promise.resolve(r.body || 'echo ' + JSON.stringify(opts.headers)); } });
  };
}

test('each saved key gets one read-only call; states are ok / bad / error / unset; no key comes back', async function() {
  var seen = [];
  var c = cc.create({ jwt: jwt, fetch: fakeFetch({
    'openrouter.ai': { status: 200 }, 'api.openai.com': { status: 401 }, 'elevenlabs.io': { status: 401, body: '{"detail":{"status":"missing_permissions"}}' },
    'livekit.cloud': 'throw'
  }, seen) });
  var out = await c.check(ENV);
  var by = {}; out.forEach(function(r) { by[r.name] = r; });
  assert.strictEqual(by.OPENROUTER_API_KEY.state, 'ok');
  assert.strictEqual(by.OPENAI_API_KEY.state, 'bad');
  assert.strictEqual(by.ELEVENLABS_API_KEY.state, 'ok', 'limited-permission key still works');
  assert.strictEqual(by.RESEND_API_KEY.state, 'unset');
  assert.strictEqual(by.LIVEKIT_API_KEY.state, 'error');
  var text = JSON.stringify(out);
  Object.keys(ENV).forEach(function(k) { if (/KEY|SECRET/.test(k)) assert.ok(text.indexOf(ENV[k]) < 0, k + ' must not appear in results'); });
  assert.ok(seen.every(function(s) { return !s.opts.method || s.opts.method === 'GET' || /ListRooms/.test(s.url); }), 'read-only calls only');
  assert.ok(!seen.some(function(s) { return /resend/.test(s.url); }), 'unset keys are not called');
});

test('LiveKit: signs a short room-list token with the secret, at the https address', async function() {
  var seen = [];
  var c = cc.create({ jwt: jwt, fetch: fakeFetch({ 'livekit.cloud': { status: 200 }, 'openrouter': { status: 200 }, 'openai': { status: 200 }, 'elevenlabs': { status: 200 } }, seen) });
  var out = await c.check(ENV);
  var lk = seen.filter(function(s) { return /livekit/.test(s.url); })[0];
  assert.strictEqual(lk.url, 'https://demo.livekit.cloud/twirp/livekit.RoomService/ListRooms');
  var tok = jwt.verify(lk.opts.headers.Authorization.replace('Bearer ', ''), ENV.LIVEKIT_API_SECRET);
  assert.strictEqual(tok.iss, ENV.LIVEKIT_API_KEY);
  assert.deepStrictEqual(tok.video, { roomList: true });
  assert.ok(tok.exp - tok.iat <= 60);
  assert.strictEqual(out.filter(function(r) { return r.name === 'LIVEKIT_API_KEY'; })[0].state, 'ok');
});

test('LiveKit with only some of the three set says which are missing', async function() {
  var c = cc.create({ jwt: jwt, fetch: fakeFetch({}, []) });
  var out = await c.check({ LIVEKIT_URL: 'wss://x.livekit.cloud' });
  var lk = out.filter(function(r) { return r.name === 'LIVEKIT_API_KEY'; })[0];
  assert.strictEqual(lk.state, 'bad');
  assert.match(lk.note, /LIVEKIT_API_KEY, LIVEKIT_API_SECRET/);
});

test('new entries: LiveKit trio, TURN and voice validate; others still refused', function() {
  assert.strictEqual(keys.check('LIVEKIT_URL', ' wss://demo.livekit.cloud ').value, 'wss://demo.livekit.cloud');
  assert.strictEqual(keys.check('LIVEKIT_API_KEY', 'APIabc12345').value, 'APIabc12345');
  assert.throws(function() { keys.check('LIVEKIT_URL', 'https://evil.example/x?y'); }, /LiveKit URL/);
  assert.strictEqual(keys.check('TURN_URL', 'turn:relay.example.com:3478').value, 'turn:relay.example.com:3478');
  assert.throws(function() { keys.check('TURN_URL', 'turn:x\nJWT_SECRET=owned'); });
  assert.throws(function() { keys.check('TURN_SECRET', 'short'); });
  assert.strictEqual(keys.check('TTS_VOICE', 'onyx').value, 'onyx');
  assert.throws(function() { keys.check('TTS_VOICE', 'robot'); }, /Pick one of/);
  assert.throws(function() { keys.check('JWT_SECRET', 'abcdefabcdefabcdef'); }, /can.t be set here/);
  var st = keys.status({ TTS_VOICE: 'sage', LIVEKIT_API_SECRET: 'x' });
  var voice = st.filter(function(r) { return r.name === 'TTS_VOICE'; })[0];
  assert.strictEqual(voice.value, 'sage', 'the voice is not secret and is shown');
  var lk = st.filter(function(r) { return r.name === 'LIVEKIT_API_SECRET'; })[0];
  assert.strictEqual(lk.set, true);
  assert.ok(!('value' in lk), 'secrets never carry a value');
});

test('server wiring: admin-only check route, TTS reads the voice per call', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.post\('\/api\/admin\/server-keys\/check', requireAuth, _connLimit, _keysAdmin,/);
  var tts = fs.readFileSync(path.join(__dirname, '..', 'tts.js'), 'utf8');
  assert.match(tts, /process\.env\.TTS_VOICE/);
});
