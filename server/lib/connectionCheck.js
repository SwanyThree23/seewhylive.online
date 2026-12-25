'use strict';
// Admin → Server keys → "Check connections": one harmless call per saved key
// to see that it really works. Read-only calls (list models, show account):
// nothing is created, sent or billed beyond a free lookup.
//
// Never returns or logs a key or a provider's reply: each result is a fixed
// state word and a fixed note from this file.
//   state: ok | bad (provider refused the key) | unset | error (no answer)
//
// deps: { fetch, jwt (jsonwebtoken), timeoutMs }

function create(deps) {
  var doFetch = deps.fetch;
  var jwt = deps.jwt;
  var timeoutMs = deps.timeoutMs || 6000;

  function call(url, opts) {
    var ctl = new AbortController();
    var t = setTimeout(function() { ctl.abort(); }, timeoutMs);
    return doFetch(url, Object.assign({ signal: ctl.signal }, opts)).then(function(r) {
      clearTimeout(t);
      return r.text().catch(function() { return ''; }).then(function(body) { return { status: r.status, body: String(body || '').slice(0, 2000) }; });
    }, function(e) { clearTimeout(t); throw e; });
  }

  function result(name, label, r, extraOk) {
    if (r.status >= 200 && r.status < 300) return { name: name, label: label, state: 'ok', note: 'Working' };
    if (extraOk && extraOk(r)) return { name: name, label: label, state: 'ok', note: 'Working (this key has limited permissions, which is fine)' };
    if (r.status === 401 || r.status === 403) return { name: name, label: label, state: 'bad', note: 'The provider refused this key. Copy it again and paste it here.' };
    if (r.status === 429) return { name: name, label: label, state: 'ok', note: 'Key accepted (the provider is rate-limiting right now)' };
    return { name: name, label: label, state: 'error', note: 'The provider answered with an error (' + r.status + '). Try again shortly.' };
  }

  var CHECKS = [
    { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', run: function(env) {
      return call('https://openrouter.ai/api/v1/key', { headers: { Authorization: 'Bearer ' + env.OPENROUTER_API_KEY } });
    } },
    { name: 'OPENAI_API_KEY', label: 'OpenAI', run: function(env) {
      return call('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY } });
    } },
    { name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', run: function(env) {
      return call('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY } });
    }, extraOk: function(r) { return r.status === 401 && /missing_permissions/.test(r.body); } },
    { name: 'RESEND_API_KEY', label: 'Resend', run: function(env) {
      return call('https://api.resend.com/domains', { headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY } });
    }, extraOk: function(r) { return r.status === 401 && /restricted_api_key/.test(r.body); } },
    { name: 'LIVEKIT_API_KEY', label: 'LiveKit', needs: ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'], run: function(env) {
      var base = String(env.LIVEKIT_URL).replace(/^ws/, 'http').replace(/\/+$/, '');
      var tok = jwt.sign({ video: { roomList: true } }, env.LIVEKIT_API_SECRET, { algorithm: 'HS256', issuer: env.LIVEKIT_API_KEY, subject: 'seewhy-connection-check', expiresIn: 60 });
      return call(base + '/twirp/livekit.RoomService/ListRooms', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: '{}' });
    } },
  ];

  function check(env) {
    return Promise.all(CHECKS.map(function(c) {
      var needs = c.needs || [c.name];
      var missing = needs.filter(function(n) { return !String(env[n] || '').trim(); });
      if (missing.length === needs.length) return Promise.resolve({ name: c.name, label: c.label, state: 'unset', note: 'Not set' });
      if (missing.length) return Promise.resolve({ name: c.name, label: c.label, state: 'bad', note: 'Missing: ' + missing.join(', ') });
      return Promise.resolve().then(function() { return c.run(env); }).then(function(r) { return result(c.name, c.label, r, c.extraOk); }, function() {
        return { name: c.name, label: c.label, state: 'error', note: 'No answer from ' + c.label + '. Check the address, or try again shortly.' };
      });
    }));
  }

  return { check: check, names: CHECKS.map(function(c) { return c.name; }) };
}

module.exports = { create: create };
