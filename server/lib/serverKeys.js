'use strict';
// Server keys from the admin's phone: Settings → Server keys. An admin pastes
// a provider key into a box; the server checks its shape, writes it into
// server/.env (mode 600, atomic rename) and sets it for the running process.
// Write-only: a key is never returned, logged or put in an error message;
// the page only learns whether each one is set.
//
// Only the names below can be written, so this can't change JWT_SECRET,
// database or deploy settings. Stripe keys can be written, but a secret key
// is first checked with Stripe (verify below), and the three Stripe keys
// must come from the same mode (test or live): status() warns when they don't.
//
// restart: true marks keys a running server only reads when it starts
// (the Stripe client and the object store are made once).

var fs = require('fs');
var path = require('path');

var KEYS = [
  { group: 'AI', name: 'OPENROUTER_API_KEY', label: 'OpenRouter', what: 'AURA, Remix Studio, help assistant, notebooks', where: 'openrouter.ai → Keys', re: /^sk-or-[A-Za-z0-9_-]{20,200}$/, example: 'sk-or-…' },
  { group: 'AI', name: 'OPENAI_API_KEY', label: 'OpenAI', what: 'voice typing, read-aloud voices, replay transcripts', where: 'platform.openai.com → API keys', re: /^sk-[A-Za-z0-9_-]{20,300}$/, example: 'sk-…' },
  { group: 'AI', name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', what: 'song audio in Remix Studio, notebook voices', where: 'elevenlabs.io → Developers → API keys', re: /^(sk_)?[A-Za-z0-9]{20,100}$/, example: 'sk_…' },
  { group: 'AI', name: 'HEYGEN_API_KEY', label: 'HeyGen', what: 'talking-avatar videos of notebook podcasts and panels', where: 'app.heygen.com \u2192 Settings \u2192 API', re: /^[A-Za-z0-9_=+\/-]{20,200}$/, example: 'a long string of letters and numbers' },
  { group: 'Email', name: 'RESEND_API_KEY', label: 'Resend', what: 'emails: sign-in codes, invites, receipts', where: 'resend.com → API Keys', re: /^re_[A-Za-z0-9_]{10,200}$/, example: 're_…' },
  // Payments: all three from the same Stripe mode. The publishable key isn't
  // secret (browsers get it from GET /api/stripe/config), but it lives here so
  // all three change together.
  { group: 'Payments', name: 'STRIPE_SECRET_KEY', label: 'Stripe secret key', what: 'takes payments and pays creators; checked with Stripe before it\u2019s saved', where: 'dashboard.stripe.com → Developers → API keys → Secret key', re: /^(sk|rk)_(test|live)_[A-Za-z0-9]{20,250}$/, example: 'sk_live_… or sk_test_…', restart: true, stripe: true },
  { group: 'Payments', name: 'STRIPE_PUBLISHABLE_KEY', label: 'Stripe publishable key', what: 'shows the card form in the browser (not secret)', where: 'dashboard.stripe.com → Developers → API keys → Publishable key', re: /^pk_(test|live)_[A-Za-z0-9]{20,250}$/, example: 'pk_live_… or pk_test_…', stripe: true },
  { group: 'Payments', name: 'STRIPE_WEBHOOK_SECRET', label: 'Stripe webhook signing secret', what: 'lets the server trust Stripe\u2019s payment messages; without the right one, payments aren\u2019t recorded', where: 'dashboard.stripe.com → Developers → Webhooks → your endpoint → Signing secret', re: /^whsec_[A-Za-z0-9+\/=]{20,200}$/, example: 'whsec_…' },
  // Storage: S3-compatible (lib/objectStore.js) for replays, recordings and backups.
  { group: 'Storage', name: 'S3_BUCKET', label: 'Bucket name', what: 'the bucket replays, recordings and backups go to', where: 'your storage provider → Buckets', re: /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, example: 'seewhy-replays', restart: true },
  { group: 'Storage', name: 'S3_ACCESS_KEY_ID', label: 'Access key ID', what: 'the storage key\u2019s ID', where: 'your storage provider → API keys / Application keys', re: /^[A-Za-z0-9]{12,128}$/, example: 'letters and numbers', restart: true },
  { group: 'Storage', name: 'S3_SECRET_ACCESS_KEY', label: 'Secret access key', what: 'the storage key\u2019s secret, shown once when you make the key', where: 'your storage provider → API keys / Application keys', re: /^[A-Za-z0-9+\/=_-]{20,128}$/, example: 'shown once by your provider', restart: true },
  { group: 'Storage', name: 'S3_ENDPOINT', label: 'Endpoint address', what: 'needed for every provider except AWS (Backblaze B2, Cloudflare R2, Wasabi…)', where: 'your bucket\u2019s details page (the S3 endpoint)', re: /^https:\/\/[A-Za-z0-9.-]+(:\d{2,5})?$/, example: 'https://s3.us-west-004.backblazeb2.com', restart: true, trim: /\/+$/ },
  { group: 'Storage', name: 'S3_REGION', label: 'Region', what: 'the bucket\u2019s region (Cloudflare R2: auto); leave empty for us-east-1', where: 'your bucket\u2019s details page', re: /^[a-z0-9-]{2,32}$/, example: 'us-west-004 or auto', restart: true },
  // Alerts: lib/errorTracker.js reads it at each alert, so no restart.
  { group: 'Alerts', name: 'ERROR_ALERT_WEBHOOK', label: 'Crash and safety alerts webhook', what: 'a Discord or Slack channel that gets a short message when the server hits an error or someone sends an urgent safety report (at most one a minute each)', where: 'Discord: channel → Edit → Integrations → Webhooks → Copy URL. Slack: an Incoming Webhook URL', re: /^https:\/\/((canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,200}|hooks\.slack\.com\/services\/[A-Za-z0-9]{5,20}\/[A-Za-z0-9]{5,20}\/[A-Za-z0-9]{10,60})$/, example: 'https://discord.com/api/webhooks/…' },
  { group: 'Telegram', name: 'TELEGRAM_BOT_TOKEN', label: 'Telegram bot token', what: 'go-live posts to your Telegram channels, fan alerts (restart after saving)', where: 'Telegram app → @BotFather → /newbot', re: /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, example: 'numbers:letters' },
  { group: 'Telegram', name: 'TELEGRAM_BOT_USERNAME', label: 'Telegram bot username', what: 'the bot’s @name, for “open in Telegram” links', where: 'the username you gave @BotFather (without @)', re: /^[A-Za-z][A-Za-z0-9_]{2,30}bot$/i, example: 'MyShowBot' },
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
    if (k.restart) row.restart = true;
    // The mode is the key's public prefix (sk_live_, pk_test_…), never the key.
    if (k.stripe && v) row.mode = stripeMode(v);
    if (k.public) { row.public = true; row.value = v || k.fallback; }
    return row;
  });
}

function stripeMode(v) {
  var m = /^(?:sk|rk|pk)_(test|live)_/.exec(String(v || ''));
  return m ? m[1] : null;
}

// Things to fix that the page should show above the keys (fixed sentences only).
function warnings(env) {
  env = env || {};
  var out = [];
  var sk = stripeMode(String(env.STRIPE_SECRET_KEY || '').trim());
  var pk = stripeMode(String(env.STRIPE_PUBLISHABLE_KEY || '').trim());
  if (sk && pk && sk !== pk) out.push({ id: 'stripe-mode', text: 'Your Stripe secret key is ' + sk.toUpperCase() + ' but the publishable key is ' + pk.toUpperCase() + '. Card payments won\u2019t work until both come from the same mode. Paste the ' + sk + ' publishable key (or switch the secret key back).' });
  if (sk && !pk) out.push({ id: 'stripe-pk', text: 'Paste the Stripe publishable key from the same mode (' + sk + ') so the card form matches.' });
  return out;
}

// Validate without saving: { name, value } (cleaned) or throws 400.
function check(name, raw) {
  var k = BY_NAME[String(name || '')];
  if (!k) throw err(400, 'That key can\u2019t be set here.');
  var v = clean(raw);
  if (k.trim) v = v.replace(k.trim, '');
  if (!v) throw err(400, 'Paste the key first.');
  if (!k.re.test(v)) throw err(400, k.public ? 'Pick one of: ' + VOICES.join(', ') + '.' : 'That doesn\u2019t look like ' + (/^[AEIOU]/.test(k.label) ? 'an ' : 'a ') + k.label + (/ (key|secret|URL|address)$/i.test(k.label) ? '' : ' key') + ' (it should look like ' + k.example + '). Copy it again from ' + k.where + '.');
  return { name: k.name, value: v };
}

// Before saving: ask the provider whether the key works, so a typo can't
// switch payments off. Resolves when it's fine; rejects with a 400 to show.
// Only the Stripe secret key is checked here; the reply is never returned.
function verify(name, raw, doFetch) {
  var c;
  try { c = check(name, raw); } catch (e) { return Promise.reject(e); }
  if (c.name !== 'STRIPE_SECRET_KEY') return Promise.resolve(c);
  var ctl = new AbortController();
  var t = setTimeout(function() { ctl.abort(); }, 8000);
  return Promise.resolve().then(function() {
    return doFetch('https://api.stripe.com/v1/balance', { headers: { Authorization: 'Bearer ' + c.value }, signal: ctl.signal });
  }).then(function(r) {
    clearTimeout(t);
    if (r.status >= 200 && r.status < 300) return c;
    if (r.status === 401) throw err(400, 'Stripe refused this key. Copy it again from Stripe → Developers → API keys. Nothing was changed.');
    if (r.status === 403) throw err(400, 'This restricted key can\u2019t read your Stripe account. Use the standard secret key. Nothing was changed.');
    throw err(400, 'Stripe answered with an error (' + r.status + '). Try again shortly. Nothing was changed.');
  }, function(e) {
    clearTimeout(t);
    if (e && e.status) throw e;
    throw err(400, 'Couldn\u2019t reach Stripe to check the key. Try again shortly. Nothing was changed.');
  });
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

module.exports = { KEYS: KEYS, SETTINGS: SETTINGS, VOICES: VOICES, clean: clean, check: check, verify: verify, status: status, warnings: warnings, stripeMode: stripeMode, upsertLine: upsertLine, save: save };
