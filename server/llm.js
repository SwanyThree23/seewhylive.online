'use strict';
// The AI client (OpenRouter). Every AI feature calls messages.create().
//
// Swap models without a code change, in the server .env:
//   OPENROUTER_MODEL_FAST   replaces the quick model (help, chat summaries, chapter titles)
//   OPENROUTER_MODEL_SMART  replaces the main model (AURA, Remix Studio, notebook, AI chat)
// Backup models, tried by OpenRouter in order when the first is rate-limited or down:
//   OPENROUTER_FALLBACK_MODELS  comma list, e.g. "openrouter/free" (free models, picked by OpenRouter)
// Free models may keep or train on what they're sent, so they are only ever
// used for calls marked allowFree (text that's already public: AURA's room
// lines, help questions, chat titles and summaries). A creator's transcripts,
// notebook and private AI chat never go to a free model.

var OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
var FAST = 'anthropic/claude-haiku-4.5';
var SMART = 'anthropic/claude-sonnet-5';
var TIMEOUT_MS = 60000;
var MODEL_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;

var stats = { calls: 0, fallbacks: 0, failures: 0, lastModel: null, lastFallbackAt: 0 };

function isFree(m) { return m === 'openrouter/free' || /:free$/.test(m); }
function envModel(name) { var v = String(process.env[name] || '').trim(); return MODEL_RE.test(v) ? v : ''; }

// The model chain for one call: the (swapped) model first, then the backups.
function chain(params) {
  var asked = params.model || envModel('OPENROUTER_MODEL') || SMART;
  if (asked === FAST && envModel('OPENROUTER_MODEL_FAST')) asked = envModel('OPENROUTER_MODEL_FAST');
  else if (asked === SMART && envModel('OPENROUTER_MODEL_SMART')) asked = envModel('OPENROUTER_MODEL_SMART');
  var backups = String(process.env.OPENROUTER_FALLBACK_MODELS || '').split(',').map(function(s) { return s.trim(); })
    .filter(function(m) { return MODEL_RE.test(m) && m !== asked; });
  var list = [asked].concat(backups);
  if (!params.allowFree) list = list.filter(function(m) { return !isFree(m); });
  if (!list.length) list = [SMART];
  return list.filter(function(m, i) { return list.indexOf(m) === i; }).slice(0, 3); // OpenRouter takes up to 3
}

function toMessages(params) {
  var messages = [];
  if (params.system) messages.push({ role: 'system', content: params.system });
  (params.messages || []).forEach(function(m) {
    var content = Array.isArray(m.content) ? m.content.map(function(c) { return c.text || ''; }).join('\n') : m.content;
    messages.push({ role: m.role, content: content });
  });
  return messages;
}

function createClient(opts) {
  var doFetch = (opts && opts.fetch) || function(u, o) { return fetch(u, o); };
  var log = (opts && opts.logger) || { warn: function(m) { try { require('./lib/logger').warn(m); } catch (e) { /* no logger */ } } };
  return {
    messages: {
      create: function(params) {
        var models = chain(params);
        var body = { model: models[0], max_tokens: params.max_tokens || 256, messages: toMessages(params) };
        if (models.length > 1) body.models = models;
        stats.calls++;
        var signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
        return doFetch(OPENROUTER_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // params.apiKey: a key a show's crew lent (lib/aiKeyLend.js); else the server's.
            'Authorization': 'Bearer ' + (params.apiKey || process.env.OPENROUTER_API_KEY),
            'HTTP-Referer': 'https://seewhylive.online',
            'X-Title': 'SeeWhy LIVE'
          },
          body: JSON.stringify(body),
          signal: signal
        }).then(function(res) {
          return res.text().then(function(t) {
            var data = null;
            try { data = JSON.parse(t); } catch (e) { /* an error page, not JSON */ }
            if (!data) { var e1 = new Error('The AI service answered ' + res.status + '. Try again.'); e1.status = res.status; throw e1; }
            if (data.error) data._status = res.status;
            return data;
          });
        }).then(function(data) {
          if (data.error) { var e2 = new Error(data.error.message || 'OpenRouter error'); e2.status = data._status || data.error.code; throw e2; }
          var served = String(data.model || models[0]);
          stats.lastModel = served;
          if (served !== models[0] && models.length > 1) {
            stats.fallbacks++; stats.lastFallbackAt = Date.now();
            if (log) log.warn('[llm] ' + models[0] + ' was unavailable; answered by ' + served);
          }
          var text = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content || '' : '';
          return { content: [{ text: text }], model: served };
        }).catch(function(e) {
          stats.failures++;
          if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error('The AI took too long to answer. Try again.');
          throw e;
        });
      }
    }
  };
}

function getClient(opts) { return createClient(opts); }

// For the admin view: which models are set, and how the backups are doing. No keys.
function status() {
  var backups = String(process.env.OPENROUTER_FALLBACK_MODELS || '').split(',').map(function(s) { return s.trim(); }).filter(function(m) { return MODEL_RE.test(m); });
  return { on: !!process.env.OPENROUTER_API_KEY, fast: envModel('OPENROUTER_MODEL_FAST') || FAST, smart: envModel('OPENROUTER_MODEL_SMART') || SMART,
    backups: backups, calls: stats.calls, fallbacks: stats.fallbacks, failures: stats.failures, lastModel: stats.lastModel, lastFallbackAt: stats.lastFallbackAt || null };
}

module.exports = { getClient: getClient, chain: chain, status: status, FAST: FAST, SMART: SMART, _stats: stats };
