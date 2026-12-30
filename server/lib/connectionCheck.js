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

var objectStore = require('./objectStore');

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
    // Stripe: the key works (read the balance), which mode it is, and whether
    // Stripe has an enabled webhook endpoint pointing at this server, since only
    // the webhook records payments. Lists endpoints only; their secrets aren't returned.
    { name: 'STRIPE_SECRET_KEY', label: 'Stripe', run: function(env) {
      var auth = { headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY } };
      var mode = /^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY) ? 'LIVE' : 'TEST';
      return call('https://api.stripe.com/v1/balance', auth).then(function(r) {
        if (r.status < 200 || r.status >= 300) return r;
        return call('https://api.stripe.com/v1/webhook_endpoints?limit=100', auth).then(function(w) {
          var list = [];
          try { list = (JSON.parse(w.body).data || []); } catch (e) { list = []; }
          var hook = list.filter(function(e) { return e && e.status === 'enabled' && /\/api\/stripe\/webhook\/?$/.test(String(e.url || '')); })[0];
          var res = { name: 'STRIPE_SECRET_KEY', label: 'Stripe' };
          if (w.status < 200 || w.status >= 300) return Object.assign(res, { state: 'ok', note: 'Working · ' + mode + ' mode (couldn\u2019t list webhooks to check them)' });
          if (!hook) return Object.assign(res, { state: 'bad', note: mode + ' mode works, but Stripe has no webhook for it pointing at /api/stripe/webhook, so payments won\u2019t be recorded. Add one in Stripe → Developers → Webhooks, then paste its signing secret here.' });
          if (!String(env.STRIPE_WEBHOOK_SECRET || '').trim()) return Object.assign(res, { state: 'bad', note: mode + ' mode works and the webhook exists, but its signing secret isn\u2019t saved here.' });
          return Object.assign(res, { state: 'ok', note: 'Working · ' + mode + ' mode · webhook found. If you just switched modes, also paste that webhook\u2019s signing secret.' });
        });
      });
    } },
    // Storage: a signed GET of a name that doesn't exist. "No such key" means
    // the bucket and keys work; nothing is written.
    { name: 'S3_BUCKET', label: 'Storage', needs: ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'], run: function(env) {
      var cfg = objectStore.config(env);
      var res = { name: 'S3_BUCKET', label: 'Storage' };
      if (!cfg) return Object.assign(res, { state: 'bad', note: 'The bucket name or endpoint address isn\u2019t valid.' });
      var key = cfg.prefix + 'connection-check-' + Date.now();
      var url = cfg.base + '/' + key.split('/').map(encodeURIComponent).join('/');
      return call(url, { method: 'GET', headers: objectStore.signHeaders(cfg, 'GET', key) }).then(function(r) {
        if (r.status === 404 && /NoSuchBucket/.test(r.body)) return Object.assign(res, { state: 'bad', note: 'The keys work, but there\u2019s no bucket with that name. Check its spelling.' });
        if (r.status === 404) return Object.assign(res, { state: 'ok', note: 'Working: the bucket and keys answer' });
        if (r.status === 401 || r.status === 403) return Object.assign(res, { state: 'bad', note: 'The storage provider refused these keys. Check the access key ID, the secret, and that the key may use this bucket.' });
        if (r.status === 301 || r.status === 400) return Object.assign(res, { state: 'bad', note: 'The provider wants a different region or endpoint address. Copy them from the bucket\u2019s details page.' });
        return Object.assign(res, { state: 'error', note: 'The storage provider answered with an error (' + r.status + '). Try again shortly.' });
      });
    } },
    // Alerts: Discord answers a GET about the webhook; Slack answers an empty
    // POST with "no_text" when the URL is real. Neither posts a message.
    { name: 'ERROR_ALERT_WEBHOOK', label: 'Crash alerts', run: function(env) {
      var url = String(env.ERROR_ALERT_WEBHOOK);
      var res = { name: 'ERROR_ALERT_WEBHOOK', label: 'Crash alerts' };
      var slack = /^https:\/\/hooks\.slack\.com\//.test(url);
      var req = slack ? call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }) : call(url, { method: 'GET' });
      return req.then(function(r) {
        if (slack ? (r.status === 400 && /no_text|missing_text/.test(r.body)) : (r.status >= 200 && r.status < 300)) return Object.assign(res, { state: 'ok', note: 'Working: the channel accepts alerts' });
        if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) return Object.assign(res, { state: 'bad', note: 'That webhook was deleted or the link is wrong. Copy it again.' });
        return Object.assign(res, { state: 'error', note: 'The chat service answered with an error (' + r.status + '). Try again shortly.' });
      });
    } },
  ];

  function check(env) {
    return Promise.all(CHECKS.map(function(c) {
      var needs = c.needs || [c.name];
      var missing = needs.filter(function(n) { return !String(env[n] || '').trim(); });
      if (missing.length === needs.length) return Promise.resolve({ name: c.name, label: c.label, state: 'unset', note: 'Not set' });
      if (missing.length) return Promise.resolve({ name: c.name, label: c.label, state: 'bad', note: 'Missing: ' + missing.join(', ') });
      return Promise.resolve().then(function() { return c.run(env); }).then(function(r) { return r && r.state ? r : result(c.name, c.label, r, c.extraOk); }, function() {
        return { name: c.name, label: c.label, state: 'error', note: 'No answer from ' + c.label + '. Check the address, or try again shortly.' };
      });
    }));
  }

  return { check: check, names: CHECKS.map(function(c) { return c.name; }) };
}

module.exports = { create: create };
