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
  { group: 'AI', name: 'OPENROUTER_API_KEY', label: 'OpenRouter', what: 'AURA, Remix Studio, help assistant, notebooks', where: 'openrouter.ai → Keys', re: /^sk-or-[A-Za-z0-9_-]{20,200}$/, example: 'sk-or-…' },
  { group: 'AI', name: 'OPENAI_API_KEY', label: 'OpenAI', what: 'voice typing, read-aloud voices, replay transcripts', where: 'platform.openai.com → API keys', re: /^sk-[A-Za-z0-9_-]{20,300}$/, example: 'sk-…' },
  { group: 'AI', name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', what: 'song audio in Remix Studio', where: 'elevenlabs.io → Developers → API keys', re: /^(sk_)?[A-Za-z0-9]{20,100}$/, example: 'sk_…' },
  { group: 'Email', name: 'RESEND_API_KEY', label: 'Resend', what: 'emails: sign-in codes, invites, receipts', where: 'resend.com → API Keys', re: /^re_[A-Za-z0-9_]{10,200}$/, example: 're_…' },
  { group: 'Telegram', name: 'TELEGRAM_BOT_TOKEN', label: 'Telegram bot token', what: 'go-live posts to your Telegram channels, fan alerts (restart after saving)', where: 'Telegram app → @BotFather → /newbot', re: /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, example: 'numbers:letters' },
  { group: 'Telegram', name: 'TELEGRAM_BOT_USERNAME', label: 'Telegram bot username', what: 'the bot’s @name, for “open in Telegram” links', where: 'the username you gave @BotFather (without @)', re: /^[A-Za-z][A-Za-z0-9_]{2,30}bot$/i, example: 'MyShowBot' },
  { group: 'Alerts', name: 'ERROR_ALERT_WEBHOOK', label: 'Crash alert link', what: 'a message in your Discord or Slack when the server hits an error', where: 'Discord: channel settings → Integrations → Webhooks → Copy URL', re: /^https:\/\/((ptb\.|canary\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+|hooks\.slack\.com\/services\/[A-Za-z0-9\/]+)$/, example: 'https://discord.com/api/webhooks/…' },
  // LiveKit: stored for a future LiveKit room server. Nothing reads these yet.
  { group: 'LiveKit', name: 'LIVEKIT_URL', label: 'LiveKit URL', what: 'your LiveKit server address (stored; not used yet)', where: 'cloud.livekit.io → Settings → Project', re: /^wss?:\/\/[A-Za-z0-9.-]+(:\d{2,5})?\/?$/, example: 'wss://…livekit.cloud' },
  { group: 'LiveKit', name: 'LIVEKIT_API_KEY', label: 'LiveKit API key', what: 'LiveKit API key (stored; not used yet)', where: 'cloud.livekit.io → Settings → Keys', re: /^API[A-Za-z0-9]{6,60}$/, example: 'API…' },
  { group: 'LiveKit', name: 'LIVEKIT_API_SECRET', label: 'LiveKit API secret', what: 'LiveKit API secret (stored; not used yet)', where: 'cloud.livekit.io → Settings → Keys', re: /^[A-Za-z0-9]{20,120}$/, example: 'long secret' },
  // TURN: set up automatically on deploy (scripts/turn-setup.sh). Only change
  // these to use a TURN server of your own; a wrong value breaks the relay.
  { group: 'TURN', name: 'TURN_URL', label: 'TURN address', what: 'relay for viewers on strict networks; set up automatically, change only for your own TURN server', where: 'your TURN server (coturn: turn:host:3478)', re: /^turns?:[A-Za-z0-9.-]+(:\d{2,5})?(\?transport=(udp|tcp))?$/, example: 'turn:host:3478' },
  { group: 'TURN', name: 'TURN_SECRET', label: 'TURN secret', what: 'the shared secret of that TURN server (coturn static-auth-secret)', where: 'your TURN server’s config', re: /^[A-Za-z0-9._~+\/=-]{16,200}$/, example: '16+ characters' },
  { group: 'TURN', name: 'TURN_USERNAME', label: 'TURN username (hosted)', what: 'only for a hosted TURN service with a fixed login (leave empty when TURN secret is set)', where: 'your TURN provider’s dashboard', re: /^[A-Za-z0-9._@:+-]{2,128}$/, example: 'from your provider' },
  { group: 'TURN', name: 'TURN_CREDENTIAL', label: 'TURN password (hosted)', what: 'the password that goes with that TURN username', where: 'your TURN provider’s dashboard', re: /^[A-Za-z0-9._~+\/=@:-]{6,200}$/, example: 'from your provider' },
];
// Settings that aren't secret: their value is shown.
var VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
var SETTINGS = [
  { group: 'Voice', name: 'TTS_VOICE', label: 'Read-aloud voice', what: 'the default OpenAI voice of the AI assistants that talk', where: 'the voice picker below', re: new RegExp('^(' + VOICES.join('|') + ')$'), example: 'nova', public: true, fallback: 'nova' },
];
var BY_NAME = {};
KEYS.concat(SETTINGS).forEach(function(k) { BY_NAME[k.name] = k; });

// Pasting on a phone can add spaces, line breaks, quotes and invisible
// characters (zero-width space, BOM, non-breaking space).
function clean(v) {
  return String(v == null ? '' : v)
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00A0\s]+/g, '')
    .replace(/^["'`]+|["'`]+$/g, '');
}

function err(status, message) { var e = new Error(message); e.status = status; return e; }

function status(env) {
  return KEYS.concat(SETTINGS).map(function(k) {
    var v = String((env && env[k.name]) || '').trim();
    var row = { group: k.group, name: k.name, label: k.label, what: k.what, where: k.where, example: k.example, set: !!v };
    if (k.public) { row.public = true; row.value = v || k.fallback; }
    return row;
  });
}

// Validate without saving: { name, value } (cleaned) or throws 400.
function check(name, raw) {
  var k = BY_NAME[String(name || '')];
  if (!k) throw err(400, 'That key can\u2019t be set here.');
  var v = clean(raw);
  if (!v) throw err(400, 'Paste the key first.');
  if (!k.re.test(v)) throw err(400, k.public ? 'Pick one of: ' + VOICES.join(', ') + '.' : 'That doesn\u2019t look like ' + (/^[AEIOU]/.test(k.label) ? 'an ' : 'a ') + k.label + (/ (key|secret|URL|address)$/i.test(k.label) ? '' : ' key') + ' (it should look like ' + k.example + '). Copy it again from ' + k.where + '.');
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

module.exports = { KEYS: KEYS, SETTINGS: SETTINGS, VOICES: VOICES, clean: clean, check: check, status: status, upsertLine: upsertLine, save: save };
