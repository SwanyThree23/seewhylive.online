'use strict';
// Server keys from the admin's phone: Settings → Server keys. An admin pastes
// a provider key into a box; the server checks its shape, writes it into
// server/.env (mode 600, atomic rename) and sets it for the running process.
// Write-only: a key is never returned, logged or put in an error message;
// the page only learns whether each one is set.
//
// Only the names below can be written, so this can't change JWT_SECRET,
// Stripe, database or deploy settings.

var fs = require('fs');
var path = require('path');

var KEYS = [
  { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', what: 'AURA, Remix Studio, help assistant, notebooks', where: 'openrouter.ai → Keys', re: /^sk-or-[A-Za-z0-9_-]{20,200}$/, example: 'sk-or-…' },
  { name: 'OPENAI_API_KEY', label: 'OpenAI', what: 'voice typing, podcast voices, replay transcripts', where: 'platform.openai.com → API keys', re: /^sk-[A-Za-z0-9_-]{20,300}$/, example: 'sk-…' },
  { name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', what: 'song audio in Remix Studio', where: 'elevenlabs.io → Developers → API keys', re: /^(sk_)?[A-Za-z0-9]{20,100}$/, example: 'sk_…' },
  { name: 'RESEND_API_KEY', label: 'Resend', what: 'emails: sign-in codes, invites, receipts', where: 'resend.com → API Keys', re: /^re_[A-Za-z0-9_]{10,200}$/, example: 're_…' },
];
var BY_NAME = {};
KEYS.forEach(function(k) { BY_NAME[k.name] = k; });

// Pasting on a phone can add spaces, line breaks, quotes and invisible
// characters (zero-width space, BOM, non-breaking space).
function clean(v) {
  return String(v == null ? '' : v)
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00A0\s]+/g, '')
    .replace(/^["'`]+|["'`]+$/g, '');
}

function err(status, message) { var e = new Error(message); e.status = status; return e; }

function status(env) {
  return KEYS.map(function(k) {
    return { name: k.name, label: k.label, what: k.what, where: k.where, example: k.example, set: !!String((env && env[k.name]) || '').trim() };
  });
}

// Validate without saving: { name, value } (cleaned) or throws 400.
function check(name, raw) {
  var k = BY_NAME[String(name || '')];
  if (!k) throw err(400, 'That key can\u2019t be set here.');
  var v = clean(raw);
  if (!v) throw err(400, 'Paste the key first.');
  if (!k.re.test(v)) throw err(400, 'That doesn\u2019t look like ' + (/^[AEIOU]/.test(k.label) ? 'an ' : 'a ') + k.label + ' key (it should start with ' + k.example.replace('…', '') + '). Copy it again from ' + k.where + '.');
  return { name: k.name, value: v };
}

// Replace NAME=… (or append it) in the .env text, keeping everything else.
function upsertLine(text, name, value) {
  var lines = String(text || '').split('\n');
  var re = new RegExp('^\\s*(?:export\\s+)?' + name + '\\s*=');
  var found = false;
  var out = [];
  lines.forEach(function(l) {
    if (re.test(l)) { if (!found) { out.push(name + '=' + value); found = true; } return; } // drop duplicates
    out.push(l);
  });
  if (!found) {
    while (out.length && out[out.length - 1] === '') out.pop();
    out.push(name + '=' + value, '');
  }
  return out.join('\n');
}

// Write the key into envPath (atomic, mode 600) and into env (the live process).
function save(envPath, env, name, raw) {
  var c = check(name, raw);
  var text = '';
  try { text = fs.readFileSync(envPath, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw err(500, 'Could not read the server settings file.'); }
  var tmp = path.join(path.dirname(envPath), '.env.tmp-' + process.pid + '-' + Date.now());
  try {
    fs.writeFileSync(tmp, upsertLine(text, c.name, c.value), { mode: 0o600 });
    fs.renameSync(tmp, envPath);
    try { fs.chmodSync(envPath, 0o600); } catch (e) { /* not ours to change */ }
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* gone */ }
    throw err(500, 'Could not write the server settings file.');
  }
  env[c.name] = c.value;
  return { name: c.name, set: true };
}

module.exports = { KEYS: KEYS, clean: clean, check: check, status: status, upsertLine: upsertLine, save: save };
