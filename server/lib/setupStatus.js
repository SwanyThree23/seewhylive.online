'use strict';
// Server setup checklist for admins (GET /api/admin/setup-status).
//
// Says WHICH settings are in place, never their values: each item is a
// yes/no plus the names of the .env variables to set. The Stripe key's
// mode (test/live) is read from its prefix only.
//
// Stripe events: handleStripeWebhook calls noteStripeEvent(type) after the
// signature checks out, so the checklist can show whether the live webhook
// sends checkout.session.completed (tips, tickets, plans depend on it).
// In memory: it counts since the last restart.

var MAX_TYPES = 50;
var stripeEvents = new Map(); // type → { count, lastAt }
var startedAt = Date.now();

function noteStripeEvent(type) {
  var t = String(type || '').slice(0, 80);
  if (!/^[a-z0-9_.]+$/.test(t)) return;
  var e = stripeEvents.get(t);
  if (!e) {
    if (stripeEvents.size >= MAX_TYPES) return;
    e = { count: 0, lastAt: 0 };
    stripeEvents.set(t, e);
  }
  e.count++;
  e.lastAt = Date.now();
}

function has(env, k) { return !!String((env && env[k]) || '').trim(); }

function stripeMode(key) {
  var k = String(key || '');
  if (/^(sk|rk)_test_/.test(k)) return 'test';
  if (/^(sk|rk)_live_/.test(k)) return 'live';
  return k ? 'unknown' : null;
}

// opts: { pgUp: bool, nodeVersion: 'v22.1.0' }
function status(env, opts) {
  env = env || {};
  opts = opts || {};
  var items = [];
  var add = function(id, label, ok, level, vars, hint) {
    items.push({ id: id, label: label, ok: !!ok, level: level, vars: vars || [], hint: ok ? null : hint });
  };

  add('postgres', 'Database connected', opts.pgUp, 'required', ['SUPABASE_DB_URL'],
    'Put the Supabase Session pooler connection string in SUPABASE_DB_URL, then pm2 reload seewhy-server --update-env.');

  var major = parseInt(String(opts.nodeVersion || '').replace(/^v/, ''), 10) || 0;
  add('node', 'Node 22 or newer (running ' + (opts.nodeVersion || '?') + ')', major >= 22, 'required', [],
    'Install Node 22 on the server and restart pm2.');

  add('deploy', 'Deploy token set', has(env, 'DEPLOY_TOKEN') && String(env.DEPLOY_TOKEN).trim().length >= 32, 'required', ['DEPLOY_TOKEN'],
    'Set DEPLOY_TOKEN (32+ characters) to the same value as the GitHub secret DEPLOY_TOKEN.');

  var mode = stripeMode(env.STRIPE_SECRET_KEY);
  add('stripe-key', 'Stripe key' + (mode ? ' (' + mode + ' mode)' : ''), mode === 'test' || mode === 'live', 'required', ['STRIPE_SECRET_KEY'],
    'Set STRIPE_SECRET_KEY.');
  add('stripe-webhook', 'Stripe webhook secret', /^whsec_/.test(String(env.STRIPE_WEBHOOK_SECRET || '')), 'required', ['STRIPE_WEBHOOK_SECRET'],
    'Set STRIPE_WEBHOOK_SECRET to the signing secret of the Stripe webhook endpoint.');

  var turn = (has(env, 'TURN_SECRET') || (has(env, 'TURN_USERNAME') && has(env, 'TURN_CREDENTIAL'))) && /^turns?:\S+$/i.test(String(env.TURN_URL || env.TURNS_URL || '').trim());
  add('turn', 'TURN relay (guests on strict networks)', turn, 'recommended', ['TURN_URL', 'TURNS_URL', 'TURN_SECRET'],
    'Run coturn with use-auth-secret and set TURN_URL (turn:host:3478), TURNS_URL (turns:host:443) and TURN_SECRET. A hosted TURN service works too: TURN_URL plus TURN_USERNAME and TURN_CREDENTIAL.');

  add('resend', 'Email (go-live alerts, receipts)', has(env, 'RESEND_API_KEY'), 'recommended', ['RESEND_API_KEY'], 'Set RESEND_API_KEY.');
  add('openrouter', 'AI features', has(env, 'OPENROUTER_API_KEY'), 'recommended', ['OPENROUTER_API_KEY'], 'Set OPENROUTER_API_KEY.');
  add('discord', 'Discord role sync', has(env, 'DISCORD_CLIENT_ID') && has(env, 'DISCORD_CLIENT_SECRET') && has(env, 'DISCORD_BOT_TOKEN'), 'optional',
    ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN'], 'Set the Discord app\'s client ID and secret, and its bot token.');

  var events = [];
  stripeEvents.forEach(function(v, k) { events.push({ type: k, count: v.count, lastAt: v.lastAt }); });
  events.sort(function(a, b) { return b.lastAt - a.lastAt; });

  var required = items.filter(function(i) { return i.level === 'required'; });
  return {
    ready: required.every(function(i) { return i.ok; }),
    items: items,
    stripeEvents: { since: startedAt, events: events, checkoutCompleted: stripeEvents.has('checkout.session.completed') }
  };
}

module.exports = { status: status, noteStripeEvent: noteStripeEvent, stripeMode: stripeMode, _reset: function() { stripeEvents.clear(); } };
